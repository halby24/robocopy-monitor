mod tauri_adapter;

use std::sync::Arc;
use tauri::{
    AppHandle,
    State,
    Manager,
    Listener,
};
use tokio::sync::RwLock;

use robocopy_lib::{RobocopyOutput, RobocopyProcessExit, RuntimeTask, TaskStartResult, BatchStartResult, BatchStopResult};
use crate::tauri_adapter::TauriTaskManager;

// アプリケーション状態
pub struct AppState {
    task_manager: Arc<RwLock<Option<TauriTaskManager>>>,
}

// TaskManager経由でタスクを開始
#[tauri::command]
async fn start_managed_task(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    task_id: String,
) -> Result<TaskStartResult, String> {
    let task_manager_lock = state.task_manager.read().await;
    if let Some(ref task_manager) = *task_manager_lock {
        Ok(task_manager.start_task(app_handle, task_id).await)
    } else {
        Err("TaskManagerが初期化されていません".to_string())
    }
}

// TaskManager経由でタスクを停止
#[tauri::command]
async fn stop_managed_task(
    state: State<'_, AppState>,
    task_id: String,
) -> Result<TaskStartResult, String> {
    let task_manager_lock = state.task_manager.read().await;
    if let Some(ref task_manager) = *task_manager_lock {
        Ok(task_manager.stop_task(task_id).await)
    } else {
        Err("TaskManagerが初期化されていません".to_string())
    }
}

// 全アクティブタスクを開始
#[tauri::command]
async fn start_all_active_tasks(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<BatchStartResult, String> {
    let task_manager_lock = state.task_manager.read().await;
    if let Some(ref task_manager) = *task_manager_lock {
        Ok(task_manager.start_all_active_tasks(app_handle).await)
    } else {
        Err("TaskManagerが初期化されていません".to_string())
    }
}

// 全タスクを停止
#[tauri::command]
async fn stop_all_tasks(
    state: State<'_, AppState>,
) -> Result<BatchStopResult, String> {
    let task_manager_lock = state.task_manager.read().await;
    if let Some(ref task_manager) = *task_manager_lock {
        Ok(task_manager.stop_all_tasks().await)
    } else {
        Err("TaskManagerが初期化されていません".to_string())
    }
}

// 全ランタイムタスクを取得
#[tauri::command]
async fn get_all_tasks(
    state: State<'_, AppState>,
) -> Result<Vec<RuntimeTask>, String> {
    let task_manager_lock = state.task_manager.read().await;
    if let Some(ref task_manager) = *task_manager_lock {
        Ok(task_manager.get_all_tasks().await)
    } else {
        Err("TaskManagerが初期化されていません".to_string())
    }
}

// 特定のタスクを取得
#[tauri::command]
async fn get_task(
    state: State<'_, AppState>,
    task_id: String,
) -> Result<Option<RuntimeTask>, String> {
    let task_manager_lock = state.task_manager.read().await;
    if let Some(ref task_manager) = *task_manager_lock {
        Ok(task_manager.get_task(&task_id).await)
    } else {
        Err("TaskManagerが初期化されていません".to_string())
    }
}

// タスクの出力をクリア
#[tauri::command]
async fn clear_task_outputs(
    state: State<'_, AppState>,
    task_id: String,
) -> Result<(), String> {
    let task_manager_lock = state.task_manager.read().await;
    if let Some(ref task_manager) = *task_manager_lock {
        task_manager.clear_task_outputs(task_id).await;
        Ok(())
    } else {
        Err("TaskManagerが初期化されていません".to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let task_manager = Arc::new(RwLock::new(None));

    tauri::Builder::default()
        .manage(AppState {
            task_manager: task_manager.clone(),
        })
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            start_managed_task, stop_managed_task, start_all_active_tasks, stop_all_tasks,
            get_all_tasks, get_task, clear_task_outputs
        ])
        .setup(move |app| {
            // TaskManagerを初期化
            let app_handle = app.handle().clone();
            let task_manager_clone = task_manager.clone();

            tauri::async_runtime::spawn(async move {
                // 設定ファイルのパス
                let config_path = app_handle
                    .path()
                    .app_config_dir()
                    .expect("設定ディレクトリの取得に失敗")
                    .join("tasks.json");

                // TaskManagerのインスタンスを作成
                let manager = TauriTaskManager::new(config_path);

                // 初期化
                if let Err(e) = manager.initialize().await {
                    eprintln!("[ERROR] TaskManager初期化エラー: {}", e);
                    return;
                }

                // TaskManagerをAppStateに設定
                {
                    let mut task_manager_lock = task_manager_clone.write().await;
                    *task_manager_lock = Some(manager);
                }

                println!("[DEBUG] TaskManager初期化完了");

                // Robocopy出力イベントを監視してTaskManagerに転送
                let _app_handle_output = app_handle.clone();
                let task_manager_output = task_manager_clone.clone();
                app_handle.listen("robocopy-output", move |event| {
                    if let Ok(output) = serde_json::from_str::<RobocopyOutput>(event.payload()) {
                        let task_manager_clone = task_manager_output.clone();
                        tauri::async_runtime::spawn(async move {
                            let task_manager_lock = task_manager_clone.read().await;
                            if let Some(ref task_manager) = *task_manager_lock {
                                task_manager.handle_robocopy_output(output).await;
                            }
                        });
                    }
                });

                // プロセス終了イベントを監視してTaskManagerに転送
                let _app_handle_exit = app_handle.clone();
                let task_manager_exit = task_manager_clone.clone();
                app_handle.listen("robocopy-process-exit", move |event| {
                    if let Ok(exit_event) = serde_json::from_str::<RobocopyProcessExit>(event.payload()) {
                        let task_manager_clone = task_manager_exit.clone();
                        tauri::async_runtime::spawn(async move {
                            let task_manager_lock = task_manager_clone.read().await;
                            if let Some(ref task_manager) = *task_manager_lock {
                                task_manager.handle_process_exit(exit_event).await;
                            }
                        });
                    }
                });
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

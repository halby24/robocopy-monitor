mod robocopy;
mod join_map;

use std::sync::Arc;
use tauri::{
    AppHandle,
    State,
};

use crate::robocopy::RobocopyStopResult;
use crate::join_map::CustomJoinMap;

// アプリケーション状態
pub struct AppState {
    join_map: Arc<CustomJoinMap>,
}

// 指定されたタスクIDでRobocopyプロセスを開始するコマンド（既存タスクIDがある場合は再起動）
#[tauri::command]
fn start_task(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    start_info: robocopy::RobocopyStartInfo,
) -> Result<(), String> {
    robocopy::start_task(app_handle, &state.join_map, start_info)
}

// プロセスを停止するコマンド（タスクIDベース）
#[tauri::command]
fn stop_task(state: State<'_, AppState>, task_id: String) -> Result<RobocopyStopResult, String> {
    robocopy::stop_process(&state.join_map, &task_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState {
            join_map: Arc::new(CustomJoinMap::new()),
        })
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![start_task, stop_task,])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

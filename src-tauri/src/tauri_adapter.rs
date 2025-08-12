use robocopy_lib::{
    TaskManager,
    RuntimeTask, TaskStartResult, BatchStartResult, BatchStopResult,
    RobocopyOutput, RobocopyProcessExit
};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};

/// Tauriアプリケーション用のTaskManager適応クラス
pub struct TauriTaskManager {
    task_manager: Arc<TaskManager>,
}

impl TauriTaskManager {
    pub fn new(config_path: PathBuf) -> Self {
        Self {
            task_manager: Arc::new(TaskManager::new(config_path)),
        }
    }

    pub async fn initialize(&self) -> Result<(), String> {
        self.task_manager.initialize().await
    }

    pub async fn get_all_tasks(&self) -> Vec<RuntimeTask> {
        self.task_manager.get_all_tasks().await
    }

    pub async fn get_task(&self, task_id: &str) -> Option<RuntimeTask> {
        self.task_manager.get_task(task_id).await
    }

    pub async fn start_task(&self, app_handle: AppHandle, task_id: String) -> TaskStartResult {
        let app_handle_clone = app_handle.clone();
        let app_handle_exit = app_handle.clone();

        self.task_manager.start_task(
            task_id,
            move |outputs: Vec<RobocopyOutput>| {
                // 出力をTauriイベントで送信
                for output in outputs {
                    if let Err(e) = app_handle_clone.emit("robocopy-output", &output) {
                        eprintln!("[ERROR] 出力イベント送信失敗: {}", e);
                    }
                }
            },
            move |exit_event: RobocopyProcessExit| {
                // プロセス終了イベントをTauriで送信
                if let Err(e) = app_handle_exit.emit("robocopy-process-exit", &exit_event) {
                    eprintln!("[ERROR] プロセス終了イベント送信失敗: {}", e);
                }
            },
        ).await
    }

    pub async fn stop_task(&self, task_id: String) -> TaskStartResult {
        self.task_manager.stop_task(task_id).await
    }

    pub async fn start_all_active_tasks(&self, app_handle: AppHandle) -> BatchStartResult {
        let app_handle_clone = app_handle.clone();
        let app_handle_exit = app_handle.clone();

        self.task_manager.start_all_active_tasks(
            move |outputs: Vec<RobocopyOutput>| {
                // 出力をTauriイベントで送信
                for output in outputs {
                    if let Err(e) = app_handle_clone.emit("robocopy-output", &output) {
                        eprintln!("[ERROR] 出力イベント送信失敗: {}", e);
                    }
                }
            },
            move |exit_event: RobocopyProcessExit| {
                // プロセス終了イベントをTauriで送信
                if let Err(e) = app_handle_exit.emit("robocopy-process-exit", &exit_event) {
                    eprintln!("[ERROR] プロセス終了イベント送信失敗: {}", e);
                }
            },
        ).await
    }

    pub async fn stop_all_tasks(&self) -> BatchStopResult {
        self.task_manager.stop_all_tasks().await
    }

    pub async fn clear_task_outputs(&self, task_id: String) {
        self.task_manager.clear_task_outputs(task_id).await
    }

    pub async fn handle_robocopy_output(&self, output: RobocopyOutput) {
        self.task_manager.handle_robocopy_output(output).await
    }

    pub async fn handle_process_exit(&self, exit_event: RobocopyProcessExit) {
        self.task_manager.handle_process_exit(exit_event).await
    }
}
use crate::{
    process::RobocopyManager,
    types::{RobocopyOutput, RobocopyProcessExit, RobocopyStartInfo},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum RobocopyStatus {
    NotStarted,
    Running,
    Completed,
    Failed,
    Stopped,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobocopySettings {
    // Copy Options
    #[serde(default)]
    pub copy_subdirs: Option<bool>,
    #[serde(default)]
    pub copy_empty_subdirs: Option<bool>,
    #[serde(default)]
    pub levels: Option<u32>,
    #[serde(default)]
    pub mirror: Option<bool>,
    #[serde(default)]
    pub r#move: Option<bool>,
    #[serde(default)]
    pub purge: Option<bool>,
    
    // Advanced Copy Options
    #[serde(default)]
    pub restartable_backup: Option<bool>,
    #[serde(default)]
    pub unbuffered_io: Option<bool>,
    #[serde(default)]
    pub efs_raw: Option<bool>,
    #[serde(default)]
    pub create_tree_only: Option<bool>,
    #[serde(default)]
    pub fat_file_names: Option<bool>,
    #[serde(default)]
    pub disable_long_path: Option<bool>,
    
    // File Attributes
    #[serde(default)]
    pub copy_all: Option<bool>,
    #[serde(default)]
    pub copy_data: Option<bool>,
    #[serde(default)]
    pub copy_attributes: Option<bool>,
    #[serde(default)]
    pub copy_timestamps: Option<bool>,
    #[serde(default)]
    pub copy_security: Option<bool>,
    #[serde(default)]
    pub copy_ownership: Option<bool>,
    #[serde(default)]
    pub copy_auditing: Option<bool>,
    #[serde(default)]
    pub copy_extended_attributes: Option<bool>,
    #[serde(default)]
    pub sec: Option<bool>,
    #[serde(default)]
    pub no_copy: Option<bool>,
    #[serde(default)]
    pub fix_security: Option<bool>,
    #[serde(default)]
    pub fix_times: Option<bool>,
    
    // File Selection
    #[serde(default)]
    pub include_files: Option<String>,
    #[serde(default)]
    pub exclude_files: Option<String>,
    #[serde(default)]
    pub exclude_dirs: Option<String>,
    #[serde(default)]
    pub include_attributes: Option<String>,
    #[serde(default)]
    pub exclude_attributes: Option<String>,
    #[serde(default)]
    pub exclude_junctions: Option<bool>,
    #[serde(default)]
    pub exclude_junction_dirs: Option<bool>,
    #[serde(default)]
    pub exclude_junction_files: Option<bool>,
    #[serde(default)]
    pub include_modified: Option<bool>,
    
    // Retry Options
    #[serde(default)]
    pub retry_count: Option<u32>,
    #[serde(default)]
    pub retry_wait: Option<u32>,
    #[serde(default)]
    pub save_retry_settings: Option<bool>,
    #[serde(default)]
    pub wait_for_share_names: Option<bool>,
    
    // Logging Options
    #[serde(default)]
    pub verbose: Option<bool>,
    #[serde(default)]
    pub no_progress: Option<bool>,
    #[serde(default)]
    pub list_only: Option<bool>,
    #[serde(default)]
    pub extra_file_info: Option<bool>,
    #[serde(default)]
    pub include_timestamps: Option<bool>,
    #[serde(default)]
    pub include_full_path: Option<bool>,
    #[serde(default)]
    pub size_in_bytes: Option<bool>,
    #[serde(default)]
    pub no_size: Option<bool>,
    #[serde(default)]
    pub no_class: Option<bool>,
    #[serde(default)]
    pub no_file_list: Option<bool>,
    #[serde(default)]
    pub no_dir_list: Option<bool>,
    #[serde(default)]
    pub show_eta: Option<bool>,
    #[serde(default)]
    pub log_to_file: Option<String>,
    #[serde(default)]
    pub log_append: Option<String>,
    #[serde(default)]
    pub tee: Option<bool>,
    #[serde(default)]
    pub no_job_header: Option<bool>,
    #[serde(default)]
    pub no_job_summary: Option<bool>,
    #[serde(default)]
    pub unicode: Option<bool>,
    
    // Performance Options
    #[serde(default)]
    pub multi_thread: Option<bool>,
}

impl Default for RobocopySettings {
    fn default() -> Self {
        Self {
            copy_subdirs: None,
            copy_empty_subdirs: None,
            levels: None,
            mirror: None,
            r#move: None,
            purge: None,
            restartable_backup: None,
            unbuffered_io: None,
            efs_raw: None,
            create_tree_only: None,
            fat_file_names: None,
            disable_long_path: None,
            copy_all: None,
            copy_data: None,
            copy_attributes: None,
            copy_timestamps: None,
            copy_security: None,
            copy_ownership: None,
            copy_auditing: None,
            copy_extended_attributes: None,
            sec: None,
            no_copy: None,
            fix_security: None,
            fix_times: None,
            include_files: None,
            exclude_files: None,
            exclude_dirs: None,
            include_attributes: None,
            exclude_attributes: None,
            exclude_junctions: None,
            exclude_junction_dirs: None,
            exclude_junction_files: None,
            include_modified: None,
            retry_count: None,
            retry_wait: None,
            save_retry_settings: None,
            wait_for_share_names: None,
            verbose: None,
            no_progress: None,
            list_only: None,
            extra_file_info: None,
            include_timestamps: None,
            include_full_path: None,
            size_in_bytes: None,
            no_size: None,
            no_class: None,
            no_file_list: None,
            no_dir_list: None,
            show_eta: None,
            log_to_file: None,
            log_append: None,
            tee: None,
            no_job_header: None,
            no_job_summary: None,
            unicode: None,
            multi_thread: None,
        }
    }
}

impl RobocopySettings {
    pub fn to_robocopy_options(&self) -> Vec<String> {
        let mut options = Vec::new();
        
        // Copy Options
        if self.copy_subdirs == Some(true) {
            options.push("/S".to_string());
        }
        if self.copy_empty_subdirs == Some(true) {
            options.push("/E".to_string());
        }
        if let Some(levels) = self.levels {
            options.push(format!("/LEV:{}", levels));
        }
        if self.mirror == Some(true) {
            options.push("/MIR".to_string());
        }
        if self.r#move == Some(true) {
            options.push("/MOV".to_string());
        }
        if self.purge == Some(true) {
            options.push("/PURGE".to_string());
        }
        
        // Advanced Copy Options
        if self.restartable_backup == Some(true) {
            options.push("/B".to_string());
        }
        if self.unbuffered_io == Some(true) {
            options.push("/J".to_string());
        }
        if self.efs_raw == Some(true) {
            options.push("/EFSRAW".to_string());
        }
        if self.create_tree_only == Some(true) {
            options.push("/CREATE".to_string());
        }
        if self.fat_file_names == Some(true) {
            options.push("/FAT".to_string());
        }
        if self.disable_long_path == Some(true) {
            options.push("/256".to_string());
        }
        
        // File Attributes
        if self.copy_all == Some(true) {
            options.push("/COPYALL".to_string());
        }
        if self.copy_data == Some(true) {
            options.push("/COPY:D".to_string());
        }
        if self.copy_attributes == Some(true) {
            options.push("/COPY:A".to_string());
        }
        if self.copy_timestamps == Some(true) {
            options.push("/COPY:T".to_string());
        }
        if self.copy_security == Some(true) {
            options.push("/COPY:S".to_string());
        }
        if self.copy_ownership == Some(true) {
            options.push("/COPY:O".to_string());
        }
        if self.copy_auditing == Some(true) {
            options.push("/COPY:U".to_string());
        }
        if self.copy_extended_attributes == Some(true) {
            options.push("/COPY:X".to_string());
        }
        if self.sec == Some(true) {
            options.push("/SEC".to_string());
        }
        if self.no_copy == Some(true) {
            options.push("/NOCOPY".to_string());
        }
        if self.fix_security == Some(true) {
            options.push("/SECFIX".to_string());
        }
        if self.fix_times == Some(true) {
            options.push("/TIMFIX".to_string());
        }
        
        // File Selection
        if let Some(ref include_files) = self.include_files {
            options.push(include_files.clone());
        }
        if let Some(ref exclude_files) = self.exclude_files {
            options.push(format!("/XF {}", exclude_files));
        }
        if let Some(ref exclude_dirs) = self.exclude_dirs {
            options.push(format!("/XD {}", exclude_dirs));
        }
        if let Some(ref include_attributes) = self.include_attributes {
            options.push(format!("/IA:{}", include_attributes));
        }
        if let Some(ref exclude_attributes) = self.exclude_attributes {
            options.push(format!("/XA:{}", exclude_attributes));
        }
        if self.exclude_junctions == Some(true) {
            options.push("/XJ".to_string());
        }
        if self.exclude_junction_dirs == Some(true) {
            options.push("/XJD".to_string());
        }
        if self.exclude_junction_files == Some(true) {
            options.push("/XJF".to_string());
        }
        if self.include_modified == Some(true) {
            options.push("/IM".to_string());
        }
        
        // Retry Options
        if let Some(retry_count) = self.retry_count {
            options.push(format!("/R:{}", retry_count));
        }
        if let Some(retry_wait) = self.retry_wait {
            options.push(format!("/W:{}", retry_wait));
        }
        if self.save_retry_settings == Some(true) {
            options.push("/REG".to_string());
        }
        if self.wait_for_share_names == Some(true) {
            options.push("/TBD".to_string());
        }
        
        // Logging Options
        if self.verbose == Some(true) {
            options.push("/V".to_string());
        }
        if self.no_progress == Some(true) {
            options.push("/NP".to_string());
        }
        if self.list_only == Some(true) {
            options.push("/L".to_string());
        }
        if self.extra_file_info == Some(true) {
            options.push("/X".to_string());
        }
        if self.include_timestamps == Some(true) {
            options.push("/TS".to_string());
        }
        if self.include_full_path == Some(true) {
            options.push("/FP".to_string());
        }
        if self.size_in_bytes == Some(true) {
            options.push("/BYTES".to_string());
        }
        if self.no_size == Some(true) {
            options.push("/NS".to_string());
        }
        if self.no_class == Some(true) {
            options.push("/NC".to_string());
        }
        if self.no_file_list == Some(true) {
            options.push("/NFL".to_string());
        }
        if self.no_dir_list == Some(true) {
            options.push("/NDL".to_string());
        }
        if self.show_eta == Some(true) {
            options.push("/ETA".to_string());
        }
        if let Some(ref log_file) = self.log_to_file {
            options.push(format!("/LOG:{}", log_file));
        }
        if let Some(ref log_append) = self.log_append {
            options.push(format!("/LOG+:{}", log_append));
        }
        if self.tee == Some(true) {
            options.push("/TEE".to_string());
        }
        if self.no_job_header == Some(true) {
            options.push("/NJH".to_string());
        }
        if self.no_job_summary == Some(true) {
            options.push("/NJS".to_string());
        }
        if self.unicode == Some(true) {
            options.push("/UNICODE".to_string());
        }
        
        // Performance Options
        if self.multi_thread == Some(true) {
            options.push("/MT".to_string());
        }
        
        options
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobocopyTask {
    pub id: String,
    pub source: String,
    pub destination: String,
    pub settings: RobocopySettings,
    pub name: Option<String>,
    pub description: Option<String>,
    pub is_active: bool,
    pub last_run: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeTask {
    pub backup_task: RobocopyTask,
    pub is_running: bool,
    pub outputs: Vec<RobocopyOutput>,
    pub status: RobocopyStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub tasks: Vec<RobocopyTask>,
    pub settings: RobocopySettings,
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskStartResult {
    pub success: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchStartResult {
    pub started_tasks: Vec<String>,
    pub failed_tasks: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchStopResult {
    pub stopped_tasks: Vec<String>,
    pub failed_tasks: Vec<String>,
}

/// 高レベルなタスク管理機能を提供するマネージャー
pub struct TaskManager {
    /// 実行時タスクの状態を保持するマップ
    runtime_tasks: Arc<RwLock<HashMap<String, RuntimeTask>>>,
    /// プロセス管理用のRobocopyManager
    robocopy_manager: Arc<RobocopyManager>,
    /// 設定ファイルのパス
    config_path: PathBuf,
}

impl TaskManager {
    pub fn new(config_path: PathBuf) -> Self {
        Self {
            runtime_tasks: Arc::new(RwLock::new(HashMap::new())),
            robocopy_manager: Arc::new(RobocopyManager::new()),
            config_path,
        }
    }

    /// 設定ファイルから初期化
    pub async fn initialize(&self) -> Result<(), String> {
        // 設定ファイルを読み込み
        let config = match self.load_config().await {
            Ok(config) => config,
            Err(_) => {
                // 設定ファイルが存在しない場合はデフォルトを作成
                let default_config = AppConfig {
                    tasks: Vec::new(),
                    settings: RobocopySettings::default(),
                    version: "1.0.0".to_string(),
                };
                self.save_config(&default_config).await?;
                default_config
            }
        };

        // タスクを実行時タスクマップに登録
        let mut runtime_tasks = self.runtime_tasks.write().await;
        for task in config.tasks {
            let runtime_task = RuntimeTask {
                backup_task: task.clone(),
                is_running: false,
                outputs: Vec::new(),
                status: RobocopyStatus::NotStarted,
            };
            runtime_tasks.insert(task.id, runtime_task);
        }

        Ok(())
    }

    /// 設定ファイルを読み込み
    pub async fn load_config(&self) -> Result<AppConfig, String> {
        if !self.config_path.exists() {
            return Err("設定ファイルが存在しません".to_string());
        }

        let content = tokio::fs::read_to_string(&self.config_path)
            .await
            .map_err(|e| format!("設定ファイルの読み込みに失敗: {}", e))?;

        serde_json::from_str(&content)
            .map_err(|e| format!("設定ファイルのパースに失敗: {}", e))
    }

    /// 設定ファイルを保存
    async fn save_config(&self, config: &AppConfig) -> Result<(), String> {
        // ディレクトリを作成
        if let Some(parent) = self.config_path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| format!("設定ディレクトリの作成に失敗: {}", e))?;
        }

        let content = serde_json::to_string_pretty(config)
            .map_err(|e| format!("設定ファイルのシリアライズに失敗: {}", e))?;

        tokio::fs::write(&self.config_path, content)
            .await
            .map_err(|e| format!("設定ファイルの書き込みに失敗: {}", e))
    }

    /// 全実行時タスクを取得
    pub async fn get_all_tasks(&self) -> Vec<RuntimeTask> {
        let runtime_tasks = self.runtime_tasks.read().await;
        runtime_tasks.values().cloned().collect()
    }

    /// 指定されたタスクを取得
    pub async fn get_task(&self, task_id: &str) -> Option<RuntimeTask> {
        let runtime_tasks = self.runtime_tasks.read().await;
        runtime_tasks.get(task_id).cloned()
    }

    /// タスク開始
    pub async fn start_task<F, G>(&self, task_id: String, output_callback: F, exit_callback: G) -> TaskStartResult
    where
        F: FnMut(Vec<RobocopyOutput>) + Send + 'static,
        G: FnMut(RobocopyProcessExit) + Send + 'static,
    {
        let runtime_task = {
            let runtime_tasks = self.runtime_tasks.read().await;
            match runtime_tasks.get(&task_id) {
                Some(task) => task.clone(),
                None => {
                    return TaskStartResult {
                        success: false,
                        message: format!("タスクID {} が見つかりません", task_id),
                    };
                }
            }
        };

        if runtime_task.is_running {
            return TaskStartResult {
                success: false,
                message: "タスクは既に実行中です".to_string(),
            };
        }

        let start_info = RobocopyStartInfo {
            task_id: task_id.clone(),
            source: runtime_task.backup_task.source,
            destination: runtime_task.backup_task.destination,
            options: runtime_task.backup_task.settings.to_robocopy_options(),
        };

        match self.robocopy_manager.start_task(start_info, output_callback, exit_callback).await {
            Ok(_) => {
                // タスクの状態を更新
                {
                    let mut tasks = self.runtime_tasks.write().await;
                    if let Some(runtime_task) = tasks.get_mut(&task_id) {
                        runtime_task.is_running = true;
                        runtime_task.status = RobocopyStatus::Running;
                        runtime_task.backup_task.last_run = Some(Utc::now());
                    }
                }
                TaskStartResult {
                    success: true,
                    message: "タスクが正常に開始されました".to_string(),
                }
            }
            Err(e) => TaskStartResult {
                success: false,
                message: e,
            },
        }
    }

    /// タスク停止
    pub async fn stop_task(&self, task_id: String) -> TaskStartResult {
        match self.robocopy_manager.stop_task(&task_id) {
            Ok(result) => {
                if matches!(result.status, crate::RobocopyStopStatus::Success) {
                    // タスクの状態を更新
                    {
                        let mut tasks = self.runtime_tasks.write().await;
                        if let Some(runtime_task) = tasks.get_mut(&task_id) {
                            runtime_task.is_running = false;
                            runtime_task.status = RobocopyStatus::Stopped;
                        }
                    }
                    TaskStartResult {
                        success: true,
                        message: "タスクが正常に停止されました".to_string(),
                    }
                } else {
                    TaskStartResult {
                        success: false,
                        message: "タスクが見つかりませんでした".to_string(),
                    }
                }
            }
            Err(e) => TaskStartResult {
                success: false,
                message: e,
            },
        }
    }

    /// 全アクティブタスクを開始
    pub async fn start_all_active_tasks<F, G>(&self, output_callback: F, exit_callback: G) -> BatchStartResult
    where
        F: FnMut(Vec<RobocopyOutput>) + Send + 'static + Clone,
        G: FnMut(RobocopyProcessExit) + Send + 'static + Clone,
    {
        let mut started_tasks = Vec::new();
        let mut failed_tasks = Vec::new();

        let runtime_tasks = self.runtime_tasks.read().await;
        let active_task_ids: Vec<String> = runtime_tasks
            .iter()
            .filter(|(_, task)| task.backup_task.is_active && !task.is_running)
            .map(|(id, _)| id.clone())
            .collect();
        drop(runtime_tasks);

        for task_id in active_task_ids {
            let result = self.start_task(task_id.clone(), output_callback.clone(), exit_callback.clone()).await;
            if result.success {
                started_tasks.push(task_id);
            } else {
                failed_tasks.push(task_id);
            }
        }

        BatchStartResult {
            started_tasks,
            failed_tasks,
        }
    }

    /// 全タスクを停止
    pub async fn stop_all_tasks(&self) -> BatchStopResult {
        let mut stopped_tasks = Vec::new();
        let mut failed_tasks = Vec::new();

        let runtime_tasks = self.runtime_tasks.read().await;
        let running_task_ids: Vec<String> = runtime_tasks
            .iter()
            .filter(|(_, task)| task.is_running)
            .map(|(id, _)| id.clone())
            .collect();
        drop(runtime_tasks);

        for task_id in running_task_ids {
            let result = self.stop_task(task_id.clone()).await;
            if result.success {
                stopped_tasks.push(task_id);
            } else {
                failed_tasks.push(task_id);
            }
        }

        BatchStopResult {
            stopped_tasks,
            failed_tasks,
        }
    }

    /// タスクの出力をクリア
    pub async fn clear_task_outputs(&self, task_id: String) {
        let mut runtime_tasks = self.runtime_tasks.write().await;
        if let Some(runtime_task) = runtime_tasks.get_mut(&task_id) {
            runtime_task.outputs.clear();
        }
    }

    /// Robocopy出力を処理
    pub async fn handle_robocopy_output(&self, output: RobocopyOutput) {
        let mut runtime_tasks = self.runtime_tasks.write().await;
        if let Some(runtime_task) = runtime_tasks.get_mut(&output.task_id) {
            runtime_task.outputs.push(output);
        }
    }

    /// プロセス終了を処理
    pub async fn handle_process_exit(&self, exit_event: RobocopyProcessExit) {
        let mut runtime_tasks = self.runtime_tasks.write().await;
        if let Some(runtime_task) = runtime_tasks.get_mut(&exit_event.task_id) {
            runtime_task.is_running = false;
            runtime_task.status = if exit_event.exit_code == Some(0) || exit_event.exit_code == Some(1) {
                RobocopyStatus::Completed
            } else {
                RobocopyStatus::Failed
            };
        }
    }
}
use crate::{
    output::{handle_output_stream, output_flush_task, OutputBuffer},
    task_manager::TaskJoinMap,
    types::{RobocopyOutput, RobocopyProcessExit, RobocopyStartInfo, RobocopyStopResult, RobocopyStopStatus},
};
use chrono::Utc;
use std::sync::Arc;
use std::process::Stdio;
use tokio::{
    io::BufReader,
    process::Command,
    sync::Mutex,
};
use uuid::Uuid;

/// Robocopyプロセスの管理を行うメインクラス
pub struct RobocopyManager {
    join_map: Arc<TaskJoinMap>,
}

impl RobocopyManager {
    /// 新しいRobocopyManagerを作成
    pub fn new() -> Self {
        Self {
            join_map: Arc::new(TaskJoinMap::new()),
        }
    }

    /// 指定されたタスクIDでRobocopyプロセスを開始
    /// 
    /// # Arguments
    /// 
    /// * `start_info` - Robocopyプロセス開始情報
    /// * `output_callback` - 出力コールバック関数
    /// * `exit_callback` - プロセス終了コールバック関数
    /// 
    /// # Returns
    /// 
    /// 成功時は`Ok(())`、失敗時は`Err(String)`
    pub async fn start_task<F, G>(
        &self,
        start_info: RobocopyStartInfo,
        output_callback: F,
        mut exit_callback: G,
    ) -> Result<(), String>
    where
        F: FnMut(Vec<RobocopyOutput>) + Send + 'static,
        G: FnMut(RobocopyProcessExit) + Send + 'static,
    {
        // 新しいプロセスIDを生成
        let process_id = Uuid::new_v4().to_string();

        println!(
            "[DEBUG] Robocopyプロセスを開始: タスクID={}, プロセスID={}, ソース={}, 先={}, オプション={:?}",
            start_info.task_id, process_id, start_info.source, start_info.destination, start_info.options
        );

        // Robocopyコマンドを構築
        let mut cmd = Command::new("robocopy");
        cmd.arg(&start_info.source)
            .arg(&start_info.destination)
            .args(&start_info.options)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        // プロセスを開始
        match cmd.spawn() {
            Ok(mut child) => {
                let stdout = child.stdout.take().unwrap();
                let stderr = child.stderr.take().unwrap();

                // 出力バッファを作成（stdout/stderr共通）
                let output_buffer = Arc::new(Mutex::new(OutputBuffer::new()));

                // 出力フラッシュタスクを開始
                let task_id_flush = start_info.task_id.clone();
                let output_buffer_flush = Arc::clone(&output_buffer);
                tokio::spawn(async move {
                    output_flush_task(output_buffer_flush, task_id_flush, output_callback).await;
                });

                // stdout タスク
                let task_id_stdout = start_info.task_id.clone();
                let output_buffer_stdout = Arc::clone(&output_buffer);
                tokio::spawn(async move {
                    let reader = BufReader::new(stdout);
                    handle_output_stream(reader, output_buffer_stdout, task_id_stdout, false).await;
                });

                // stderr タスク
                let task_id_stderr = start_info.task_id.clone();
                let output_buffer_stderr = Arc::clone(&output_buffer);
                tokio::spawn(async move {
                    let reader = BufReader::new(stderr);
                    handle_output_stream(reader, output_buffer_stderr, task_id_stderr, true).await;
                });

                let task_id_clone = start_info.task_id.clone();

                self.join_map.spawn(task_id_clone.clone(), async move {
                    let status = child.wait().await;
                    let exit_code = match &status {
                        Ok(exit_status) => exit_status.code(),
                        Err(_) => None,
                    };
                    
                    println!("[DEBUG] Robocopyプロセス終了: タスクID={}, 終了コード={:?}", task_id_clone, exit_code);
                    
                    // プロセス終了イベントを送信
                    let exit_event = RobocopyProcessExit {
                        task_id: task_id_clone.clone(),
                        exit_code,
                        timestamp: Utc::now(),
                    };
                    
                    exit_callback(exit_event);
                    
                    status
                });

                println!(
                    "[DEBUG] プロセス開始成功: タスクID={}, プロセスID={}",
                    start_info.task_id, process_id,
                );

                Ok(())
            }
            Err(e) => {
                println!(
                    "[DEBUG] プロセス開始失敗: タスクID={}, プロセスID={}, エラー={}",
                    start_info.task_id, process_id, e
                );
                Err(format!("Robocopyプロセスの開始に失敗しました: {}", e))
            }
        }
    }

    /// プロセスを停止（タスクIDベース）
    /// 
    /// # Arguments
    /// 
    /// * `task_id` - 停止するタスクのID
    /// 
    /// # Returns
    /// 
    /// 停止結果
    pub fn stop_task(&self, task_id: &str) -> Result<RobocopyStopResult, String> {
        println!("[DEBUG] プロセス停止開始: タスクID={}", task_id);

        // プロセスを停止
        if !self.join_map.contains_key(task_id) {
            println!("[DEBUG] タスクIDが見つかりません: {}", task_id);
            return Ok(RobocopyStopResult {
                status: RobocopyStopStatus::NotFound,
            });
        }

        let abort_result = self.join_map.abort(task_id);
        if !abort_result {
            println!("[DEBUG] タスクIDの停止に失敗: {}", task_id);
            return Err(format!("タスクID {} の停止に失敗しました", task_id));
        }
        println!("[DEBUG] スレッド停止完了: タスクID={}", task_id);

        Ok(RobocopyStopResult {
            status: RobocopyStopStatus::Success,
        })
    }

    /// 実行中のタスクが存在するかチェック
    pub fn has_running_task(&self, task_id: &str) -> bool {
        self.join_map.contains_key(task_id)
    }
}

impl Default for RobocopyManager {
    fn default() -> Self {
        Self::new()
    }
}
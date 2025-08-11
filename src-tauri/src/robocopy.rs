use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::process::Stdio;
use tauri::{AppHandle, Emitter};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, BufReader},
    process::Command,
};
use uuid::Uuid;
use encoding_rs::{SHIFT_JIS, UTF_8};

use crate::join_map::CustomJoinMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobocopyStartInfo {
    pub task_id: String,
    pub source: String,
    pub destination: String,
    pub options: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RobocopyStopStatus {
    Success,
    NotFound,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobocopyStopResult {
    pub status: RobocopyStopStatus,
}

/// Robocopyからの出力行
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobocopyOutput {
    pub task_id: String,
    pub line: String,
    pub timestamp: DateTime<Utc>,
    pub is_error: bool,
}

/// Robocopyプロセス終了通知
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobocopyProcessExit {
    pub task_id: String,
    pub exit_code: Option<i32>,
    pub timestamp: DateTime<Utc>,
}

/// ストリームからの出力を読み取り、適切なエンコーディングで変換してイベントを送信する
async fn handle_output_stream<T: AsyncReadExt + Unpin>(
    mut reader: BufReader<T>,
    app_handle: AppHandle,
    task_id: String,
    is_error: bool,
) {
    loop {
        let mut line_buffer = Vec::new();
        match reader.read_until(b'\n', &mut line_buffer).await {
            Ok(0) => {
                let stream_type = if is_error { "STDERR" } else { "STDOUT" };
                println!("[DEBUG] {}読み取り終了: タスクID={}", stream_type, task_id);
                break;
            }
            Ok(_) => {
                // Shift-JISからUTF-8に変換
                let (decoded, _, had_errors) = SHIFT_JIS.decode(&line_buffer);
                let line = if had_errors {
                    // Shift-JIS変換に失敗した場合はUTF-8として試行
                    let (decoded_utf8, _, _) = UTF_8.decode(&line_buffer);
                    let line = decoded_utf8.trim_end_matches('\n').trim_end_matches('\r');
                    if is_error {
                        eprintln!("STDERR (UTF-8): {}", line);
                    } else {
                        println!("STDOUT (UTF-8): {}", line);
                    }
                    line.to_string()
                } else {
                    let line = decoded.trim_end_matches('\n').trim_end_matches('\r');
                    if is_error {
                        eprintln!("STDERR: {}", line);
                    } else {
                        println!("STDOUT: {}", line);
                    }
                    line.to_string()
                };

                let output = RobocopyOutput {
                    task_id: task_id.clone(),
                    line,
                    timestamp: Utc::now(),
                    is_error,
                };
                if let Err(e) = app_handle.emit("robocopy-output", output) {
                    eprintln!("[ERROR] イベント送信失敗: {}", e);
                }
            }
            Err(e) => {
                let stream_type = if is_error { "STDERR" } else { "STDOUT" };
                eprintln!("[ERROR] {}読み取りエラー: {}", stream_type, e);
                break;
            }
        }
    }
}


/// 指定されたタスクIDでRobocopyプロセスを開始（既存のタスクIDがある場合は終了して再起動）
pub fn start_task(
    app_handle: AppHandle,
    join_map: &CustomJoinMap,
    start_info: RobocopyStartInfo,
) -> Result<(), String> {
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

            // stdout タスク
            let app_handle_stdout = app_handle.clone();
            let task_id_stdout = start_info.task_id.clone();
            tauri::async_runtime::spawn(async move {
                let reader = BufReader::new(stdout);
                handle_output_stream(reader, app_handle_stdout, task_id_stdout, false).await;
            });

            // stderr タスク
            let app_handle_stderr = app_handle.clone();
            let task_id_stderr = start_info.task_id.clone();
            tauri::async_runtime::spawn(async move {
                let reader = BufReader::new(stderr);
                handle_output_stream(reader, app_handle_stderr, task_id_stderr, true).await;
            });

            let task_id_clone = start_info.task_id.clone();
            let app_handle_process = app_handle.clone();

            join_map.spawn(task_id_clone.clone(), async move {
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
                
                if let Err(e) = app_handle_process.emit("robocopy-process-exit", exit_event) {
                    eprintln!("[ERROR] プロセス終了イベント送信失敗: {}", e);
                }
                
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
pub fn stop_process(
    join_map: &CustomJoinMap,
    task_id: &str,
) -> Result<RobocopyStopResult, String> {
    println!("[DEBUG] プロセス停止開始: タスクID={}", task_id);

    // プロセスを停止
    {
        if !join_map.contains_key(task_id) {
            println!("[DEBUG] タスクIDが見つかりません: {}", task_id);
            return Ok(RobocopyStopResult {
                status: RobocopyStopStatus::NotFound,
            });
        }

        let abort_result = join_map.abort(task_id);
        if !abort_result {
            println!("[DEBUG] タスクIDの停止に失敗: {}", task_id);
            return Err(format!("タスクID {} の停止に失敗しました", task_id));
        }
        println!("[DEBUG] スレッド停止完了: タスクID={}", task_id);
    }

    Ok(RobocopyStopResult {
        status: RobocopyStopStatus::Success,
    })
}
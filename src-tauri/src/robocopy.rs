use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::process::Stdio;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, BufReader},
    process::Command,
    sync::Mutex,
    time::{interval, Duration},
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

/// 出力行のバッファ（プール用）
#[derive(Debug, Clone)]
struct OutputBuffer {
    outputs: Vec<RobocopyOutput>,
}

impl OutputBuffer {
    fn new() -> Self {
        Self { outputs: Vec::new() }
    }
    
    fn add(&mut self, output: RobocopyOutput) {
        self.outputs.push(output);
    }
    
    fn drain(&mut self) -> Vec<RobocopyOutput> {
        std::mem::take(&mut self.outputs)
    }
    
    fn is_empty(&self) -> bool {
        self.outputs.is_empty()
    }
}

/// ストリームからの出力を読み取り、適切なエンコーディングで変換してバッファに追加する
async fn handle_output_stream<T: AsyncReadExt + Unpin>(
    mut reader: BufReader<T>,
    output_buffer: Arc<Mutex<OutputBuffer>>,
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
                
                // バッファに追加
                let mut buffer = output_buffer.lock().await;
                buffer.add(output);
            }
            Err(e) => {
                let stream_type = if is_error { "STDERR" } else { "STDOUT" };
                eprintln!("[ERROR] {}読み取りエラー: {}", stream_type, e);
                break;
            }
        }
    }
}

/// バッファされた出力を定期的にイベント送信するタスク
async fn output_flush_task(
    app_handle: AppHandle,
    output_buffer: Arc<Mutex<OutputBuffer>>,
    task_id: String,
) {
    let mut timer = interval(Duration::from_millis(16)); // 1/60秒 ≈ 16.67ms
    
    loop {
        timer.tick().await;
        
        let outputs = {
            let mut buffer = output_buffer.lock().await;
            
            if buffer.is_empty() {
                continue;
            }
            
            buffer.drain()
        };
        
        // task_idとstdout/stderr別にグループ化
        let mut stdout_lines = Vec::new();
        let mut stderr_lines = Vec::new();
        
        for output in outputs {
            if output.task_id == task_id {
                if output.is_error {
                    stderr_lines.push(output.line);
                } else {
                    stdout_lines.push(output.line);
                }
            }
        }
        
        let current_timestamp = Utc::now();
        
        // stdout用のまとめられたイベントを送信
        if !stdout_lines.is_empty() {
            let stdout_output = RobocopyOutput {
                task_id: task_id.clone(),
                line: stdout_lines.join("\n"),
                timestamp: current_timestamp,
                is_error: false,
            };
            if let Err(e) = app_handle.emit("robocopy-output", stdout_output) {
                eprintln!("[ERROR] STDOUTイベント送信失敗: {}", e);
            }
        }
        
        // stderr用のまとめられたイベントを送信
        if !stderr_lines.is_empty() {
            let stderr_output = RobocopyOutput {
                task_id: task_id.clone(),
                line: stderr_lines.join("\n"),
                timestamp: current_timestamp,
                is_error: true,
            };
            if let Err(e) = app_handle.emit("robocopy-output", stderr_output) {
                eprintln!("[ERROR] STDERRイベント送信失敗: {}", e);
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

            // 出力バッファを作成（stdout/stderr共通）
            let output_buffer = Arc::new(Mutex::new(OutputBuffer::new()));

            // 出力フラッシュタスクを開始
            let app_handle_flush = app_handle.clone();
            let task_id_flush = start_info.task_id.clone();
            let output_buffer_flush = Arc::clone(&output_buffer);
            tauri::async_runtime::spawn(async move {
                output_flush_task(app_handle_flush, output_buffer_flush, task_id_flush).await;
            });

            // stdout タスク
            let task_id_stdout = start_info.task_id.clone();
            let output_buffer_stdout = Arc::clone(&output_buffer);
            tauri::async_runtime::spawn(async move {
                let reader = BufReader::new(stdout);
                handle_output_stream(reader, output_buffer_stdout, task_id_stdout, false).await;
            });

            // stderr タスク
            let task_id_stderr = start_info.task_id.clone();
            let output_buffer_stderr = Arc::clone(&output_buffer);
            tauri::async_runtime::spawn(async move {
                let reader = BufReader::new(stderr);
                handle_output_stream(reader, output_buffer_stderr, task_id_stderr, true).await;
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
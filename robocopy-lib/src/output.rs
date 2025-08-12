use crate::types::RobocopyOutput;
use chrono::Utc;
use encoding_rs::{SHIFT_JIS, UTF_8};
use std::sync::Arc;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, BufReader},
    sync::Mutex,
    time::{interval, Duration},
};

/// 出力行のバッファ（プール用）
#[derive(Debug, Clone)]
pub struct OutputBuffer {
    outputs: Vec<RobocopyOutput>,
}

impl OutputBuffer {
    pub fn new() -> Self {
        Self { outputs: Vec::new() }
    }
    
    pub fn add(&mut self, output: RobocopyOutput) {
        self.outputs.push(output);
    }
    
    pub fn drain(&mut self) -> Vec<RobocopyOutput> {
        std::mem::take(&mut self.outputs)
    }
    
    pub fn is_empty(&self) -> bool {
        self.outputs.is_empty()
    }
}

/// ストリームからの出力を読み取り、適切なエンコーディングで変換してバッファに追加する
pub async fn handle_output_stream<T: AsyncReadExt + Unpin>(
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

/// バッファされた出力を定期的にコールバックに送信するタスク
pub async fn output_flush_task<F>(
    output_buffer: Arc<Mutex<OutputBuffer>>,
    task_id: String,
    mut callback: F,
) where
    F: FnMut(Vec<RobocopyOutput>) + Send,
{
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
        let mut batched_outputs = Vec::new();
        
        // stdout用のまとめられた出力を作成
        if !stdout_lines.is_empty() {
            let stdout_output = RobocopyOutput {
                task_id: task_id.clone(),
                line: stdout_lines.join("\n"),
                timestamp: current_timestamp,
                is_error: false,
            };
            batched_outputs.push(stdout_output);
        }
        
        // stderr用のまとめられた出力を作成
        if !stderr_lines.is_empty() {
            let stderr_output = RobocopyOutput {
                task_id: task_id.clone(),
                line: stderr_lines.join("\n"),
                timestamp: current_timestamp,
                is_error: true,
            };
            batched_outputs.push(stderr_output);
        }
        
        if !batched_outputs.is_empty() {
            callback(batched_outputs);
        }
    }
}
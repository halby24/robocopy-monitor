use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// Robocopyプロセス開始情報
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobocopyStartInfo {
    pub task_id: String,
    pub source: String,
    pub destination: String,
    pub options: Vec<String>,
}

/// Robocopyプロセス停止ステータス
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RobocopyStopStatus {
    Success,
    NotFound,
}

/// Robocopyプロセス停止結果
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
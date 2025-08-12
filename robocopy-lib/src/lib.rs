//! # Robocopy Library
//! 
//! A Rust library for managing Robocopy processes with async output handling and task management.
//! 
//! ## Features
//! 
//! - Async Robocopy process execution
//! - Real-time output streaming with buffering
//! - Shift-JIS to UTF-8 encoding conversion
//! - Task-based process management
//! - Event-driven architecture
//! 
//! ## Example
//! 
//! ```rust
//! use robocopy_lib::{RobocopyManager, RobocopyStartInfo};
//! 
//! #[tokio::main]
//! async fn main() {
//!     let manager = RobocopyManager::new();
//!     
//!     let start_info = RobocopyStartInfo {
//!         task_id: "backup-task".to_string(),
//!         source: "C:\\Source".to_string(),
//!         destination: "C:\\Destination".to_string(),
//!         options: vec!["/MIR".to_string()],
//!     };
//!     
//!     manager.start_task(start_info, |output| {
//!         println!("Output: {}", output.line);
//!     }).await.unwrap();
//! }
//! ```

pub mod process;
pub mod task_manager;
pub mod types;
pub mod output;
pub mod manager;

pub use process::RobocopyManager;
pub use types::{RobocopyStartInfo, RobocopyOutput, RobocopyProcessExit, RobocopyStopResult, RobocopyStopStatus};
pub use task_manager::TaskJoinMap;
pub use output::OutputBuffer;
pub use manager::{
    TaskManager, RobocopyTask, RobocopySettings, RuntimeTask, RobocopyStatus,
    AppConfig, TaskStartResult, BatchStartResult, BatchStopResult
};
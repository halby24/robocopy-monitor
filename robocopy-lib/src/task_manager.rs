use std::{
    collections::HashMap,
    io,
    process::ExitStatus,
    sync::{Arc, Mutex},
};
use tokio::task::JoinHandle;

/// Type alias for the complex JoinHandle type
type TaskJoinHandle = JoinHandle<(String, Result<ExitStatus, io::Error>)>;

/// カスタムJoinMapもどき - 非同期タスクの管理
pub struct TaskJoinMap {
    tasks: Arc<Mutex<HashMap<String, TaskJoinHandle>>>,
}

impl TaskJoinMap {
    /// 新しいTaskJoinMapを作成
    pub fn new() -> Self {
        Self {
            tasks: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// 新しいタスクをspawn
    pub fn spawn<F>(&self, key: String, future: F)
    where
        F: std::future::Future<Output = Result<ExitStatus, io::Error>> + Send + 'static,
    {
        let key_clone = key.clone();
        let tasks_clone = self.tasks.clone();
        let handle = tokio::spawn(async move {
            let result = future.await;
            
            // タスク完了時に自動的にマップから削除
            {
                let mut tasks = tasks_clone.lock().unwrap();
                tasks.remove(&key_clone);
                println!("[DEBUG] タスク自動削除完了: タスクID={}", key_clone);
            }
            
            (key_clone, result)
        });

        // タスクを登録
        {
            let mut tasks = self.tasks.lock().unwrap();
            tasks.insert(key, handle);
        }
    }

    /// タスクが存在するかチェック
    pub fn contains_key(&self, key: &str) -> bool {
        let tasks = self.tasks.lock().unwrap();
        tasks.contains_key(key)
    }

    /// タスクを中断
    pub fn abort(&self, key: &str) -> bool {
        let mut tasks = self.tasks.lock().unwrap();
        if let Some(join_handle) = tasks.remove(key) {
            join_handle.abort();
            true
        } else {
            false
        }
    }
}

impl Default for TaskJoinMap {
    fn default() -> Self {
        Self::new()
    }
}
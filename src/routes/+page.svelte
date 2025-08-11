<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import type { RuntimeTask } from "../lib/types";
  import { configStore } from '../lib/stores/config-store';
  import { taskManager } from '../lib/stores/task-manager';
  import TaskEditor from '../lib/components/TaskEditor.svelte';

  // Reactive stores
  const runtimeTasks = taskManager.tasks;
  const runningCount = taskManager.runningCount;
  
  let showNewTaskEditor = $state(false);
  // editingTaskId is no longer needed as TaskEditor manages its own state

  onMount(async () => {
    // Initialize task manager
    await taskManager.initialize();
  });

  onDestroy(() => {
    taskManager.destroy();
  });

  function showNewTask() {
    showNewTaskEditor = true;
  }

  // editTask function is no longer needed

  function handleNewTaskCancel() {
    showNewTaskEditor = false;
  }

  function handleNewTaskSave() {
    showNewTaskEditor = false;
  }

  async function startTask(task: RuntimeTask) {
    try {
      // 開始時にログをクリア
      clearTaskLog(task.backupTask.id);
      
      // タスクマネージャーに委譲（保存された設定を使用）
      const result = await taskManager.startTaskWithStoredSettings(task.backupTask.id);
      if (!result.success) {
        alert(`タスクの開始に失敗しました: ${result.error}`);
      }
    } catch (error) {
      console.error('Failed to start task:', error);
      alert(`タスクの開始に失敗しました: ${error}`);
    }
  }

  async function stopTask(task: RuntimeTask) {
    try {
      const result = await taskManager.stopTask(task.backupTask.id);
      if (!result.success) {
        alert(`タスクの停止に失敗しました: ${result.error}`);
      }
    } catch (error) {
      console.error('Failed to stop task:', error);
      alert(`タスクの停止に失敗しました: ${error}`);
    }
  }

  async function removeTask(taskId: string) {
    const task = taskManager.getTask(taskId);
    if (task && task.isRunning) {
      await stopTask(task);
    }
    await configStore.removeTask(taskId);
  }

  function clearTaskLog(taskId: string) {
    taskManager.clearTaskOutputs(taskId);
  }

  async function duplicateTask(task: RuntimeTask) {
    try {
      // 新しいタスクIDを生成
      const newTaskId = crypto.randomUUID();
      
      // タスク名に "(コピー)" を追加
      const originalName = task.backupTask.name || `${task.backupTask.source} → ${task.backupTask.destination}`;
      const newName = `${originalName} (コピー)`;
      
      // 新しいタスクを作成
      const duplicatedTask = {
        id: newTaskId,
        source: task.backupTask.source,
        destination: task.backupTask.destination,
        settings: { ...task.backupTask.settings }, // 設定オブジェクトをコピー
        name: newName,
        isActive: true,
      };
      
      // configStoreに追加
      await configStore.addTask(duplicatedTask);
      
    } catch (error) {
      console.error('Failed to duplicate task:', error);
      alert(`タスクの複製に失敗しました: ${error}`);
    }
  }


  // 自動スクロール機能
  $effect(() => {
    $runtimeTasks.forEach(task => {
      if (task.outputs.length > 0) {
        const logElement = document.getElementById(`output-${task.backupTask.id}`);
        if (logElement) {
          logElement.scrollTop = logElement.scrollHeight;
        }
      }
    });
  });
</script>

<main class="container mx-auto max-w-6xl p-6">
  <h1 class="text-3xl font-bold text-center mb-8">Robocopy Monitor</h1>

  <!-- 新しいタスクエディタ -->
  {#if showNewTaskEditor}
    <div class="mb-8">
      <TaskEditor 
        oncancel={handleNewTaskCancel} 
        onsave={handleNewTaskSave} 
      />
    </div>
  {/if}

  <!-- 編集中のタスクエディタは削除（インライン編集に移行） -->

  <!-- タスク一覧 -->
  <div class="card bg-base-100 shadow-xl">
    <div class="card-body">
      <div class="flex justify-between items-center mb-4">
        <h2 class="card-title text-xl">バックアップタスク</h2>
        <div class="flex gap-2">
          <button 
            class="btn btn-neutral btn-sm" 
            onclick={configStore.openConfigFile}
            title="設定ファイルをエクスプローラーで開きます"
          >
            設定ファイルを開く
          </button>
          <button class="btn btn-primary btn-sm" onclick={showNewTask}>タスクを追加</button>
        </div>
      </div>
      
      {#each $runtimeTasks as task (task.backupTask.id)}
        <div class="card bg-base-200 shadow-md mb-4">
          <div class="card-body">
            <TaskEditor 
              {task}
              onTaskStart={startTask}
              onTaskStop={stopTask}
              onTaskRemove={removeTask}
              onTaskClearLog={clearTaskLog}
              onTaskDuplicate={duplicateTask}
            />
          </div>
        </div>
      {/each}
      
      {#if $runtimeTasks.length === 0}
        <div class="text-center py-8">
          <div class="text-base-content/60">
            <p>バックアップタスクがありません。上記のフォームから新しいタスクを追加してください。</p>
          </div>
        </div>
      {/if}
    </div>
  </div>
</main>


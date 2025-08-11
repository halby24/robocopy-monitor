<script lang="ts">
  import type { RuntimeTask, RobocopyTask } from "../types";
  import type { RobocopySettings } from "../services/RobocopyService";
  import { getRobocopyService } from "../services/RobocopyService";
  import { open } from "@tauri-apps/plugin-dialog";
  import { configStore } from "../stores/config-store";
  interface Props {
    task?: RuntimeTask;
    onTaskStart?: (task: RuntimeTask) => void;
    onTaskStop?: (task: RuntimeTask) => void;
    onTaskRemove?: (taskId: string) => void;
    onTaskClearLog?: (taskId: string) => void;
    oncancel?: () => void;
    onsave?: () => void;
  }

  const { task, onTaskStart, onTaskStop, onTaskRemove, onTaskClearLog, oncancel, onsave }: Props = $props();
  
  let isEditing = $state(false);

  let editingTask = $state({
    source: task?.backupTask.source || "",
    destination: task?.backupTask.destination || "",
    settings: {
      mirror: true,
      retryCount: 3,
      retryWait: 1,
    } as RobocopySettings,
    name: task?.backupTask.name || "",
  });

  const optionPresets: Record<string, RobocopySettings> = {
    mirror: {
      mirror: true,
      retryCount: 3,
      retryWait: 10,
    },
    copy_new: {
      copySubdirs: true,
      retryCount: 3,
      retryWait: 10,
    },
    backup_full: {
      mirror: true,
      retryCount: 3,
      retryWait: 10,
      verbose: true,
    },
    sync_folders: {
      mirror: true,
      retryCount: 1,
      retryWait: 1,
      excludeDirs: "$RECYCLE.BIN 'System Volume Information'",
    },
  };

  // タスクが提供された場合、保存されたオプションから設定を復元
  $effect(() => {
    if (task) {
      const serviceResult = getRobocopyService();
      if (serviceResult.isOk()) {
        const restoredSettings = serviceResult.value.parseRobocopyOptions(
          task.backupTask.options
        );
        editingTask.settings = restoredSettings;
      }
    }
  });

  // タスクが変更された時に編集フィールドを更新
  $effect(() => {
    if (task) {
      editingTask.source = task.backupTask.source;
      editingTask.destination = task.backupTask.destination;
      editingTask.name = task.backupTask.name;
    }
  });

  async function saveTask() {
    if (!editingTask.source || !editingTask.destination) return;

    const serviceResult = getRobocopyService();
    if (serviceResult.isErr()) {
      alert("設定の変換に失敗しました");
      return;
    }

    const options = serviceResult.value.buildRobocopyOptions(
      editingTask.settings
    );

    if (!task) {
      // 新しいタスクを作成
      const taskId = crypto.randomUUID();
      const newTask: RobocopyTask = {
        id: taskId,
        source: editingTask.source,
        destination: editingTask.destination,
        options: options,
        name:
          editingTask.name ||
          `${editingTask.source} → ${editingTask.destination}`,
        isActive: true,
      };
      await configStore.addTask(newTask);
    } else {
      // 既存のタスクを更新
      await configStore.updateTask(task.backupTask.id, {
        source: editingTask.source,
        destination: editingTask.destination,
        options: options,
        name:
          editingTask.name ||
          `${editingTask.source} → ${editingTask.destination}`,
      });
    }

    isEditing = false;
    onsave?.();
  }

  function cancelEdit() {
    if (task) {
      // 既存タスクの場合は元の値に戻す
      editingTask = {
        source: task.backupTask.source,
        destination: task.backupTask.destination,
        name: task.backupTask.name,
        settings: editingTask.settings // 設定は$effectで復元される
      };
      isEditing = false;
    } else {
      oncancel?.();
    }
  }

  function startEdit() {
    isEditing = true;
  }

  async function selectSourceFolder() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "ソースフォルダを選択",
      });
      if (selected && typeof selected === "string") {
        editingTask.source = selected;
      }
    } catch (error) {
      console.error("フォルダ選択エラー:", error);
    }
  }

  async function selectDestinationFolder() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "宛先フォルダを選択",
      });
      if (selected && typeof selected === "string") {
        editingTask.destination = selected;
      }
    } catch (error) {
      console.error("フォルダ選択エラー:", error);
    }
  }

  function buildOptionsPreview(settings: RobocopySettings): string {
    const serviceResult = getRobocopyService();
    if (serviceResult.isErr()) {
      return "エラー: 設定の変換に失敗しました";
    }

    try {
      const options = serviceResult.value.buildRobocopyOptions(settings);
      return options.join(" ") || "（オプションなし）";
    } catch (error) {
      return "エラー: 設定の変換に失敗しました";
    }
  }

  function applyPreset(presetKey: keyof typeof optionPresets) {
    editingTask.settings = { ...optionPresets[presetKey] };
  }
</script>

{#if !task || isEditing}
  <!-- 新規作成または編集モード -->
  <div class="{task ? 'bg-base-300 p-4 rounded-lg border-2 border-primary' : 'card bg-base-100 shadow-xl'}">
    <div class="{task ? '' : 'card-body'}">
      <h2 class="{task ? 'text-lg font-semibold mb-3' : 'card-title text-xl mb-4'}">
        {task ? "バックアップタスクを編集" : "新しいバックアップタスクを追加"}
      </h2>

      <div class="form-control {task ? 'mb-3' : 'mb-4'}">
        <label class="label {task ? 'py-1' : ''}" for="name-{task?.backupTask.id || 'new'}">
          <span class="label-text font-medium {task ? 'text-sm' : ''}">
            タスク名（オプション）:
          </span>
        </label>
        <input
          id="name-{task?.backupTask.id || 'new'}"
          type="text"
          bind:value={editingTask.name}
          placeholder="バックアップタスクの名前"
          class="input input-bordered {task ? 'input-sm' : ''} w-full"
        />
      </div>

      <div class="form-control {task ? 'mb-3' : 'mb-4'}">
        <label class="label {task ? 'py-1' : ''}" for="source-{task?.backupTask.id || 'new'}">
          <span class="label-text font-medium {task ? 'text-sm' : ''}">
            ソースフォルダ:
          </span>
        </label>
        <div class="join">
          <input
            id="source-{task?.backupTask.id || 'new'}"
            type="text"
            bind:value={editingTask.source}
            placeholder="C:\\source\\folder"
            class="input input-bordered {task ? 'input-sm' : ''} join-item flex-1"
          />
          <button
            type="button"
            class="btn btn-neutral {task ? 'btn-sm' : ''} join-item"
            onclick={selectSourceFolder}>選択</button
          >
        </div>
      </div>

      <div class="form-control {task ? 'mb-3' : 'mb-4'}">
        <label class="label {task ? 'py-1' : ''}" for="destination-{task?.backupTask.id || 'new'}">
          <span class="label-text font-medium {task ? 'text-sm' : ''}">
            宛先フォルダ:
          </span>
        </label>
        <div class="join">
          <input
            id="destination-{task?.backupTask.id || 'new'}"
            type="text"
            bind:value={editingTask.destination}
            placeholder="D:\\backup\\folder"
            class="input input-bordered {task ? 'input-sm' : ''} join-item flex-1"
          />
          <button
            type="button"
            class="btn btn-neutral {task ? 'btn-sm' : ''} join-item"
            onclick={selectDestinationFolder}>選択</button
          >
        </div>
      </div>

      <div class="form-control {task ? 'mb-3' : 'mb-4'}">
        <div class="label {task ? 'py-1' : ''}">
          <span class="label-text font-medium {task ? 'text-sm' : ''}">
            バックアップ設定:
          </span>
        </div>
        <div class="bg-base-200 {task ? 'p-3' : 'p-4'} rounded-lg mb-2">
          <div class="{task ? 'text-xs' : 'text-sm'} text-base-content/70 {task ? 'mb-1' : 'mb-2'}">
            現在の設定:
          </div>
          <div class="text-xs text-base-content/60">
            {buildOptionsPreview(editingTask.settings)}
          </div>
        </div>
        <div class="flex flex-wrap {task ? 'gap-1' : 'gap-2'}">
          <button
            type="button"
            class="btn {task ? 'btn-xs' : 'btn-sm'} btn-outline"
            onclick={() => applyPreset("mirror")}>ミラー</button
          >
          <button
            type="button"
            class="btn {task ? 'btn-xs' : 'btn-sm'} btn-outline"
            onclick={() => applyPreset("copy_new")}>新しいファイルのみ</button
          >
          <button
            type="button"
            class="btn {task ? 'btn-xs' : 'btn-sm'} btn-outline"
            onclick={() => applyPreset("backup_full")}>フルバックアップ</button
          >
          <button
            type="button"
            class="btn {task ? 'btn-xs' : 'btn-sm'} btn-outline"
            onclick={() => applyPreset("sync_folders")}>フォルダ同期</button
          >
        </div>
      </div>

      <div class="{task ? 'flex justify-end gap-2' : 'card-actions justify-end'}">
        <button class="btn btn-outline {task ? 'btn-sm' : ''}" onclick={cancelEdit}
          >キャンセル</button
        >
        <button class="btn btn-primary {task ? 'btn-sm' : ''}" onclick={saveTask}>
          {task ? "保存" : "追加"}
        </button>
      </div>
    </div>
  </div>
{:else if task}
  <!-- 表示モード（既存タスク） -->
  <div class="flex justify-between items-start mb-4">
    <div class="flex-1">
      <div class="text-sm font-semibold mb-2">
        {#if task.backupTask.name}
          <div class="text-accent mb-1">{task.backupTask.name}</div>
        {/if}
        <span class="text-primary">{task.backupTask.source}</span> → <span class="text-secondary">{task.backupTask.destination}</span>
      </div>
      <div class="flex items-center gap-2">
        {#if task.isRunning}
          <div class="badge badge-success">実行中</div>
        {:else if task.status === 'completed'}
          <div class="badge badge-info">完了</div>
        {:else if task.status === 'failed'}
          <div class="badge badge-error">失敗</div>
        {:else}
          <div class="badge badge-neutral">停止中</div>
        {/if}
        {#if !task.backupTask.isActive}
          <div class="badge badge-warning">無効</div>
        {/if}
      </div>
    </div>
    <div class="flex gap-2">
      {#if task.isRunning}
        <button class="btn btn-error btn-sm" onclick={() => onTaskStop?.(task)}>停止</button>
      {:else}
        <button class="btn btn-success btn-sm" onclick={() => onTaskStart?.(task)}>開始</button>
      {/if}
      <button class="btn btn-outline btn-sm" onclick={startEdit}>編集</button>
      <button class="btn btn-neutral btn-sm" onclick={() => onTaskRemove?.(task.backupTask.id)}>削除</button>
    </div>
  </div>
  
  <!-- 出力ログ -->
  {#if task.outputs.length > 0}
    <div class="mt-4">
      <div class="flex justify-between items-center mb-2">
        <h3 class="text-base font-semibold">ログ出力 ({task.outputs.length}行)</h3>
        <button class="btn btn-neutral btn-xs" onclick={() => onTaskClearLog?.(task.backupTask.id)}>ログをクリア</button>
      </div>
      <div class="mockup-code bg-base-300 text-sm max-h-72 overflow-y-auto" id="output-{task.backupTask.id}">
        {#each task.outputs.slice(-50) as output}
          <pre class="text-xs leading-relaxed {output.is_error ? 'text-error' : 'text-base-content'} flex gap-2"><code><span class="text-base-content/60 min-w-20">{new Date(output.timestamp).toLocaleTimeString()}</span><span class="flex-1 break-all">{output.line}</span></code></pre>
        {/each}
      </div>
    </div>
  {/if}
{/if}

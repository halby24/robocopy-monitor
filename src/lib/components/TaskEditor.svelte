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

  // プリセット定義の型
  interface PresetDefinition {
    label: string;
    description: string;
    settings: RobocopySettings;
    variant?: 'default' | 'info' | 'warning' | 'error';
  }

  const optionPresets: Record<string, PresetDefinition> = {
    mirror: {
      label: "ミラー",
      description: "完全同期（削除も含む）",
      settings: {
        mirror: true,
        retryCount: 3,
        retryWait: 10,
      },
    },
    copy_new: {
      label: "新しいファイルのみ",
      description: "新規・更新ファイルのみコピー",
      settings: {
        copySubdirs: true,
        retryCount: 3,
        retryWait: 10,
      },
    },
    backup_full: {
      label: "フルバックアップ",
      description: "詳細ログ付き完全バックアップ",
      settings: {
        mirror: true,
        retryCount: 3,
        retryWait: 10,
        verbose: true,
      },
    },
    sync_folders: {
      label: "フォルダ同期",
      description: "システムフォルダ除外同期",
      settings: {
        mirror: true,
        retryCount: 1,
        retryWait: 1,
        excludeDirs: "$RECYCLE.BIN 'System Volume Information'",
      },
    },
    test_mode: {
      label: "テストモード",
      description: "実際にコピーせず動作確認のみ",
      variant: 'info',
      settings: {
        copySubdirs: true,
        listOnly: true,
        verbose: true,
        retryCount: 1,
        retryWait: 1,
      },
    },
  };

  // プリセットキーの配列（表示順序制御用）
  const presetOrder: (keyof typeof optionPresets)[] = [
    'mirror',
    'copy_new', 
    'backup_full',
    'sync_folders',
    'test_mode'
  ];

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
      editingTask.source = task.backupTask.source || "";
      editingTask.destination = task.backupTask.destination || "";
      editingTask.name = task.backupTask.name || "";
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
        source: task.backupTask.source || "",
        destination: task.backupTask.destination || "",
        name: task.backupTask.name || "",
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
    const preset = optionPresets[presetKey];
    if (preset) {
      editingTask.settings = { ...preset.settings };
    }
  }

  // プリセットボタンのバリアント取得
  function getButtonVariant(presetKey: string): string {
    const preset = optionPresets[presetKey];
    const variant = preset?.variant || 'default';
    
    switch (variant) {
      case 'info': return 'btn-info';
      case 'warning': return 'btn-warning';
      case 'error': return 'btn-error';
      default: return '';
    }
  }

  // オプション設定UI用のデータ構造
  const optionCategories = [
    {
      title: "コピーオプション",
      checkboxes: [
        { key: "copySubdirs", label: "サブディレクトリをコピー (/S)" },
        { key: "copyEmptySubdirs", label: "空のサブディレクトリもコピー (/E)" },
        { key: "mirror", label: "ミラーモード (/MIR)" },
        { key: "move", label: "移動モード (/MOVE)" },
        { key: "purge", label: "余分なファイルを削除 (/PURGE)" },
      ],
      numbers: [
        { key: "levels", label: "階層レベル制限 (/LEV):", min: 0, max: 999, placeholder: "指定なし" },
      ],
    },
    {
      title: "ファイル属性",
      checkboxes: [
        { key: "copyAll", label: "全属性をコピー (/COPYALL)" },
        { key: "sec", label: "セキュリティ属性 (/SEC)" },
        { key: "copyData", label: "データをコピー (/COPY:D)" },
        { key: "copyAttributes", label: "属性をコピー (/COPY:A)" },
        { key: "copyTimestamps", label: "タイムスタンプをコピー (/COPY:T)" },
        { key: "copySecurity", label: "セキュリティをコピー (/COPY:S)" },
      ],
    },
    {
      title: "リトライ設定", 
      numbers: [
        { key: "retryCount", label: "リトライ回数 (/R):", min: 0, max: 100, placeholder: "1" },
        { key: "retryWait", label: "リトライ待機時間 (/W) [秒]:", min: 1, max: 3600, placeholder: "30" },
      ],
      checkboxes: [
        { key: "saveRetrySettings", label: "リトライ設定を保存 (/REG)" },
      ],
    },
    {
      title: "ログ設定",
      checkboxes: [
        { key: "verbose", label: "詳細ログ (/V)" },
        { key: "noProgress", label: "進行状況を非表示 (/NP)" },
        { key: "listOnly", label: "リストのみ表示 (/L)" },
        { key: "includeTimestamps", label: "タイムスタンプを含める (/TS)" },
        { key: "noJobHeader", label: "ジョブヘッダーを非表示 (/NJH)" },
        { key: "noJobSummary", label: "ジョブサマリーを非表示 (/NJS)" },
      ],
    },
    {
      title: "ファイル選択",
      texts: [
        { key: "includeFiles", label: "包含ファイルパターン:", placeholder: "*.* (すべて)" },
        { key: "excludeFiles", label: "除外ファイルパターン (/XF):", placeholder: "*.tmp *.log" },
        { key: "excludeDirs", label: "除外ディレクトリ (/XD):", placeholder: "temp cache" },
      ],
      checkboxes: [
        { key: "excludeJunctions", label: "ジャンクションを除外 (/XJ)" },
      ],
    },
    {
      title: "パフォーマンス設定",
      checkboxes: [
        { key: "multiThread", label: "マルチスレッド (/MT)" },
        { key: "restartableBackup", label: "再開可能バックアップ (/ZB)" },
        { key: "unbufferedIO", label: "非バッファIO (/J)" },
        { key: "compress", label: "ネットワーク圧縮 (/COMPRESS)" },
      ],
      conditionalNumbers: [
        { key: "threadCount", label: "スレッド数 (1-128):", min: 1, max: 128, placeholder: "8", condition: "multiThread" },
      ],
    },
    {
      title: "ファイルサイズ制限",
      texts: [
        { key: "maxFileSize", label: "最大ファイルサイズ (/MAX):", placeholder: "例: 100M, 1G" },
        { key: "minFileSize", label: "最小ファイルサイズ (/MIN):", placeholder: "例: 1K, 10M" },
      ],
      numbers: [
        { key: "maxAge", label: "最大ファイル経過日数 (/MAXAGE):", min: 0, placeholder: "日数" },
        { key: "minAge", label: "最小ファイル経過日数 (/MINAGE):", min: 0, placeholder: "日数" },
      ],
    },
  ];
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
        <div class="join w-full">
          <input
            id="source-{task?.backupTask.id || 'new'}"
            type="text"
            bind:value={editingTask.source}
            placeholder="C:\\source\\folder"
            class="input input-bordered {task ? 'input-sm' : ''} join-item w-full"
          />
          <button
            type="button"
            class="btn btn-neutral {task ? 'btn-sm' : ''} join-item flex-shrink-0"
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
        <div class="join w-full">
          <input
            id="destination-{task?.backupTask.id || 'new'}"
            type="text"
            bind:value={editingTask.destination}
            placeholder="D:\\backup\\folder"
            class="input input-bordered {task ? 'input-sm' : ''} join-item w-full"
          />
          <button
            type="button"
            class="btn btn-neutral {task ? 'btn-sm' : ''} join-item flex-shrink-0"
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
        
        <!-- プリセットボタン -->
        <div class="flex flex-wrap {task ? 'gap-1' : 'gap-2'} mb-3">
          {#each presetOrder as presetKey}
            {#if optionPresets[presetKey]}
              {@const preset = optionPresets[presetKey]}
              <div class="tooltip tooltip-bottom" data-tip={preset.description}>
                <button
                  type="button"
                  class="btn {task ? 'btn-xs' : 'btn-sm'} btn-outline {getButtonVariant(presetKey)}"
                  onclick={() => applyPreset(presetKey)}
                >
                  {preset.label}
                </button>
              </div>
            {/if}
          {/each}
        </div>
        
        <!-- 詳細オプション設定 -->
        <div class="collapse collapse-plus bg-base-100 {task ? 'text-sm' : ''}">
          <input type="checkbox" /> 
          <div class="collapse-title {task ? 'text-sm' : 'text-base'} font-medium">
            詳細オプション設定
          </div>
          <div class="collapse-content">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {#each optionCategories as category}
                <div class="card bg-base-200 shadow-sm">
                  <div class="card-body p-3">
                    <h4 class="card-title {task ? 'text-sm' : 'text-base'}">{category.title}</h4>
                    
                    <!-- チェックボックス項目 -->
                    {#if category.checkboxes}
                      {#each category.checkboxes as checkbox}
                        <div class="form-control">
                          <label class="label cursor-pointer justify-start gap-2">
                            <input 
                              type="checkbox" 
                              class="checkbox {task ? 'checkbox-xs' : 'checkbox-sm'}" 
                              bind:checked={editingTask.settings[checkbox.key as keyof RobocopySettings] as boolean} 
                            />
                            <span class="label-text {task ? 'text-xs' : 'text-sm'}">{checkbox.label}</span> 
                          </label>
                        </div>
                      {/each}
                    {/if}
                    
                    <!-- 数値入力項目 -->
                    {#if category.numbers}
                      {#each category.numbers as number}
                        <div class="form-control">
                          <label class="label {task ? 'py-1' : ''}" for="{number.key}-{task?.backupTask.id || 'new'}">      
                            <span class="label-text {task ? 'text-xs' : 'text-sm'}">{number.label}</span>
                          </label>
                          <input 
                            id="{number.key}-{task?.backupTask.id || 'new'}"
                            type="number" 
                            min={number.min || 0}
                            max={('max' in number) ? number.max : undefined}
                            placeholder={number.placeholder || ""}
                            class="input input-bordered {task ? 'input-xs' : 'input-sm'}" 
                            bind:value={editingTask.settings[number.key as keyof RobocopySettings] as number} 
                          />
                        </div>
                      {/each}
                    {/if}
                    
                    <!-- テキスト入力項目 -->
                    {#if category.texts}
                      {#each category.texts as text}
                        <div class="form-control">
                          <label class="label {task ? 'py-1' : ''}" for="{text.key}-{task?.backupTask.id || 'new'}">      
                            <span class="label-text {task ? 'text-xs' : 'text-sm'}">{text.label}</span>
                          </label>
                          <input 
                            id="{text.key}-{task?.backupTask.id || 'new'}"
                            type="text" 
                            placeholder={text.placeholder || ""}
                            class="input input-bordered {task ? 'input-xs' : 'input-sm'}" 
                            bind:value={editingTask.settings[text.key as keyof RobocopySettings] as string} 
                          />
                        </div>
                      {/each}
                    {/if}
                    
                    <!-- 条件付き数値入力項目 -->
                    {#if category.conditionalNumbers}
                      {#each category.conditionalNumbers as condNumber}
                        {#if editingTask.settings[condNumber.condition as keyof RobocopySettings]}
                          <div class="form-control ml-4">
                            <label class="label {task ? 'py-1' : ''}" for="{condNumber.key}-{task?.backupTask.id || 'new'}">      
                              <span class="label-text {task ? 'text-xs' : 'text-sm'}">{condNumber.label}</span>
                            </label>
                            <input 
                              id="{condNumber.key}-{task?.backupTask.id || 'new'}"
                              type="number" 
                              min={condNumber.min || 0}
                              max={condNumber.max || undefined}
                              placeholder={condNumber.placeholder || ""}
                              class="input input-bordered {task ? 'input-xs' : 'input-sm'}" 
                              bind:value={editingTask.settings[condNumber.key as keyof RobocopySettings] as number} 
                            />
                          </div>
                        {/if}
                      {/each}
                    {/if}
                    
                  </div>
                </div>
              {/each}
            </div>
          </div>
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

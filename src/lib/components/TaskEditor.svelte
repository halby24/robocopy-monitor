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
    onTaskDuplicate?: (task: RuntimeTask) => void;
    oncancel?: () => void;
    onsave?: () => void;
  }

  const { task, onTaskStart, onTaskStop, onTaskRemove, onTaskClearLog, onTaskDuplicate, oncancel, onsave }: Props = $props();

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
        { key: "createTreeOnly", label: "フォルダ構造のみ作成 (/CREATE)" },
      ],
      numbers: [
        { key: "levels", label: "階層レベル制限 (/LEV):", min: 0, max: 999, placeholder: "指定なし" },
      ],
    },
    {
      title: "高度なコピーオプション",
      checkboxes: [
        { key: "restartableBackup", label: "再開可能バックアップ (/ZB)" },
        { key: "restartable", label: "再開可能モード (/Z)" },
        { key: "backup", label: "バックアップモード (/B)" },
        { key: "unbufferedIO", label: "非バッファIO (/J)" },
        { key: "efsRaw", label: "EFS暗号化データをコピー (/EFSRAW)" },
        { key: "fatFileNames", label: "FAT ファイル名形式 (/FAT)" },
        { key: "disableLongPath", label: "長いパスを無効化 (/256)" },
        { key: "sparse", label: "スパースファイル処理 (/SPARSE)" },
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
        { key: "copyOwnership", label: "所有権をコピー (/COPY:O)" },
        { key: "copyAuditing", label: "監査情報をコピー (/COPY:U)" },
        { key: "copyExtendedAttributes", label: "拡張属性をコピー (/COPY:X)" },
        { key: "noCopy", label: "ファイル情報をコピーしない (/NOCOPY)" },
        { key: "fixSecurity", label: "セキュリティを修正 (/SECFIX)" },
        { key: "fixTimes", label: "タイムスタンプを修正 (/TIMFIX)" },
      ],
      texts: [
        { key: "addAttributes", label: "属性を追加 (/A+):", placeholder: "RASHCNET" },
        { key: "removeAttributes", label: "属性を削除 (/A-):", placeholder: "RASHCNETO" },
      ],
    },
    {
      title: "ディレクトリコピーオプション",
      checkboxes: [
        { key: "dcopyData", label: "ディレクトリデータをコピー (/DCOPY:D)" },
        { key: "dcopyAttributes", label: "ディレクトリ属性をコピー (/DCOPY:A)" },
        { key: "dcopyTimestamps", label: "ディレクトリタイムスタンプをコピー (/DCOPY:T)" },
        { key: "dcopyExtendedAttributes", label: "ディレクトリ拡張属性をコピー (/DCOPY:E)" },
        { key: "dcopySkipAltDataStreams", label: "代替データストリームをスキップ (/DCOPY:X)" },
        { key: "noDcopy", label: "ディレクトリ情報をコピーしない (/NODCOPY)" },
      ],
    },
    {
      title: "シンボリックリンクとジャンクション",
      checkboxes: [
        { key: "copySymLinks", label: "シンボリックリンクをコピー (/SL)" },
        { key: "copyJunctions", label: "ジャンクションをコピー (/SJ)" },
        { key: "excludeJunctions", label: "ジャンクションを除外 (/XJ)" },
        { key: "excludeJunctionDirs", label: "ジャンクションディレクトリを除外 (/XJD)" },
        { key: "excludeJunctionFiles", label: "ジャンクションファイルを除外 (/XJF)" },
      ],
    },
    {
      title: "ファイル選択",
      texts: [
        { key: "includeFiles", label: "包含ファイルパターン:", placeholder: "*.* (すべて)" },
        { key: "excludeFiles", label: "除外ファイルパターン (/XF):", placeholder: "*.tmp *.log" },
        { key: "excludeDirs", label: "除外ディレクトリ (/XD):", placeholder: "temp cache" },
        { key: "includeAttributes", label: "包含ファイル属性 (/IA):", placeholder: "RASHCNETO" },
        { key: "excludeAttributes", label: "除外ファイル属性 (/XA):", placeholder: "RASHCNETO" },
      ],
      checkboxes: [
        { key: "includeModified", label: "変更されたファイルのみ (/IM)" },
      ],
    },
    {
      title: "日付・サイズ選択",
      texts: [
        { key: "maxFileSize", label: "最大ファイルサイズ (/MAX):", placeholder: "例: 100M, 1G" },
        { key: "minFileSize", label: "最小ファイルサイズ (/MIN):", placeholder: "例: 1K, 10M" },
      ],
      numbers: [
        { key: "maxAge", label: "最大ファイル経過日数 (/MAXAGE):", min: 0, placeholder: "日数" },
        { key: "minAge", label: "最小ファイル経過日数 (/MINAGE):", min: 0, placeholder: "日数" },
        { key: "maxLastAccess", label: "最大最終アクセス経過日数 (/MAXLAD):", min: 0, placeholder: "日数" },
        { key: "minLastAccess", label: "最小最終アクセス経過日数 (/MINLAD):", min: 0, placeholder: "日数" },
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
        { key: "waitForShareNames", label: "共有名を待機 (/TBD)" },
      ],
    },
    {
      title: "ログ設定",
      checkboxes: [
        { key: "verbose", label: "詳細ログ (/V)" },
        { key: "noProgress", label: "進行状況を非表示 (/NP)" },
        { key: "listOnly", label: "リストのみ表示 (/L)" },
        { key: "extraFileInfo", label: "追加ファイル情報 (/X)" },
        { key: "includeTimestamps", label: "タイムスタンプを含める (/TS)" },
        { key: "includeFullPath", label: "フルパスを含める (/FP)" },
        { key: "sizeInBytes", label: "サイズをバイト単位で表示 (/BYTES)" },
        { key: "noSize", label: "サイズを表示しない (/NS)" },
        { key: "noClass", label: "ファイルクラスを表示しない (/NC)" },
        { key: "noFileList", label: "ファイルリストを表示しない (/NFL)" },
        { key: "noDirList", label: "ディレクトリリストを表示しない (/NDL)" },
        { key: "showEta", label: "推定残り時間を表示 (/ETA)" },
        { key: "tee", label: "コンソールとログファイルの両方に出力 (/TEE)" },
        { key: "noJobHeader", label: "ジョブヘッダーを非表示 (/NJH)" },
        { key: "noJobSummary", label: "ジョブサマリーを非表示 (/NJS)" },
        { key: "unicode", label: "Unicode出力 (/UNICODE)" },
      ],
      texts: [
        { key: "logToFile", label: "ログファイル (/LOG):", placeholder: "C:\\log\\robocopy.log" },
        { key: "logAppend", label: "ログファイル（追記）(/LOG+):", placeholder: "C:\\log\\robocopy.log" },
        { key: "unilogToFile", label: "Unicodeログファイル (/UNILOG):", placeholder: "C:\\log\\robocopy.log" },
        { key: "unilogAppend", label: "Unicodeログファイル（追記）(/UNILOG+):", placeholder: "C:\\log\\robocopy.log" },
      ],
    },
    {
      title: "パフォーマンス設定",
      checkboxes: [
        { key: "multiThread", label: "マルチスレッド (/MT)" },
        { key: "compress", label: "ネットワーク圧縮 (/COMPRESS)" },
        { key: "noOffload", label: "オフロード機能を無効化 (/NOOFFLOAD)" },
      ],
      texts: [
        { key: "ioMaxSize", label: "最大I/Oサイズ (/IoMaxSize):", placeholder: "例: 1M, 64K" },
        { key: "ioRate", label: "I/O速度制限 (/IoRate):", placeholder: "例: 10M, 1G" },
        { key: "threshold", label: "ファイルサイズ閾値 (/Threshold):", placeholder: "例: 32M" },
      ],
      numbers: [
        { key: "interPacketGap", label: "パケット間隔 (/IPG) [ミリ秒]:", min: 0, max: 1000, placeholder: "0" },
      ],
      conditionalNumbers: [
        { key: "threadCount", label: "スレッド数 (1-128):", min: 1, max: 128, placeholder: "8", condition: "multiThread" },
      ],
    },
    {
      title: "監視オプション",
      checkboxes: [
        { key: "monitor", label: "監視モード (/MON)" },
        { key: "checkPerFile", label: "ファイル毎にチェック (/PF)" },
      ],
      numbers: [
        { key: "monitorInterval", label: "監視間隔 [分]:", min: 1, placeholder: "1" },
        { key: "monitorRun", label: "実行回数 (/MOT):", min: 1, placeholder: "1" },
      ],
      texts: [
        { key: "runHours", label: "実行時間帯 (/RH):", placeholder: "0900-1700" },
      ],
    },
    {
      title: "低空き容量モード",
      checkboxes: [
        { key: "lowFreeSpaceMode", label: "低空き容量モード (/LFSM)" },
      ],
      texts: [
        { key: "lowFreeSpaceThreshold", label: "空き容量閾値 (/LFSM):", placeholder: "例: 1G, 100M" },
      ],
    },
    {
      title: "ジョブオプション",
      checkboxes: [
        { key: "quit", label: "ジョブ処理後に終了 (/QUIT)" },
        { key: "noSourceDir", label: "ソースディレクトリを指定しない (/NOSD)" },
        { key: "noDestDir", label: "宛先ディレクトリを指定しない (/NODD)" },
      ],
      texts: [
        { key: "jobName", label: "ジョブ名 (/JOB):", placeholder: "MyBackupJob" },
        { key: "saveJob", label: "ジョブ保存 (/SAVE):", placeholder: "MyBackupJob" },
        { key: "includeFollowing", label: "後続ファイルを含める (/IF):", placeholder: "file1.txt file2.txt" },
      ],
    },
    {
      title: "日時オプション",
      checkboxes: [
        { key: "fatFileTimes", label: "FATファイル時刻処理 (/FFT)" },
        { key: "compensateDst", label: "夏時間補正 (/DST)" },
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

      <!-- オプションプレビュー表示 -->
      <div class="bg-base-200 p-3 rounded-lg mt-3">
        <div class="text-xs text-base-content/70 mb-1">
          現在の設定:
        </div>
        <div class="text-xs text-base-content/60">
          {task.backupTask.options.join(" ") || "（オプションなし）"}
        </div>
      </div>
    </div>
    <div class="flex gap-2">
      {#if task.isRunning}
        <button class="btn btn-error btn-sm" onclick={() => onTaskStop?.(task)}>停止</button>
      {:else}
        <button class="btn btn-success btn-sm" onclick={() => onTaskStart?.(task)}>開始</button>
      {/if}
      <button class="btn btn-outline btn-sm" onclick={startEdit}>編集</button>
      <button class="btn btn-info btn-sm" onclick={() => onTaskDuplicate?.(task)}>複製</button>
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

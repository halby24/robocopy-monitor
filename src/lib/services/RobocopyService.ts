import { Subject, Observable } from 'rxjs';
import { shareReplay } from 'rxjs/operators';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Result, ok, err, fromPromise } from 'neverthrow';
import type { RobocopyServiceError } from '../types/RobocopyService.errors';

// Robocopy出力情報（Rustの RobocopyOutput と一致）
export interface RobocopyOutput {
  task_id: string;
  line: string;
  timestamp: string;
  is_error: boolean;
}

export interface RobocopyStopResult {
  status: 'success' | 'not_found';
}

// 現在のプロジェクトのRobocopyStartInfoに合わせた型
export interface RobocopyStartInfo {
  task_id: string;
  source: string;
  destination: string;
  options: string[];
}

// Robocopy設定の型（全オプションを網羅）
export interface RobocopySettings {
  // Copy Options
  copySubdirs?: boolean;
  copyEmptySubdirs?: boolean;
  levels?: number; // /LEV:n
  mirror?: boolean;
  move?: boolean;
  purge?: boolean;

  // Advanced Copy Options
  restartableBackup?: boolean; // /ZB
  unbufferedIO?: boolean; // /J
  efsRaw?: boolean; // /EFSRAW
  createTreeOnly?: boolean; // /CREATE
  fatFileNames?: boolean; // /FAT
  disableLongPath?: boolean; // /256

  // File Attributes
  copyAll?: boolean;
  copyData?: boolean;
  copyAttributes?: boolean;
  copyTimestamps?: boolean;
  copySecurity?: boolean;
  copyOwnership?: boolean;
  copyAuditing?: boolean;
  copyExtendedAttributes?: boolean; // /DCOPY:E
  sec?: boolean; // /SEC (equivalent to /COPY:DATS)
  noCopy?: boolean; // /NOCOPY
  fixSecurity?: boolean; // /SECFIX
  fixTimes?: boolean; // /TIMFIX

  // Directory Copy Options
  dcopyData?: boolean; // /DCOPY:D
  dcopyAttributes?: boolean; // /DCOPY:A
  dcopyTimestamps?: boolean; // /DCOPY:T
  dcopyExtendedAttributes?: boolean; // /DCOPY:E
  dcopySkipAltDataStreams?: boolean; // /DCOPY:X
  noDcopy?: boolean; // /NODCOPY

  // File Attributes Modification
  addAttributes?: string; // /A+:[RASHCNET]
  removeAttributes?: string; // /A-:[RASHCNETO]

  // File Selection
  includeFiles?: string;
  excludeFiles?: string;
  excludeDirs?: string;
  includeAttributes?: string; // /IA:[RASHCNETO]
  excludeAttributes?: string; // /XA:[RASHCNETO]
  excludeJunctions?: boolean; // /XJ
  excludeJunctionDirs?: boolean; // /XJD
  excludeJunctionFiles?: boolean; // /XJF
  includeModified?: boolean; // /IM

  // Date/Size Selection Options
  maxAge?: number; // /MAXAGE:n
  minAge?: number; // /MINAGE:n
  maxLastAccess?: number; // /MAXLAD:n
  minLastAccess?: number; // /MINLAD:n
  maxFileSize?: string; // /MAX:n[KMG]
  minFileSize?: string; // /MIN:n[KMG]

  // Symbolic Links and Junctions
  copyJunctions?: boolean; // /SJ
  copySymLinks?: boolean; // /SL

  // Retry Options
  retryCount?: number;
  retryWait?: number;
  saveRetrySettings?: boolean; // /REG
  waitForShareNames?: boolean; // /TBD

  // Logging Options
  verbose?: boolean;
  noProgress?: boolean;
  listOnly?: boolean;
  extraFileInfo?: boolean; // /X
  includeTimestamps?: boolean; // /TS
  includeFullPath?: boolean; // /FP
  sizeInBytes?: boolean; // /BYTES
  noSize?: boolean; // /NS
  noClass?: boolean; // /NC
  noFileList?: boolean; // /NFL
  noDirList?: boolean; // /NDL
  showEta?: boolean; // /ETA
  logToFile?: string; // /LOG:file
  logAppend?: string; // /LOG+:file
  unilogToFile?: string; // /UNILOG:file
  unilogAppend?: string; // /UNILOG+:file
  tee?: boolean; // /TEE
  noJobHeader?: boolean; // /NJH
  noJobSummary?: boolean; // /NJS
  unicode?: boolean; // /UNICODE

  // Performance Options
  multiThread?: boolean;
  threadCount?: number;
  ioMaxSize?: string; // /IoMaxSize:n[KMG]
  ioRate?: string; // /IoRate:n[KMG]
  threshold?: string; // /Threshold:n[KMG]
  noOffload?: boolean; // /NOOFFLOAD
  compress?: boolean; // /COMPRESS
  sparse?: boolean; // /SPARSE

  // Network Options
  restartable?: boolean;
  backup?: boolean;
  interPacketGap?: number; // /IPG:n

  // Monitoring Options
  monitor?: boolean;
  monitorInterval?: number;
  monitorRun?: number;
  runHours?: string; // /RH:hhmm-hhmm
  checkPerFile?: boolean; // /PF

  // Low Free Space Mode
  lowFreeSpaceMode?: boolean; // /LFSM
  lowFreeSpaceThreshold?: string; // /LFSM:n[KMG]

  // Job Options
  jobName?: string; // /JOB:jobname
  saveJob?: string; // /SAVE:jobname
  quit?: boolean; // /QUIT
  noSourceDir?: boolean; // /NOSD
  noDestDir?: boolean; // /NODD
  includeFollowing?: string; // /IF

  // Date/Time Options
  fatFileTimes?: boolean; // /FFT
  compensateDst?: boolean; // /DST
}

// Robocopyオプション定義: 設定キーとコマンドラインオプションの対応関係
interface SimpleOption {
  type: 'simple';
  flag: string;
}

interface NumberOption {
  type: 'number';
  prefix: string;
}

interface StringOption {
  type: 'string';
  prefix: string;
}

interface FlagsOption {
  type: 'flags';
  prefix: string;
}

type OptionDefinition = SimpleOption | NumberOption | StringOption | FlagsOption;

// RobocopySettingsのキーとオプション定義のマッピング
const ROBOCOPY_OPTION_MAP: Record<keyof RobocopySettings, OptionDefinition> = {
  // Copy Options - Simple flags
  copySubdirs: { type: 'simple', flag: '/S' },
  copyEmptySubdirs: { type: 'simple', flag: '/E' },
  mirror: { type: 'simple', flag: '/MIR' },
  move: { type: 'simple', flag: '/MOVE' },
  purge: { type: 'simple', flag: '/PURGE' },

  // Advanced Copy Options - Simple flags
  restartableBackup: { type: 'simple', flag: '/ZB' },
  unbufferedIO: { type: 'simple', flag: '/J' },
  efsRaw: { type: 'simple', flag: '/EFSRAW' },
  createTreeOnly: { type: 'simple', flag: '/CREATE' },
  fatFileNames: { type: 'simple', flag: '/FAT' },
  disableLongPath: { type: 'simple', flag: '/256' },

  // File Attributes - Simple flags
  copyAll: { type: 'simple', flag: '/COPYALL' },
  sec: { type: 'simple', flag: '/SEC' },
  noCopy: { type: 'simple', flag: '/NOCOPY' },
  fixSecurity: { type: 'simple', flag: '/SECFIX' },
  fixTimes: { type: 'simple', flag: '/TIMFIX' },

  // Directory Copy Options - Simple flags
  noDcopy: { type: 'simple', flag: '/NODCOPY' },

  // Junction/SymLink Options - Simple flags
  excludeJunctions: { type: 'simple', flag: '/XJ' },
  excludeJunctionDirs: { type: 'simple', flag: '/XJD' },
  excludeJunctionFiles: { type: 'simple', flag: '/XJF' },
  includeModified: { type: 'simple', flag: '/IM' },
  copyJunctions: { type: 'simple', flag: '/SJ' },
  copySymLinks: { type: 'simple', flag: '/SL' },

  // Retry Options - Simple flags
  saveRetrySettings: { type: 'simple', flag: '/REG' },
  waitForShareNames: { type: 'simple', flag: '/TBD' },

  // Logging Options - Simple flags
  verbose: { type: 'simple', flag: '/V' },
  noProgress: { type: 'simple', flag: '/NP' },
  listOnly: { type: 'simple', flag: '/L' },
  extraFileInfo: { type: 'simple', flag: '/X' },
  includeTimestamps: { type: 'simple', flag: '/TS' },
  includeFullPath: { type: 'simple', flag: '/FP' },
  sizeInBytes: { type: 'simple', flag: '/BYTES' },
  noSize: { type: 'simple', flag: '/NS' },
  noClass: { type: 'simple', flag: '/NC' },
  noFileList: { type: 'simple', flag: '/NFL' },
  noDirList: { type: 'simple', flag: '/NDL' },
  showEta: { type: 'simple', flag: '/ETA' },
  tee: { type: 'simple', flag: '/TEE' },
  noJobHeader: { type: 'simple', flag: '/NJH' },
  noJobSummary: { type: 'simple', flag: '/NJS' },
  unicode: { type: 'simple', flag: '/UNICODE' },

  // Performance Options - Simple flags
  noOffload: { type: 'simple', flag: '/NOOFFLOAD' },
  compress: { type: 'simple', flag: '/COMPRESS' },
  sparse: { type: 'simple', flag: '/SPARSE' },

  // Network Options - Simple flags
  restartable: { type: 'simple', flag: '/Z' },
  backup: { type: 'simple', flag: '/B' },

  // Monitoring Options - Simple flags
  checkPerFile: { type: 'simple', flag: '/PF' },

  // Job Options - Simple flags
  quit: { type: 'simple', flag: '/QUIT' },
  noSourceDir: { type: 'simple', flag: '/NOSD' },
  noDestDir: { type: 'simple', flag: '/NODD' },

  // Date/Time Options - Simple flags
  fatFileTimes: { type: 'simple', flag: '/FFT' },
  compensateDst: { type: 'simple', flag: '/DST' },

  // Number options
  levels: { type: 'number', prefix: '/LEV:' },
  maxAge: { type: 'number', prefix: '/MAXAGE:' },
  minAge: { type: 'number', prefix: '/MINAGE:' },
  maxLastAccess: { type: 'number', prefix: '/MAXLAD:' },
  minLastAccess: { type: 'number', prefix: '/MINLAD:' },
  retryCount: { type: 'number', prefix: '/R:' },
  retryWait: { type: 'number', prefix: '/W:' },
  threadCount: { type: 'number', prefix: '/MT:' },
  interPacketGap: { type: 'number', prefix: '/IPG:' },
  monitorInterval: { type: 'number', prefix: '/MON:' },
  monitorRun: { type: 'number', prefix: '/MOT:' },

  // String options
  maxFileSize: { type: 'string', prefix: '/MAX:' },
  minFileSize: { type: 'string', prefix: '/MIN:' },
  addAttributes: { type: 'string', prefix: '/A+:' },
  removeAttributes: { type: 'string', prefix: '/A-:' },
  includeAttributes: { type: 'string', prefix: '/IA:' },
  excludeAttributes: { type: 'string', prefix: '/XA:' },
  logToFile: { type: 'string', prefix: '/LOG:' },
  logAppend: { type: 'string', prefix: '/LOG+:' },
  unilogToFile: { type: 'string', prefix: '/UNILOG:' },
  unilogAppend: { type: 'string', prefix: '/UNILOG+:' },
  ioMaxSize: { type: 'string', prefix: '/IoMaxSize:' },
  ioRate: { type: 'string', prefix: '/IoRate:' },
  threshold: { type: 'string', prefix: '/Threshold:' },
  runHours: { type: 'string', prefix: '/RH:' },
  lowFreeSpaceThreshold: { type: 'string', prefix: '/LFSM:' },
  jobName: { type: 'string', prefix: '/JOB:' },
  saveJob: { type: 'string', prefix: '/SAVE:' },

  // Special handling required - not in the map
  copyData: { type: 'flags', prefix: '/COPY:' },
  copyAttributes: { type: 'flags', prefix: '/COPY:' },
  copyTimestamps: { type: 'flags', prefix: '/COPY:' },
  copySecurity: { type: 'flags', prefix: '/COPY:' },
  copyOwnership: { type: 'flags', prefix: '/COPY:' },
  copyAuditing: { type: 'flags', prefix: '/COPY:' },
  copyExtendedAttributes: { type: 'flags', prefix: '/COPY:' },
  dcopyData: { type: 'flags', prefix: '/DCOPY:' },
  dcopyAttributes: { type: 'flags', prefix: '/DCOPY:' },
  dcopyTimestamps: { type: 'flags', prefix: '/DCOPY:' },
  dcopyExtendedAttributes: { type: 'flags', prefix: '/DCOPY:' },
  dcopySkipAltDataStreams: { type: 'flags', prefix: '/DCOPY:' },

  // Complex options requiring custom handling
  includeFiles: { type: 'string', prefix: '' }, // Special handling
  excludeFiles: { type: 'string', prefix: '/XF' }, // Special handling
  excludeDirs: { type: 'string', prefix: '/XD' }, // Special handling
  includeFollowing: { type: 'string', prefix: '/IF' }, // Special handling
  multiThread: { type: 'simple', flag: '/MT' }, // Special handling for optional thread count
  monitor: { type: 'simple', flag: '/MON:1' }, // Special handling for optional interval
  lowFreeSpaceMode: { type: 'simple', flag: '/LFSM' } // Special handling for optional threshold
};

/**
 * Robocopyプロセス管理サービス
 *
 * このクラスはRobocopyプロセスの開始、停止、監視機能を提供するシングルトンサービスです。
 * フロントエンドからバックエンドのRust側への通信を仲介し、リアルタイムでRobocopyの
 * 出力を購読できるObservableインターフェースを提供します。
 *
 * @example
 * ```typescript
 * const service = robocopyService;
 *
 * // Robocopyプロセスを開始
 * const processId = await service.startRobocopy('task1', 'C:\\src', 'D:\\backup', settings);
 *
 * // 出力を購読
 * service.outputs$.subscribe(output => {
 *   console.log(output.line);
 * });
 *
 * // プロセスを停止
 * await service.stopRobocopy(processId);
 * ```
 */
class RobocopyService {
  /** シングルトンインスタンス */
  private static instance: RobocopyService | null = null;

  /** Robocopy出力データを配信するSubject */
  private outputSubject = new Subject<RobocopyOutput>();

  /** 複数の購読者で共有されるObservable（負荷軽減のためshareReplayを使用） */
  private _sharedOutputs$: Observable<RobocopyOutput>;

  get sharedOutputs$(): Observable<RobocopyOutput> {
    return this._sharedOutputs$;
  }

  /**
   * プライベートコンストラクタ（シングルトンパターン）
   *
   * 共有Observableの初期化とTauriイベントリスナーの設定を行います。
   */
  private constructor() {
    // 共有Observableを初期化（shareReplayで最後の値を1つ保持し、複数の購読者で共有）
    this._sharedOutputs$ = this.outputSubject.asObservable().pipe(
      shareReplay({ bufferSize: 1, refCount: true })
    );

    // 出力リスナーを初期化
    const listenerResult = this.initializeOutputListener();
    if (listenerResult.isErr()) {
      throw listenerResult.error;
    }
  }

  /**
   * シングルトンインスタンスを取得
   *
   * @returns Result型でRobocopyServiceのシングルトンインスタンスまたはエラーを返す
   */
  static getInstance(): Result<RobocopyService, RobocopyServiceError> {
    if (!RobocopyService.instance) {
      try {
        RobocopyService.instance = new RobocopyService();
      } catch (error) {
        return err(error as RobocopyServiceError);
      }
    }
    return ok(RobocopyService.instance);
  }

  /**
   * Robocopyプロセスの出力を購読するためのObservable
   * @returns Robocopy出力のObservable
   */
  get outputs$() {
    return this.sharedOutputs$;
  }

  /**
   * Robocopyプロセスを開始
   *
   * 指定されたソースとデスティネーションでRobocopyプロセスを開始します。
   * 設定に基づいてRobocopyのコマンドラインオプションを構築し、
   * Tauriのstart_taskコマンドを呼び出します。
   *
   * @param taskId - タスクの一意識別子
   * @param source - コピー元ディレクトリパス
   * @param destination - コピー先ディレクトリパス
   * @param settings - Robocopyの設定オプション
   * @returns Result型でプロセス開始の成功/失敗を返す
   *
   * @example
   * ```typescript
   * await service.startRobocopy(
   *   'backup-task-1',
   *   'C:\\Documents',
   *   'D:\\Backup\\Documents',
   *   { mirror: true, verbose: true }
   * );
   * ```
   */
  async startRobocopy(
    taskId: string,
    source: string,
    destination: string,
    settings: RobocopySettings
  ): Promise<Result<void, RobocopyServiceError>> {
    console.log('🚀 RobocopyService.startRobocopy called:', { source, destination });
    console.log('⚙️  Settings:', settings);

    const options = this.buildRobocopyOptions(settings);
    console.log('📝 Built robocopy options:', options);

    console.log('📡 Invoking Tauri command: start_task');
    return fromPromise(
      invoke<void>('start_task', {
        startInfo: {
          task_id: taskId,
          source,
          destination,
          options
        } as RobocopyStartInfo
      }),
      (error) => {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error('❌ RobocopyService.startRobocopy error:', errorMessage);
        return {
          type: 'PROCESS_START_ERROR' as const,
          taskId,
          message: `Robocopyプロセスの開始に失敗しました: ${errorMessage}`,
          cause: errorMessage
        };
      }
    ).map(() => {
      console.log('✅ Robocopy process started');
      return undefined;
    });
  }

  /**
   * 指定されたRobocopyプロセスを停止
   *
   * タスクIDを指定して特定のRobocopyプロセスを停止します。
   *
   * @param taskId - 停止するタスクのID
   * @returns Result型でプロセス停止の成功/失敗を返す
   *
   * @example
   * ```typescript
   * await service.stopRobocopy('task-123');
   * ```
   */
  async stopRobocopy(taskId: string): Promise<Result<RobocopyStopResult, RobocopyServiceError>> {
    console.log('⏹️  RobocopyService.stopRobocopy called for task:', taskId);
    console.log('📡 Invoking Tauri command: stop_task');

    return fromPromise(
      invoke<RobocopyStopResult>('stop_task', { taskId }),
      (error) => {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error('❌ RobocopyService.stopRobocopy error:', errorMessage);
        return {
          type: 'PROCESS_STOP_ERROR' as const,
          taskId,
          message: `プロセス停止に失敗しました: ${errorMessage}`,
          cause: errorMessage
        };
      }
    );
  }

  /**
   * Tauriイベントリスナーを初期化
   *
   * 'robocopy-output'イベントを監視し、受信した出力データを
   * outputSubjectに流すリスナーを設定します。
   *
   * @private
   * @returns Result型でリスナー初期化の成功/失敗を返す
   */
  private initializeOutputListener(): Result<void, RobocopyServiceError> {
    const listenerResult = fromPromise(
      listen<RobocopyOutput>('robocopy-output', (event) => {
        const output: RobocopyOutput = event.payload;
        this.outputSubject.next(output);
      }),
      (error) => {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error('❌ Error setting up output listener:', error);
        return {
          type: 'EVENT_LISTENER_ERROR' as const,
          eventName: 'robocopy-output',
          message: `出力リスナーの初期化に失敗しました: ${errorMessage}`,
          cause: errorMessage
        };
      }
    );

    // 非同期リスナー設定のエラーハンドリング
    listenerResult.mapErr((error) => {
      this.outputSubject.error(error);
      return error;
    });

    return ok(undefined);
  }

  /**
   * RobocopySettingsからコマンドラインオプションを構築
   *
   * 設定オブジェクトに基づいてRobocopyのコマンドライン引数配列を生成します。
   * 各設定項目に対応するRobocopyオプションフラグを適用し、
   * 適切な形式でオプション文字列配列を作成します。
   *
   * @param settings - Robocopyの設定オプション
   * @returns Robocopyコマンドライン引数の配列
   *
   * @example
   * ```typescript
   * const options = service.buildRobocopyOptions({
   *   mirror: true,
   *   verbose: true,
   *   retryCount: 3
   * });
   * // 結果: ['/MIR', '/V', '/R:3']
   * ```
   */
  
  /**
   * シンプルなフラグオプション（引数なし）を処理します。
   * @param settings - Robocopy設定
   * @param options - 追加先の配列
   */
  private processSimpleOptions(settings: RobocopySettings, options: string[]): void {
    (Object.entries(ROBOCOPY_OPTION_MAP) as Array<[keyof RobocopySettings, OptionDefinition]>)
      .filter(([_, def]) => def.type === 'simple')
      .forEach(([key, def]) => {
        if (settings[key] && def.type === 'simple') {
          options.push(def.flag);
        }
      });
  }

  /**
   * 数値引数を持つオプションを処理します。
   * @param settings - Robocopy設定
   * @param options - 追加先の配列
   */
  private processNumberOptions(settings: RobocopySettings, options: string[]): void {
    (Object.entries(ROBOCOPY_OPTION_MAP) as Array<[keyof RobocopySettings, OptionDefinition]>)
      .filter(([_, def]) => def.type === 'number')
      .forEach(([key, def]) => {
        const value = settings[key];
        if (value !== undefined && typeof value === 'number' && def.type === 'number') {
          // retryWaitは特殊条件（1以上）、その他は0以上
          const isValid = key === 'retryWait' ? value >= 1 : value >= 0;
          if (isValid) {
            options.push(`${def.prefix}${value}`);
          }
        }
      });
  }

  /**
   * 文字列引数を持つオプションを処理します。
   * @param settings - Robocopy設定
   * @param options - 追加先の配列
   */
  private processStringOptions(settings: RobocopySettings, options: string[]): void {
    (Object.entries(ROBOCOPY_OPTION_MAP) as Array<[keyof RobocopySettings, OptionDefinition]>)
      .filter(([_, def]) => def.type === 'string')
      .forEach(([key, def]) => {
        const value = settings[key];
        if (value !== undefined && typeof value === 'string' && value.trim() !== '' && def.type === 'string') {
          options.push(`${def.prefix}${value.trim()}`);
        }
      });
  }

  /**
   * ファイルパスや名前のリストを処理し、適切にクォートします。
   * @param input - スペース区切りの入力文字列（undefinedも許容）
   * @returns 処理されたアイテムの配列
   */
  private processFilePathItems(input: string | undefined): string[] {
    if (!input || !input.trim()) return [];
    
    return input
      .split(/\s+/)
      .filter((item) => item.trim())
      .map((item) => {
        const trimmed = item.trim();
        // Quote items containing spaces or special characters
        return /[\\/:*?"<>|\s]/.test(trimmed) && !trimmed.startsWith('"') && !trimmed.endsWith('"')
          ? `"${trimmed}"`
          : trimmed;
      });
  }

  /**
   * ファイルパスや名前のリストを処理し、適切にクォートして単一のオプションとして結合します。
   * @param input - スペース区切りの入力文字列（undefinedも許容）
   * @param optionPrefix - オプションのプレフィックス（例: '/XF', '/XD'）
   * @returns 処理されたオプション文字列、または空文字列
   */
  private processFilePathOption(input: string | undefined, optionPrefix: string): string {
    const items = this.processFilePathItems(input);
    return items.length > 0 ? `${optionPrefix} ${items.join(' ')}` : '';
  }

  public buildRobocopyOptions(settings: RobocopySettings): string[] {
    const options: string[] = [];

    // 標準オプション処理（簡単なフラグ、数値、文字列）
    this.processSimpleOptions(settings, options);
    this.processNumberOptions(settings, options);
    this.processStringOptions(settings, options);

    // 複雑なオプション処理（カスタム処理が必要なもの）
    
    // File Attributes - コピー対象
    if (settings.copyAll) {
      options.push('/COPYALL');
    } else if (settings.sec) {
      options.push('/SEC');
    } else {
      const copyFlags = [];
      if (settings.copyData) copyFlags.push('D');
      if (settings.copyAttributes) copyFlags.push('A');
      if (settings.copyTimestamps) copyFlags.push('T');
      if (settings.copySecurity) copyFlags.push('S');
      if (settings.copyOwnership) copyFlags.push('O');
      if (settings.copyAuditing) copyFlags.push('U');
      if (settings.copyExtendedAttributes) copyFlags.push('X');
      if (copyFlags.length > 0) {
        options.push(`/COPY:${copyFlags.join('')}`);
      }
    }

    // Directory Copy Options
    if (!settings.noDcopy) {
      const dcopyFlags = [];
      if (settings.dcopyData !== false) dcopyFlags.push('D'); // デフォルトでtrue
      if (settings.dcopyAttributes !== false) dcopyFlags.push('A'); // デフォルトでtrue
      if (settings.dcopyTimestamps) dcopyFlags.push('T');
      if (settings.dcopyExtendedAttributes) dcopyFlags.push('E');
      if (settings.dcopySkipAltDataStreams) dcopyFlags.push('X');
      if (dcopyFlags.length > 0 && dcopyFlags.length !== 2) { // デフォルト(DA)以外の場合のみ指定
        options.push(`/DCOPY:${dcopyFlags.join('')}`);
      }
    }

    // File Selection - インクルード/エクスクルード
    if (settings.includeFiles && settings.includeFiles.trim() !== '' && settings.includeFiles !== '*.*') {
      const includePatterns = this.processFilePathItems(settings.includeFiles);
      includePatterns.forEach((pattern) => options.push(pattern));
    }

    // File/Directory exclusion using common processing
    const excludeFilesOption = this.processFilePathOption(settings.excludeFiles, '/XF');
    if (excludeFilesOption) options.push(excludeFilesOption);

    const excludeDirsOption = this.processFilePathOption(settings.excludeDirs, '/XD');
    if (excludeDirsOption) options.push(excludeDirsOption);

    const includeFollowingOption = this.processFilePathOption(settings.includeFollowing, '/IF');
    if (includeFollowingOption) options.push(includeFollowingOption);

    // Performance Options - マルチスレッド
    if (settings.multiThread) {
      if (settings.threadCount && settings.threadCount > 1 && settings.threadCount <= 128) {
        options.push(`/MT:${settings.threadCount}`);
      } else {
        options.push('/MT');
      }
    }

    // Monitoring Options - 監視モード
    if (settings.monitor) {
      if (settings.monitorInterval && settings.monitorInterval > 0) {
        options.push(`/MON:${settings.monitorInterval}`);
      } else {
        // デフォルトで1分間隔の監視を設定
        options.push('/MON:1');
      }
      if (settings.monitorRun && settings.monitorRun > 0) {
        options.push(`/MOT:${settings.monitorRun}`);
      }
    }

    // Low Free Space Mode - 低空き容量モード
    if (settings.lowFreeSpaceMode) {
      if (settings.lowFreeSpaceThreshold && settings.lowFreeSpaceThreshold.trim() !== '') {
        options.push(`/LFSM:${settings.lowFreeSpaceThreshold.trim()}`);
      } else {
        options.push('/LFSM');
      }
    }


    return options;
  }

  /**
   * Robocopyオプション配列をRobocopySettingsオブジェクトに変換
   *
   * コマンドライン引数の配列から設定オブジェクトを復元します。
   * buildRobocopyOptionsの逆操作を行います。
   *
   * @param options - Robocopyコマンドライン引数の配列
   * @returns 復元されたRobocopySettings
   *
   * @example
   * ```typescript
   * const settings = service.parseRobocopyOptions(['/MIR', '/V', '/R:3']);
   * // 結果: { mirror: true, verbose: true, retryCount: 3 }
   * ```
   */
  public parseRobocopyOptions(options: string[]): RobocopySettings {
    const settings: RobocopySettings = {};

    // シンプルなオプション処理用のリバースマップを作成
    const flagToKey = new Map<string, keyof RobocopySettings>();
    const prefixToKey = new Map<string, { key: keyof RobocopySettings; type: 'number' | 'string' }>();

    // マップを構築
    (Object.entries(ROBOCOPY_OPTION_MAP) as Array<[keyof RobocopySettings, OptionDefinition]>).forEach(([key, def]) => {
      if (def.type === 'simple') {
        flagToKey.set(def.flag, key);
      } else if (def.type === 'number' || def.type === 'string') {
        prefixToKey.set(def.prefix, { key, type: def.type });
      }
    });

    options.forEach((option) => {
      const trimmed = option.trim();
      const opt = trimmed.toUpperCase();

      // シンプルフラグの処理
      if (flagToKey.has(opt)) {
        const key = flagToKey.get(opt)!;
        (settings as any)[key] = true;
        return;
      }

      // プレフィックス付きオプションの処理
      for (const [prefix, config] of prefixToKey.entries()) {
        if (opt.startsWith(prefix.toUpperCase())) {
          const value = trimmed.substring(prefix.length);
          if (config.type === 'number') {
            const numValue = parseInt(value);
            if (!isNaN(numValue)) {
              (settings as any)[config.key] = numValue;
            }
          } else {
            (settings as any)[config.key] = value;
          }
          return;
        }
      }

      // 複雑なオプションの個別処理
      
      // File Attributes - /COPY: flags
      if (opt.startsWith('/COPY:')) {
        const flags = opt.substring(6);
        if (flags.includes('D')) settings.copyData = true;
        if (flags.includes('A')) settings.copyAttributes = true;
        if (flags.includes('T')) settings.copyTimestamps = true;
        if (flags.includes('S')) settings.copySecurity = true;
        if (flags.includes('O')) settings.copyOwnership = true;
        if (flags.includes('U')) settings.copyAuditing = true;
        if (flags.includes('X')) settings.copyExtendedAttributes = true;
      }

      // Directory Copy Options - /DCOPY: flags
      else if (opt.startsWith('/DCOPY:')) {
        const flags = opt.substring(7);
        if (flags.includes('D')) settings.dcopyData = true;
        if (flags.includes('A')) settings.dcopyAttributes = true;
        if (flags.includes('T')) settings.dcopyTimestamps = true;
        if (flags.includes('E')) settings.dcopyExtendedAttributes = true;
        if (flags.includes('X')) settings.dcopySkipAltDataStreams = true;
      }

      // File Selection - exclude/include with paths
      else if (opt.startsWith('/XF ')) {
        const files = trimmed.substring(4).trim();
        settings.excludeFiles = settings.excludeFiles ? `${settings.excludeFiles} ${files}` : files;
      }
      else if (opt.startsWith('/XD ')) {
        const dirs = trimmed.substring(4).trim();
        settings.excludeDirs = settings.excludeDirs ? `${settings.excludeDirs} ${dirs}` : dirs;
      }
      else if (opt.startsWith('/IF ')) {
        settings.includeFollowing = trimmed.substring(4);
      }

      // Performance Options - マルチスレッド
      else if (opt === '/MT') {
        settings.multiThread = true;
      }
      else if (opt.startsWith('/MT:')) {
        settings.multiThread = true;
        const threads = parseInt(opt.substring(4));
        if (!isNaN(threads)) settings.threadCount = threads;
      }

      // Monitoring Options
      else if (opt.startsWith('/MON:')) {
        settings.monitor = true;
        const interval = parseInt(opt.substring(5));
        if (!isNaN(interval)) settings.monitorInterval = interval;
      }
      else if (opt.startsWith('/MOT:')) {
        settings.monitor = true;
        const runs = parseInt(opt.substring(5));
        if (!isNaN(runs)) settings.monitorRun = runs;
      }

      // Low Free Space Mode
      else if (opt === '/LFSM') {
        settings.lowFreeSpaceMode = true;
      }
      else if (opt.startsWith('/LFSM:')) {
        settings.lowFreeSpaceMode = true;
        settings.lowFreeSpaceThreshold = trimmed.substring(6);
      }

      // Handle include files (patterns without / prefix)
      else if (!opt.startsWith('/') && opt !== '' && !opt.includes(' ')) {
        settings.includeFiles = settings.includeFiles ? `${settings.includeFiles} ${option}` : option;
      }
    });

    return settings;
  }
}

/**
 * RobocopyServiceのシングルトンインスタンスを取得する関数
 *
 * Result型を返すため、初期化エラーを安全にハンドリングできます。
 *
 * @example
 * ```typescript
 * import { getRobocopyService } from './lib/services/RobocopyService';
 *
 * // 使用例
 * const serviceResult = getRobocopyService();
 * if (serviceResult.isOk()) {
 *   const service = serviceResult.value;
 *   await service.startRobocopy(...);
 *   service.outputs$.subscribe(output => console.log(output));
 * } else {
 *   console.error('Service initialization failed:', serviceResult.error);
 * }
 * ```
 */
export const getRobocopyService = (): Result<RobocopyService, RobocopyServiceError> =>
  RobocopyService.getInstance();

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
        console.log('📥 Received robocopy output:', output);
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
  public buildRobocopyOptions(settings: RobocopySettings): string[] {
    const options: string[] = [];

    // Copy Options - サブディレクトリ関連
    if (settings.copySubdirs) options.push('/S');
    if (settings.copyEmptySubdirs) options.push('/E');
    if (settings.levels !== undefined && settings.levels > 0) options.push(`/LEV:${settings.levels}`);

    // Copy Options - ミラー、移動、削除
    if (settings.mirror) options.push('/MIR');
    if (settings.move) options.push('/MOVE');
    if (settings.purge) options.push('/PURGE');

    // Advanced Copy Options
    if (settings.restartableBackup) options.push('/ZB');
    if (settings.unbufferedIO) options.push('/J');
    if (settings.efsRaw) options.push('/EFSRAW');
    if (settings.createTreeOnly) options.push('/CREATE');
    if (settings.fatFileNames) options.push('/FAT');
    if (settings.disableLongPath) options.push('/256');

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

    if (settings.noCopy) options.push('/NOCOPY');
    if (settings.fixSecurity) options.push('/SECFIX');
    if (settings.fixTimes) options.push('/TIMFIX');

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
    } else {
      options.push('/NODCOPY');
    }

    // File Attributes Modification
    if (settings.addAttributes && settings.addAttributes.trim() !== '') {
      options.push(`/A+:${settings.addAttributes.trim()}`);
    }
    if (settings.removeAttributes && settings.removeAttributes.trim() !== '') {
      options.push(`/A-:${settings.removeAttributes.trim()}`);
    }

    // File Selection - インクルード/エクスクルード
    if (settings.includeFiles && settings.includeFiles.trim() !== '' && settings.includeFiles !== '*.*') {
      const includePatterns = settings.includeFiles.split(' ').filter((p) => p.trim());
      includePatterns.forEach((pattern) => options.push(pattern.trim()));
    }

    if (settings.excludeFiles && settings.excludeFiles.trim() !== '') {
      const excludePatterns = settings.excludeFiles.split(' ').filter((p) => p.trim());
      excludePatterns.forEach((pattern) => options.push(`/XF ${pattern.trim()}`));
    }

    if (settings.excludeDirs && settings.excludeDirs.trim() !== '') {
      const excludeDirs = settings.excludeDirs.split(' ').filter((d) => d.trim());
      excludeDirs.forEach((dir) => options.push(`/XD ${dir.trim()}`));
    }

    // File Selection - 属性ベース
    if (settings.includeAttributes && settings.includeAttributes.trim() !== '') {
      options.push(`/IA:${settings.includeAttributes.trim()}`);
    }
    if (settings.excludeAttributes && settings.excludeAttributes.trim() !== '') {
      options.push(`/XA:${settings.excludeAttributes.trim()}`);
    }

    // Junction/SymLink Exclusions
    if (settings.excludeJunctions) options.push('/XJ');
    if (settings.excludeJunctionDirs) options.push('/XJD');
    if (settings.excludeJunctionFiles) options.push('/XJF');
    if (settings.includeModified) options.push('/IM');

    // Date/Size Selection Options
    if (settings.maxAge !== undefined && settings.maxAge >= 0) options.push(`/MAXAGE:${settings.maxAge}`);
    if (settings.minAge !== undefined && settings.minAge >= 0) options.push(`/MINAGE:${settings.minAge}`);
    if (settings.maxLastAccess !== undefined && settings.maxLastAccess >= 0) options.push(`/MAXLAD:${settings.maxLastAccess}`);
    if (settings.minLastAccess !== undefined && settings.minLastAccess >= 0) options.push(`/MINLAD:${settings.minLastAccess}`);
    if (settings.maxFileSize && settings.maxFileSize.trim() !== '') options.push(`/MAX:${settings.maxFileSize.trim()}`);
    if (settings.minFileSize && settings.minFileSize.trim() !== '') options.push(`/MIN:${settings.minFileSize.trim()}`);

    // Symbolic Links and Junctions
    if (settings.copyJunctions) options.push('/SJ');
    if (settings.copySymLinks) options.push('/SL');

    // Retry Options
    if (settings.retryCount !== undefined && settings.retryCount >= 0)
      options.push(`/R:${settings.retryCount}`);
    if (settings.retryWait !== undefined && settings.retryWait >= 1)
      options.push(`/W:${settings.retryWait}`);
    if (settings.saveRetrySettings) options.push('/REG');
    if (settings.waitForShareNames) options.push('/TBD');

    // Logging Options
    if (settings.verbose) options.push('/V');
    if (settings.noProgress) options.push('/NP');
    if (settings.listOnly) options.push('/L');
    if (settings.extraFileInfo) options.push('/X');
    if (settings.includeTimestamps) options.push('/TS');
    if (settings.includeFullPath) options.push('/FP');
    if (settings.sizeInBytes) options.push('/BYTES');
    if (settings.noSize) options.push('/NS');
    if (settings.noClass) options.push('/NC');
    if (settings.noFileList) options.push('/NFL');
    if (settings.noDirList) options.push('/NDL');
    if (settings.showEta) options.push('/ETA');
    if (settings.logToFile && settings.logToFile.trim() !== '') options.push(`/LOG:${settings.logToFile.trim()}`);
    if (settings.logAppend && settings.logAppend.trim() !== '') options.push(`/LOG+:${settings.logAppend.trim()}`);
    if (settings.unilogToFile && settings.unilogToFile.trim() !== '') options.push(`/UNILOG:${settings.unilogToFile.trim()}`);
    if (settings.unilogAppend && settings.unilogAppend.trim() !== '') options.push(`/UNILOG+:${settings.unilogAppend.trim()}`);
    if (settings.tee) options.push('/TEE');
    if (settings.noJobHeader) options.push('/NJH');
    if (settings.noJobSummary) options.push('/NJS');
    if (settings.unicode) options.push('/UNICODE');

    // Performance Options
    if (settings.multiThread) {
      if (settings.threadCount && settings.threadCount > 1 && settings.threadCount <= 128) {
        options.push(`/MT:${settings.threadCount}`);
      } else {
        options.push('/MT');
      }
    }
    if (settings.ioMaxSize && settings.ioMaxSize.trim() !== '') options.push(`/IoMaxSize:${settings.ioMaxSize.trim()}`);
    if (settings.ioRate && settings.ioRate.trim() !== '') options.push(`/IoRate:${settings.ioRate.trim()}`);
    if (settings.threshold && settings.threshold.trim() !== '') options.push(`/Threshold:${settings.threshold.trim()}`);
    if (settings.noOffload) options.push('/NOOFFLOAD');
    if (settings.compress) options.push('/COMPRESS');
    if (settings.sparse) options.push('/SPARSE');

    // Network Options
    if (settings.restartable) options.push('/Z');
    if (settings.backup) options.push('/B');
    if (settings.interPacketGap !== undefined && settings.interPacketGap > 0) 
      options.push(`/IPG:${settings.interPacketGap}`);

    // Monitoring Options
    if (settings.monitor) {
      if (settings.monitorInterval && settings.monitorInterval > 0) {
        options.push(`/MON:${settings.monitorInterval}`);
      }
      if (settings.monitorRun && settings.monitorRun > 0) {
        options.push(`/MOT:${settings.monitorRun}`);
      }
    }
    if (settings.runHours && settings.runHours.trim() !== '') options.push(`/RH:${settings.runHours.trim()}`);
    if (settings.checkPerFile) options.push('/PF');

    // Low Free Space Mode
    if (settings.lowFreeSpaceMode) {
      if (settings.lowFreeSpaceThreshold && settings.lowFreeSpaceThreshold.trim() !== '') {
        options.push(`/LFSM:${settings.lowFreeSpaceThreshold.trim()}`);
      } else {
        options.push('/LFSM');
      }
    }

    // Job Options
    if (settings.jobName && settings.jobName.trim() !== '') options.push(`/JOB:${settings.jobName.trim()}`);
    if (settings.saveJob && settings.saveJob.trim() !== '') options.push(`/SAVE:${settings.saveJob.trim()}`);
    if (settings.quit) options.push('/QUIT');
    if (settings.noSourceDir) options.push('/NOSD');
    if (settings.noDestDir) options.push('/NODD');
    if (settings.includeFollowing && settings.includeFollowing.trim() !== '') options.push(`/IF ${settings.includeFollowing.trim()}`);

    // Date/Time Options
    if (settings.fatFileTimes) options.push('/FFT');
    if (settings.compensateDst) options.push('/DST');

    return options;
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
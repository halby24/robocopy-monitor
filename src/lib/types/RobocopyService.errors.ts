/**
 * RobocopyServiceで発生しうるエラーの型定義
 *
 * neverthrowライブラリのResult型と組み合わせて使用することで、
 * より安全で型安全なエラーハンドリングを提供します。
 */

/**
 * Robocopyプロセスの開始に関するエラー
 */
export interface RobocopyStartError {
  type: 'PROCESS_START_ERROR';
  message: string;
  cause?: string;
  taskId: string;
}

/**
 * Robocopyプロセスの停止に関するエラー
 */
export interface RobocopyStopError {
  type: 'PROCESS_STOP_ERROR';
  message: string;
  cause?: string;
  taskId: string;
}

/**
 * Robocopyプロセスが見つからない場合のエラー
 */
export interface RobocopyProcessNotFoundError {
  type: 'PROCESS_NOT_FOUND';
  message: string;
  taskId: string;
}

/**
 * Tauriコマンドの呼び出しに関するエラー
 */
export interface TauriInvocationError {
  type: 'TAURI_INVOCATION_ERROR';
  message: string;
  command: string;
  cause?: string;
}

/**
 * Tauriイベントリスナーの初期化に関するエラー
 */
export interface EventListenerError {
  type: 'EVENT_LISTENER_ERROR';
  message: string;
  eventName: string;
  cause?: string;
}

/**
 * Robocopyオプションの構築に関するエラー
 */
export interface OptionsBuilderError {
  type: 'OPTIONS_BUILDER_ERROR';
  message: string;
  invalidOption?: string;
  cause?: string;
}

/**
 * ファイルパスに関するエラー（無効なパス、存在しないディレクトリなど）
 */
export interface PathValidationError {
  type: 'PATH_VALIDATION_ERROR';
  message: string;
  path: string;
  reason: 'NOT_FOUND' | 'INVALID_FORMAT' | 'ACCESS_DENIED' | 'NOT_DIRECTORY';
}

/**
 * 設定値に関するエラー（無効な設定値など）
 */
export interface SettingsValidationError {
  type: 'SETTINGS_VALIDATION_ERROR';
  message: string;
  field: string;
  value: unknown;
  expectedType?: string;
}

/**
 * RobocopyServiceで発生しうる全てのエラータイプのユニオン型
 */
export type RobocopyServiceError =
  | RobocopyStartError
  | RobocopyStopError
  | RobocopyProcessNotFoundError
  | TauriInvocationError
  | EventListenerError
  | OptionsBuilderError
  | PathValidationError
  | SettingsValidationError;

/**
 * エラータイプのガード関数群
 * 型の判定に使用します
 */
export const isRobocopyStartError = (error: RobocopyServiceError): error is RobocopyStartError =>
  error.type === 'PROCESS_START_ERROR';

export const isRobocopyStopError = (error: RobocopyServiceError): error is RobocopyStopError =>
  error.type === 'PROCESS_STOP_ERROR';

export const isRobocopyProcessNotFoundError = (
  error: RobocopyServiceError
): error is RobocopyProcessNotFoundError => error.type === 'PROCESS_NOT_FOUND';

export const isTauriInvocationError = (error: RobocopyServiceError): error is TauriInvocationError =>
  error.type === 'TAURI_INVOCATION_ERROR';

export const isEventListenerError = (error: RobocopyServiceError): error is EventListenerError =>
  error.type === 'EVENT_LISTENER_ERROR';

export const isOptionsBuilderError = (error: RobocopyServiceError): error is OptionsBuilderError =>
  error.type === 'OPTIONS_BUILDER_ERROR';

export const isPathValidationError = (error: RobocopyServiceError): error is PathValidationError =>
  error.type === 'PATH_VALIDATION_ERROR';

export const isSettingsValidationError = (
  error: RobocopyServiceError
): error is SettingsValidationError => error.type === 'SETTINGS_VALIDATION_ERROR';

/**
 * エラーファクトリー関数群
 * 各エラータイプのインスタンスを生成するためのヘルパー関数
 */
export const createRobocopyStartError = (
  taskId: string,
  message: string,
  cause?: string
): RobocopyStartError => ({
  type: 'PROCESS_START_ERROR',
  message,
  cause,
  taskId
});

export const createRobocopyStopError = (
  taskId: string,
  message: string,
  cause?: string
): RobocopyStopError => ({
  type: 'PROCESS_STOP_ERROR',
  message,
  cause,
  taskId
});

export const createRobocopyProcessNotFoundError = (
  taskId: string,
  message: string = `Task ${taskId} not found`
): RobocopyProcessNotFoundError => ({
  type: 'PROCESS_NOT_FOUND',
  message,
  taskId
});

export const createTauriInvocationError = (
  command: string,
  message: string,
  cause?: string
): TauriInvocationError => ({
  type: 'TAURI_INVOCATION_ERROR',
  message,
  command,
  cause
});

export const createEventListenerError = (
  eventName: string,
  message: string,
  cause?: string
): EventListenerError => ({
  type: 'EVENT_LISTENER_ERROR',
  message,
  eventName,
  cause
});

export const createOptionsBuilderError = (
  message: string,
  invalidOption?: string,
  cause?: string
): OptionsBuilderError => ({
  type: 'OPTIONS_BUILDER_ERROR',
  message,
  invalidOption,
  cause
});

export const createPathValidationError = (
  path: string,
  reason: PathValidationError['reason'],
  message?: string
): PathValidationError => ({
  type: 'PATH_VALIDATION_ERROR',
  message: message || `Path validation failed for ${path}: ${reason}`,
  path,
  reason
});

export const createSettingsValidationError = (
  field: string,
  value: unknown,
  message?: string,
  expectedType?: string
): SettingsValidationError => ({
  type: 'SETTINGS_VALIDATION_ERROR',
  message: message || `Invalid value for field ${field}`,
  field,
  value,
  expectedType
});
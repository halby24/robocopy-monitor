/**
 * TaskManagerで発生しうるエラーの型定義
 *
 * neverthrowライブラリのResult型と組み合わせて使用することで、
 * より安全で型安全なエラーハンドリングを提供します。
 */

/**
 * タスクが見つからない場合のエラー
 */
export interface TaskNotFoundError {
  type: 'TASK_NOT_FOUND';
  message: string;
  taskId: string;
}

/**
 * タスクの開始に失敗した場合のエラー
 */
export interface TaskStartFailedError {
  type: 'TASK_START_FAILED';
  message: string;
  taskId: string;
  cause?: string;
}

/**
 * タスクの停止に失敗した場合のエラー
 */
export interface TaskStopFailedError {
  type: 'TASK_STOP_FAILED';
  message: string;
  taskId: string;
  cause?: string;
}

/**
 * 全タスクの開始に失敗した場合のエラー
 */
export interface AllTasksStartFailedError {
  type: 'ALL_TASKS_START_FAILED';
  message: string;
  failedTasks: string[];
  cause?: string;
}

/**
 * 全タスクの停止に失敗した場合のエラー
 */
export interface AllTasksStopFailedError {
  type: 'ALL_TASKS_STOP_FAILED';
  message: string;
  failedTasks: string[];
  cause?: string;
}

/**
 * RobocopyService内部エラー
 */
export interface RobocopyServiceInternalError {
  type: 'ROBOCOPY_SERVICE_ERROR';
  message: string;
  operation: string;
  cause?: string;
}

/**
 * タスク設定の検証エラー
 */
export interface TaskConfigValidationError {
  type: 'TASK_CONFIG_VALIDATION_ERROR';
  message: string;
  field: string;
  value: unknown;
  taskId?: string;
}

/**
 * TaskManagerの初期化に失敗した場合のエラー
 */
export interface TaskManagerInitializationError {
  type: 'TASK_MANAGER_INITIALIZATION_ERROR';
  message: string;
  cause?: string;
}

/**
 * TaskManagerで発生しうる全てのエラータイプのユニオン型
 */
export type TaskManagerError =
  | TaskNotFoundError
  | TaskStartFailedError
  | TaskStopFailedError
  | AllTasksStartFailedError
  | AllTasksStopFailedError
  | RobocopyServiceInternalError
  | TaskConfigValidationError
  | TaskManagerInitializationError;

/**
 * エラータイプのガード関数群
 * 型の判定に使用します
 */
export const isTaskNotFoundError = (error: TaskManagerError): error is TaskNotFoundError =>
  error.type === 'TASK_NOT_FOUND';

export const isTaskStartFailedError = (error: TaskManagerError): error is TaskStartFailedError =>
  error.type === 'TASK_START_FAILED';

export const isTaskStopFailedError = (error: TaskManagerError): error is TaskStopFailedError =>
  error.type === 'TASK_STOP_FAILED';

export const isAllTasksStartFailedError = (error: TaskManagerError): error is AllTasksStartFailedError =>
  error.type === 'ALL_TASKS_START_FAILED';

export const isAllTasksStopFailedError = (error: TaskManagerError): error is AllTasksStopFailedError =>
  error.type === 'ALL_TASKS_STOP_FAILED';

export const isRobocopyServiceInternalError = (error: TaskManagerError): error is RobocopyServiceInternalError =>
  error.type === 'ROBOCOPY_SERVICE_ERROR';

export const isTaskConfigValidationError = (error: TaskManagerError): error is TaskConfigValidationError =>
  error.type === 'TASK_CONFIG_VALIDATION_ERROR';

export const isTaskManagerInitializationError = (error: TaskManagerError): error is TaskManagerInitializationError =>
  error.type === 'TASK_MANAGER_INITIALIZATION_ERROR';

/**
 * エラーファクトリー関数群
 * 各エラータイプのインスタンスを生成するためのヘルパー関数
 */
export const createTaskNotFoundError = (taskId: string, message?: string): TaskNotFoundError => ({
  type: 'TASK_NOT_FOUND',
  message: message || `Task ${taskId} not found`,
  taskId
});

export const createTaskStartFailedError = (
  taskId: string,
  message: string,
  cause?: string
): TaskStartFailedError => ({
  type: 'TASK_START_FAILED',
  message,
  taskId,
  cause
});

export const createTaskStopFailedError = (
  taskId: string,
  message: string,
  cause?: string
): TaskStopFailedError => ({
  type: 'TASK_STOP_FAILED',
  message,
  taskId,
  cause
});

export const createAllTasksStartFailedError = (
  failedTasks: string[],
  message?: string,
  cause?: string
): AllTasksStartFailedError => ({
  type: 'ALL_TASKS_START_FAILED',
  message: message || `Failed to start ${failedTasks.length} tasks`,
  failedTasks,
  cause
});

export const createAllTasksStopFailedError = (
  failedTasks: string[],
  message?: string,
  cause?: string
): AllTasksStopFailedError => ({
  type: 'ALL_TASKS_STOP_FAILED',
  message: message || `Failed to stop ${failedTasks.length} tasks`,
  failedTasks,
  cause
});

export const createRobocopyServiceInternalError = (
  operation: string,
  message: string,
  cause?: string
): RobocopyServiceInternalError => ({
  type: 'ROBOCOPY_SERVICE_ERROR',
  message,
  operation,
  cause
});

export const createTaskConfigValidationError = (
  field: string,
  value: unknown,
  message?: string,
  taskId?: string
): TaskConfigValidationError => ({
  type: 'TASK_CONFIG_VALIDATION_ERROR',
  message: message || `Invalid value for field ${field}`,
  field,
  value,
  taskId
});

export const createTaskManagerInitializationError = (
  message: string,
  cause?: string
): TaskManagerInitializationError => ({
  type: 'TASK_MANAGER_INITIALIZATION_ERROR',
  message,
  cause
});
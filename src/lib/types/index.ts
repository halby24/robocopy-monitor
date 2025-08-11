/**
 * Core types for Robocopy operations
 */

// Re-export types from RobocopyService for compatibility
import type { RobocopyOutput, RobocopyStopResult, RobocopyStartInfo, RobocopySettings } from '../services/RobocopyService';

export type { RobocopyOutput, RobocopyStopResult, RobocopyStartInfo, RobocopySettings };

export interface RobocopyProcessExit {
  task_id: string;
  exit_code: number | null;
  timestamp: string;
}

export interface RuntimeTask {
  backupTask: RobocopyTask;
  isRunning: boolean;
  outputs: RobocopyOutput[];
  status: RobocopyStatus;
}

export type RobocopyStatus = 'not_started' | 'running' | 'completed' | 'failed' | 'stopped';

export interface RobocopyTask {
  id: string;
  source: string;
  destination: string;
  settings: RobocopySettings;
  name?: string;
  description?: string;
  isActive: boolean;
  lastRun?: Date;
}

export interface AppConfig {
  tasks: RobocopyTask[];
  settings: RobocopySettings;
  version: string;
}

// Re-export error types
export * from './RobocopyService.errors';
export * from './TaskManager.errors';
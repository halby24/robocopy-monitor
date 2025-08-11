import { writable, derived, get } from 'svelte/store';
import type { RuntimeTask, RobocopyTask, RobocopyOutput, RobocopyStatus } from '../types';
import { configStore } from './config-store';
import { getRobocopyService, type RobocopySettings } from '../services/RobocopyService';
import type { Subscription } from 'rxjs';

class TaskManagerStore {
    private runtimeTasks = writable<RuntimeTask[]>([]);
    private outputSubscription: Subscription | null = null;
    private initialized = false;

    constructor() {
        this.runtimeTasks.set([]);
    }

    // Reactive store for runtime tasks
    readonly tasks = {
        subscribe: this.runtimeTasks.subscribe
    };

    // Derived store for running tasks count
    readonly runningCount = derived(
        this.runtimeTasks,
        ($tasks) => $tasks.filter(task => task.isRunning).length
    );

    // Derived store for active tasks (from config)
    readonly activeTasks = derived(
        [this.runtimeTasks],
        ([$runtimeTasks]) => $runtimeTasks.filter(task => task.backupTask.isActive)
    );

    async initialize() {
        if (this.initialized) return;

        // Initialize config store first
        await configStore.initialize();

        // Setup output subscription
        const serviceResult = getRobocopyService();
        if (serviceResult.isOk()) {
            const service = serviceResult.value;
            this.outputSubscription = service.outputs$.subscribe((output: RobocopyOutput) => {
                this.handleRobocopyOutput(output);
            });
        } else {
            console.error('Failed to initialize RobocopyService:', serviceResult.error);
        }

        // Sync with config store changes
        configStore.subscribe((config) => {
            if (config?.tasks) {
                this.syncWithConfigTasks(config.tasks);
            }
        });

        this.initialized = true;
    }

    private syncWithConfigTasks(configTasks: RobocopyTask[]) {
        this.runtimeTasks.update(currentTasks => {
            return configTasks.map(configTask => {
                // Find existing runtime task to preserve state
                const existingTask = currentTasks.find(rt => rt.backupTask.id === configTask.id);
                
                return {
                    backupTask: configTask,
                    isRunning: existingTask?.isRunning || false,
                    outputs: existingTask?.outputs || [],
                    status: existingTask?.status || 'not_started'
                } as RuntimeTask;
            });
        });

        // Stop tasks that are no longer active
        this.stopInactiveTasks();
    }

    private async stopInactiveTasks() {
        const currentTasks = get(this.runtimeTasks);
        const inactiveTasks = currentTasks.filter(task => !task.backupTask.isActive && task.isRunning);
        
        for (const task of inactiveTasks) {
            await this.stopTask(task.backupTask.id);
        }
    }

    private handleRobocopyOutput(output: RobocopyOutput) {
        this.runtimeTasks.update(tasks => {
            return tasks.map(task => {
                if (task.backupTask.id === output.task_id) {
                    const newOutputs = [...task.outputs, output];
                    // Keep only last 100 outputs to manage memory
                    if (newOutputs.length > 100) {
                        newOutputs.splice(0, newOutputs.length - 100);
                    }

                    return {
                        ...task,
                        outputs: newOutputs,
                        status: output.is_error && task.status === 'running' ? 'failed' : task.status
                    };
                }
                return task;
            });
        });
    }

    async startTaskWithStoredOptions(taskId: string): Promise<{ success: boolean; error?: string }> {
        try {
            const currentTasks = get(this.runtimeTasks);
            const task = currentTasks.find(t => t.backupTask.id === taskId);
            
            if (!task) {
                return { success: false, error: 'Task not found' };
            }

            // 保存されたオプションからRobocopySettingsを再構築
            const settings = this.rebuildSettingsFromOptions(task.backupTask.options);
            
            return await this.startTask(taskId, settings);
        } catch (error) {
            console.error('Failed to start task with stored options:', error);
            return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
        }
    }

    private rebuildSettingsFromOptions(options: string[]): RobocopySettings {
        const settings: RobocopySettings = {};

        // オプションを解析してRobocopySettingsを再構築
        options.forEach(option => {
            switch (option) {
                case '/MIR':
                    settings.mirror = true;
                    break;
                case '/S':
                    settings.copySubdirs = true;
                    break;
                case '/E':
                    settings.copyEmptySubdirs = true;
                    break;
                case '/V':
                    settings.verbose = true;
                    break;
                case '/NP':
                    settings.noProgress = true;
                    break;
                case '/L':
                    settings.listOnly = true;
                    break;
                case '/MT':
                    settings.multiThread = true;
                    break;
                case '/Z':
                    settings.restartable = true;
                    break;
                case '/B':
                    settings.backup = true;
                    break;
                case '/COPYALL':
                    settings.copyAll = true;
                    break;
                case '/MOVE':
                    settings.move = true;
                    break;
                case '/PURGE':
                    settings.purge = true;
                    break;
                default:
                    // パラメータ付きオプションの処理
                    if (option.startsWith('/R:')) {
                        const retryCount = parseInt(option.substring(3));
                        if (!isNaN(retryCount)) settings.retryCount = retryCount;
                    } else if (option.startsWith('/W:')) {
                        const retryWait = parseInt(option.substring(3));
                        if (!isNaN(retryWait)) settings.retryWait = retryWait;
                    } else if (option.startsWith('/MT:')) {
                        const threadCount = parseInt(option.substring(4));
                        if (!isNaN(threadCount)) {
                            settings.multiThread = true;
                            settings.threadCount = threadCount;
                        }
                    } else if (option.startsWith('/COPY:')) {
                        const copyFlags = option.substring(6);
                        if (copyFlags.includes('D')) settings.copyData = true;
                        if (copyFlags.includes('A')) settings.copyAttributes = true;
                        if (copyFlags.includes('T')) settings.copyTimestamps = true;
                        if (copyFlags.includes('S')) settings.copySecurity = true;
                        if (copyFlags.includes('O')) settings.copyOwnership = true;
                        if (copyFlags.includes('U')) settings.copyAuditing = true;
                    } else if (option.startsWith('/XF ')) {
                        const excludeFile = option.substring(4);
                        settings.excludeFiles = settings.excludeFiles 
                            ? `${settings.excludeFiles} ${excludeFile}` 
                            : excludeFile;
                    } else if (option.startsWith('/XD ')) {
                        const excludeDir = option.substring(4);
                        settings.excludeDirs = settings.excludeDirs 
                            ? `${settings.excludeDirs} ${excludeDir}` 
                            : excludeDir;
                    } else if (option.startsWith('/MON:')) {
                        const monitorInterval = parseInt(option.substring(5));
                        if (!isNaN(monitorInterval)) {
                            settings.monitor = true;
                            settings.monitorInterval = monitorInterval;
                        }
                    } else if (option.startsWith('/MOT:')) {
                        const monitorRun = parseInt(option.substring(5));
                        if (!isNaN(monitorRun)) {
                            settings.monitor = true;
                            settings.monitorRun = monitorRun;
                        }
                    }
                    break;
            }
        });

        // デフォルト値を設定
        if (settings.retryCount === undefined) settings.retryCount = 3;
        if (settings.retryWait === undefined) settings.retryWait = 10;

        return settings;
    }

    async startTask(taskId: string, settings: RobocopySettings): Promise<{ success: boolean; error?: string }> {
        try {
            const currentTasks = get(this.runtimeTasks);
            const task = currentTasks.find(t => t.backupTask.id === taskId);
            
            if (!task) {
                return { success: false, error: 'Task not found' };
            }

            if (task.isRunning) {
                return { success: false, error: 'Task is already running' };
            }

            if (!task.backupTask.isActive) {
                return { success: false, error: 'Task is not active' };
            }

            // Start the Robocopy process using RobocopyService
            const serviceResult = getRobocopyService();
            if (serviceResult.isErr()) {
                return { success: false, error: 'Failed to get RobocopyService: ' + serviceResult.error.message };
            }
            
            const service = serviceResult.value;
            
            const startResult = await service.startRobocopy(
                taskId,
                task.backupTask.source,
                task.backupTask.destination,
                settings
            );
            
            if (startResult.isErr()) {
                return { success: false, error: startResult.error.message };
            }

            // Update task state
            this.runtimeTasks.update(tasks => {
                return tasks.map(t => 
                    t.backupTask.id === taskId 
                        ? { ...t, isRunning: true, status: 'running' as RobocopyStatus }
                        : t
                );
            });

            return { success: true };
        } catch (error) {
            console.error('Failed to start task:', error);
            return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
        }
    }

    async stopTask(taskId: string): Promise<{ success: boolean; error?: string }> {
        try {
            const serviceResult = getRobocopyService();
            if (serviceResult.isErr()) {
                return { success: false, error: 'Failed to get RobocopyService: ' + serviceResult.error.message };
            }
            
            const service = serviceResult.value;
            const stopResult = await service.stopRobocopy(taskId);
            
            if (stopResult.isOk() && stopResult.value.status === 'success') {
                this.runtimeTasks.update(tasks => {
                    return tasks.map(t => 
                        t.backupTask.id === taskId 
                            ? { ...t, isRunning: false, status: 'stopped' as RobocopyStatus }
                            : t
                    );
                });
                return { success: true };
            } else if (stopResult.isOk()) {
                return { success: false, error: 'Task not found or already stopped' };
            } else {
                return { success: false, error: stopResult.error.message };
            }
        } catch (error) {
            console.error('Failed to stop task:', error);
            return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
        }
    }

    async startAllActiveTasks(settingsMap: Map<string, RobocopySettings>): Promise<{ started: number; failed: string[] }> {
        const currentTasks = get(this.runtimeTasks);
        const activeTasks = currentTasks.filter(task => task.backupTask.isActive && !task.isRunning);
        
        let started = 0;
        const failed: string[] = [];

        for (const task of activeTasks) {
            const settings = settingsMap.get(task.backupTask.id);
            if (!settings) {
                failed.push(`${task.backupTask.name || task.backupTask.id}: Settings not provided`);
                continue;
            }
            
            const result = await this.startTask(task.backupTask.id, settings);
            if (result.success) {
                started++;
            } else {
                failed.push(`${task.backupTask.name || task.backupTask.id}: ${result.error}`);
            }
        }

        return { started, failed };
    }

    async stopAllTasks(): Promise<{ stopped: number; failed: string[] }> {
        const currentTasks = get(this.runtimeTasks);
        const runningTasks = currentTasks.filter(task => task.isRunning);
        
        let stopped = 0;
        const failed: string[] = [];

        for (const task of runningTasks) {
            const result = await this.stopTask(task.backupTask.id);
            if (result.success) {
                stopped++;
            } else {
                failed.push(`${task.backupTask.name || task.backupTask.id}: ${result.error}`);
            }
        }

        return { stopped, failed };
    }

    getTask(taskId: string): RuntimeTask | undefined {
        const currentTasks = get(this.runtimeTasks);
        return currentTasks.find(task => task.backupTask.id === taskId);
    }

    clearTaskOutputs(taskId: string) {
        this.runtimeTasks.update(tasks => {
            return tasks.map(task => 
                task.backupTask.id === taskId 
                    ? { ...task, outputs: [] }
                    : task
            );
        });
    }


    destroy() {
        if (this.outputSubscription) {
            this.outputSubscription.unsubscribe();
            this.outputSubscription = null;
        }
        this.initialized = false;
    }
}

export const taskManager = new TaskManagerStore();
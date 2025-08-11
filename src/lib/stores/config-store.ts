import { writable } from 'svelte/store';
import * as TOML from 'smol-toml';
import { readTextFile, writeTextFile, exists, mkdir } from '@tauri-apps/plugin-fs';
import { appConfigDir } from '@tauri-apps/api/path';
import { openPath } from '@tauri-apps/plugin-opener';
import type { AppConfig, RobocopyTask, RobocopySettings } from '../types';

const CONFIG_FILE_NAME = 'config.toml';
const CONFIG_VERSION = '1.0.0';

const defaultSettings: RobocopySettings = {
  copyEmptySubdirs: true,
  retryCount: 3,
  retryWait: 10
};

const defaultConfig: AppConfig = {
  tasks: [],
  settings: defaultSettings,
  version: CONFIG_VERSION
};

let configCache: AppConfig | null = null;

export async function getConfigPath(): Promise<string> {
  const configDir = await appConfigDir();
  return `${configDir}\\${CONFIG_FILE_NAME}`;
}

/**
 * 設定ディレクトリを確実に作成するユーティリティ関数
 */
export async function ensureConfigDir(): Promise<string> {
  const configDir = await appConfigDir();
  if (!(await exists(configDir))) {
    await mkdir(configDir, { recursive: true });
  }
  return configDir;
}

export async function loadConfig(): Promise<AppConfig> {
  if (configCache) {
    return configCache;
  }

  try {
    // 設定ディレクトリを確実に作成
    await ensureConfigDir();
    const path = await getConfigPath();
    
    if (!(await exists(path))) {
      configCache = { ...defaultConfig };
      await saveConfig(configCache);
      return configCache;
    }

    const content = await readTextFile(path);
    const parsedConfig = TOML.parse(content) as any;

    const config: AppConfig = {
      version: parsedConfig.version || CONFIG_VERSION,
      settings: {
        copyEmptySubdirs: parsedConfig.settings?.copyEmptySubdirs ?? defaultSettings.copyEmptySubdirs,
        retryCount: parsedConfig.settings?.retryCount ?? defaultSettings.retryCount,
        retryWait: parsedConfig.settings?.retryWait ?? defaultSettings.retryWait,
        // Handle other optional properties from parsed config
        ...parsedConfig.settings
      },
      tasks: (parsedConfig.tasks || []).map((task: any) => ({
        id: task.id || crypto.randomUUID(),
        source: task.source || '',
        destination: task.destination || '',
        settings: task.settings || defaultSettings,
        name: task.name,
        description: task.description,
        isActive: task.isActive !== false,
        lastRun: task.lastRun ? new Date(task.lastRun) : undefined
      }))
    };

    config.tasks = config.tasks.filter((task, index, self) => 
      self.findIndex(t => t.id === task.id) === index
    );

    configCache = config;
    return config;
  } catch (error) {
    console.warn('Failed to load config, using defaults:', error);
    configCache = { ...defaultConfig };
    return configCache;
  }
}

export async function saveConfig(config: AppConfig): Promise<void> {
  try {
    // 設定ディレクトリを確実に作成
    await ensureConfigDir();
    const path = await getConfigPath();
    
    const tomlData = {
      version: config.version,
      settings: config.settings,
      tasks: config.tasks.map(task => ({
        ...task,
        lastRun: task.lastRun?.toISOString()
      }))
    };

    const content = TOML.stringify(tomlData);
    await writeTextFile(path, content);
    
    configCache = { ...config };
  } catch (error) {
    console.error('Failed to save config:', error);
    throw error;
  }
}

export async function openConfigFile(): Promise<void> {
  try {
    // 設定ディレクトリを確実に作成
    await ensureConfigDir();
    const path = await getConfigPath();
    
    // ファイルが存在しない場合はデフォルト設定で作成
    if (!(await exists(path))) {
      await saveConfig(defaultConfig);
    }
    
    await openPath(path);
  } catch (error) {
    console.error('Failed to open config file:', error);
    throw error;
  }
}

export function createConfigStore() {
  const { subscribe, set } = writable<AppConfig>(defaultConfig);
  let initialized = false;

  return {
    subscribe,
    async initialize() {
      if (!initialized) {
        const config = await loadConfig();
        set(config);
        initialized = true;
      }
    },
    get() {
      return configCache;
    },
    async updateTasks(tasks: RobocopyTask[]) {
      const config = await loadConfig();
      const updatedConfig = { ...config, tasks };
      await saveConfig(updatedConfig);
      set(updatedConfig);
    },
    async updateSettings(settings: RobocopySettings) {
      const config = await loadConfig();
      const updatedConfig = { ...config, settings };
      await saveConfig(updatedConfig);
      set(updatedConfig);
    },
    async addTask(task: RobocopyTask) {
      const config = await loadConfig();
      const updatedTasks = [...config.tasks, task];
      await this.updateTasks(updatedTasks);
    },
    async removeTask(taskId: string) {
      const config = await loadConfig();
      const updatedTasks = config.tasks.filter(task => task.id !== taskId);
      await this.updateTasks(updatedTasks);
    },
    async updateTask(taskId: string, updates: Partial<RobocopyTask>) {
      const config = await loadConfig();
      const updatedTasks = config.tasks.map(task => 
        task.id === taskId ? { ...task, ...updates } : task
      );
      await this.updateTasks(updatedTasks);
    },
    openConfigFile
  };
}

export const configStore = createConfigStore();
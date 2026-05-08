/**
 * shared/config.ts — MagicMind 配置
 */

import path from "path";
import os from "os";

/** 默认数据目录 */
export const DEFAULT_DATA_DIR = path.join(os.homedir(), ".magicmind");

/** 记忆编译的时间窗口（毫秒） */
export const MEMORY_WINDOWS = {
  /** 一天的逻辑起点：凌晨 4 点 */
  LOGICAL_DAY_HOUR: 4,
  /** 周窗口：7 天 */
  WEEK_MS: 7 * 24 * 60 * 60 * 1000,
  /** 长期折叠：每周一次 */
  LONGTERM_FOLD_INTERVAL_MS: 24 * 60 * 60 * 1000,
  /** 事实窗口：30 天 */
  FACTS_WINDOW_DAYS: 30,
} as const;

/** 记忆编译的 token 上限 */
export const MEMORY_LIMITS = {
  TODAY_MAX_TOKENS: 450,
  WEEK_MAX_TOKENS: 600,
  LONGTERM_MAX_TOKENS: 600,
  FACTS_MAX_TOKENS: 300,
  /** 组装后的 memory.md 上限（字符数） */
  ASSEMBLED_MAX_CHARS: 6000,
  /** 巡检日志最大条目数 */
  PATROL_LOG_MAX_ENTRIES: 50,
} as const;

/** 心跳巡检配置 */
export const HEARTBEAT_CONFIG = {
  /** 默认巡检间隔（分钟） */
  INTERVAL_MINUTES: 31,
  /** 执行超时（毫秒） */
  TIMEOUT_MS: 5 * 60 * 1000,
  /** 手动触发冷却（毫秒） */
  COOLDOWN_MS: 2 * 60 * 1000,
} as const;

/** SQLite 配置 */
export const SQLITE_CONFIG = {
  CACHE_SIZE: -16000,     // 16MB
  MMAP_SIZE: 30_000_000,  // 30MB
} as const;

/** 默认 LLM 参数 */
export const LLM_DEFAULTS = {
  TEMPERATURE: 0.3,
  TIMEOUT_MS: 60_000,
  MAX_TOKENS: 2048,
} as const;

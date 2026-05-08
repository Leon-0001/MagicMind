/**
 * core/heartbeat/types.ts — 心跳系统类型定义
 */

/** 心跳任务：返回提醒文本或 null（无需提醒） */
export interface HeartbeatTask {
  name: string;
  intervalMs: number;           // 执行间隔（毫秒）
  enabled: boolean;
  /** 上次执行时间戳 */
  lastRun?: number;
  /** 执行检查，返回提醒文本或 null */
  check(): Promise<string | null>;
}

/** 心跳配置 */
export interface HeartbeatConfig {
  /** 全局轮询间隔（毫秒），默认 60000（1 分钟） */
  tickMs?: number;
  /** 静默时段：不打扰用户的小时范围 [start, end) */
  quietHours?: [number, number];
  /** 是否启用 */
  enabled?: boolean;
}

/** 心跳事件回调 */
export interface HeartbeatCallbacks {
  onAlert: (message: string, taskName: string) => void;
  onTick?: () => void;
}

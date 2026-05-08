/**
 * core/heartbeat/scheduler.ts — 心跳调度器
 *
 * 简易定时调度：每个 tick 检查哪些任务该执行了。
 * 支持静默时段（quiet hours）：在此时段内不触发提醒。
 */

import type { HeartbeatTask, HeartbeatConfig, HeartbeatCallbacks } from "./types.js";

export class HeartbeatScheduler {
  private tasks: HeartbeatTask[] = [];
  private timer: NodeJS.Timeout | null = null;
  private tickMs: number;
  private quietHours: [number, number] | null;
  private enabled: boolean;
  private callbacks: HeartbeatCallbacks | null = null;
  private tickCount = 0;

  constructor(config?: HeartbeatConfig) {
    this.tickMs = config?.tickMs ?? 60_000;       // 默认 1 分钟
    this.quietHours = config?.quietHours ?? null;  // 默认不静默
    this.enabled = config?.enabled ?? true;
  }

  /** 注册心跳任务 */
  register(task: HeartbeatTask): void {
    this.tasks.push(task);
  }

  /** 批量注册 */
  registerAll(tasks: HeartbeatTask[]): void {
    for (const t of tasks) this.register(t);
  }

  /** 启动心跳 */
  start(callbacks: HeartbeatCallbacks): void {
    if (!this.enabled) return;
    this.callbacks = callbacks;

    this.timer = setInterval(() => {
      this.tick();
    }, this.tickMs);

    // 首次启动后延迟 5 秒执行第一次检查
    setTimeout(() => this.tick(), 5_000);
  }

  /** 停止心跳 */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** 手动触发一次检查 */
  async runOnce(): Promise<string[]> {
    const messages: string[] = [];
    const now = Date.now();

    for (const task of this.tasks) {
      if (!task.enabled) continue;
      const result = await task.check();
      task.lastRun = now;
      if (result) messages.push(result);
    }

    return messages;
  }

  get isRunning(): boolean {
    return this.timer !== null;
  }

  get taskCount(): number {
    return this.tasks.length;
  }

  // ── 内部 ──

  private async tick(): Promise<void> {
    this.tickCount++;

    // 静默时段检查
    if (this.quietHours && this.isQuietHour()) {
      this.callbacks?.onTick?.();
      return;
    }

    const now = Date.now();

    for (const task of this.tasks) {
      if (!task.enabled) continue;
      // 检查是否到了执行时间
      const elapsed = task.lastRun ? now - task.lastRun : Infinity;
      if (elapsed < task.intervalMs) continue;

      try {
        const result = await task.check();
        task.lastRun = now;
        if (result && this.callbacks) {
          this.callbacks.onAlert(result, task.name);
        }
      } catch {
        // 心跳任务失败不应影响主流程
      }
    }

    this.callbacks?.onTick?.();
  }

  /** 判断当前是否在静默时段 */
  private isQuietHour(): boolean {
    if (!this.quietHours) return false;
    const hour = new Date().getHours();
    const [start, end] = this.quietHours;
    if (start <= end) {
      return hour >= start && hour < end;
    }
    // 跨午夜：如 [23, 7]
    return hour >= start || hour < end;
  }
}

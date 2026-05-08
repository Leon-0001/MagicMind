/**
 * core/heartbeat/engine.ts — 心跳引擎入口
 *
 * 组装调度器 + 内置任务，对外提供 start/stop/touch 接口。
 */

import { HeartbeatScheduler } from "./scheduler.js";
import { createTaskReminder, createIdleCheck, createMemoryMaintenance } from "./tasks.js";
import type { HeartbeatConfig, HeartbeatCallbacks } from "./types.js";

export class HeartbeatEngine {
  private scheduler: HeartbeatScheduler;
  private idleTask: ReturnType<typeof createIdleCheck>;

  constructor(dataDir: string, config?: HeartbeatConfig) {
    this.scheduler = new HeartbeatScheduler(config);
    this.idleTask = createIdleCheck();

    // 注册内置任务
    this.scheduler.register(createTaskReminder(dataDir));
    this.scheduler.register(this.idleTask);
    this.scheduler.register(createMemoryMaintenance(dataDir));
  }

  /** 启动心跳 */
  start(callbacks: HeartbeatCallbacks): void {
    this.scheduler.start(callbacks);
  }

  /** 停止心跳 */
  stop(): void {
    this.scheduler.stop();
  }

  /** 通知心跳引擎用户有新交互（重置空闲计时器） */
  touch(): void {
    this.idleTask.touch();
  }

  /** 手动触发一次全量检查 */
  async runOnce(): Promise<string[]> {
    return this.scheduler.runOnce();
  }

  get isRunning(): boolean {
    return this.scheduler.isRunning;
  }

  get taskCount(): number {
    return this.scheduler.taskCount;
  }
}

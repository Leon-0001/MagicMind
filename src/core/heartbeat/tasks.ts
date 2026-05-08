/**
 * core/heartbeat/tasks.ts — 内置心跳任务
 */

import path from "path";
import Database from "better-sqlite3";
import type { HeartbeatTask } from "./types.js";

/**
 * 任务到期提醒
 *
 * 检查 SQLite tasks.db 中 pending 且 due_date 在今天或之前的任务，
 * 返回提醒文本或 null。
 */
export function createTaskReminder(dataDir: string, opts?: {
  /** 检查间隔（毫秒），默认 5 分钟 */
  intervalMs?: number;
}): HeartbeatTask {
  return {
    name: "task_reminder",
    intervalMs: opts?.intervalMs ?? 5 * 60_000,
    enabled: true,

    async check(): Promise<string | null> {
      try {
        const dbPath = path.join(dataDir, "tasks.db");
        const db = new Database(dbPath, { readonly: true });
        const today = new Date().toISOString().slice(0, 10);

        const rows = db.prepare(`
          SELECT title, due_date, priority FROM tasks
          WHERE status = 'pending' AND due_date IS NOT NULL AND due_date <= ?
          ORDER BY
            CASE priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
            due_date ASC
          LIMIT 5
        `).all(today) as { title: string; due_date: string; priority: string }[];

        db.close();

        if (rows.length === 0) return null;

        const overdue = rows.filter(r => r.due_date < today);
        const dueToday = rows.filter(r => r.due_date === today);

        const parts: string[] = [];
        if (overdue.length > 0) {
          parts.push(`${overdue.length} 个已逾期`);
        }
        if (dueToday.length > 0) {
          parts.push(`${dueToday.length} 个今天到期`);
        }

        const titles = rows.slice(0, 3).map(r => `「${r.title}」`).join("、");
        const suffix = rows.length > 3 ? `等 ${rows.length} 项` : "";

        return `📋 待办提醒：${parts.join("，")}。包括 ${titles}${suffix}`;
      } catch {
        return null;
      }
    },
  };
}

/** 带 touch 方法的心跳任务（用于空闲检测） */
interface IdleCheckTask extends HeartbeatTask {
  touch(): void;
}

/**
 * 久未交互提醒
 *
 * 如果用户超过指定时间没有交互，发一条温和的问候。
 */
export function createIdleCheck(opts?: {
  /** 空闲多久后提醒（毫秒），默认 2 小时 */
  idleThresholdMs?: number;
  /** 检查间隔（毫秒），默认 30 分钟 */
  intervalMs?: number;
}): IdleCheckTask {
  let lastInteractionTime = Date.now();

  return {
    name: "idle_check",
    intervalMs: opts?.intervalMs ?? 30 * 60_000,
    enabled: true,

    touch() {
      lastInteractionTime = Date.now();
    },

    async check(): Promise<string | null> {
      const idle = Date.now() - lastInteractionTime;
      const threshold = opts?.idleThresholdMs ?? 2 * 60 * 60_000;
      if (idle < threshold) return null;
      const hours = Math.floor(idle / (60 * 60_000));
      return `💭 已经 ${hours} 小时没聊了。如果有什么需要想清楚的事，随时找我。`;
    },
  };
}

/**
 * 记忆维护提醒
 *
 * 当 fact store 中的临时事实积累到一定数量时，提醒用户可以做一次记忆编译。
 */
export function createMemoryMaintenance(dataDir: string, opts?: {
  /** 检查间隔（毫秒），默认 10 分钟 */
  intervalMs?: number;
  /** 触发提醒的临时事实数量阈值 */
  threshold?: number;
}): HeartbeatTask {
  return {
    name: "memory_maintenance",
    intervalMs: opts?.intervalMs ?? 10 * 60_000,
    enabled: true,

    async check(): Promise<string | null> {
      try {
        const dbPath = path.join(dataDir, "memory.db");
        const db = new Database(dbPath, { readonly: true });

        const row = db.prepare(`
          SELECT COUNT(*) as cnt FROM facts WHERE confirmed = 0
        `).get() as { cnt: number };

        db.close();

        const threshold = opts?.threshold ?? 10;
        if (row.cnt < threshold) return null;
        return `🧠 有 ${row.cnt} 条待确认的记忆，建议输入 /memory 查看并整理。`;
      } catch {
        return null;
      }
    },
  };
}

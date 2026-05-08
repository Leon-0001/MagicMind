/**
 * core/tools/task-manager.ts — 任务/提醒管理工具
 *
 * 基于 SQLite 的轻量任务管理。
 * 支持创建、列表、完成、删除任务。
 * 结果精简，节省 token。
 */

import path from "path";
import Database from "better-sqlite3";
import type { ToolDefinition, ToolResult } from "./types.js";
import { nowISO } from "../../shared/utils.js";

// ═══════════════════════════════════════
//  数据库初始化
// ═══════════════════════════════════════

function initDB(dataDir: string): Database.Database {
  const dbPath = path.join(dataDir, "tasks.db");
  const db = new Database(dbPath);

  db.pragma("journal_mode = WAL");

  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      status TEXT DEFAULT 'pending',
      priority TEXT DEFAULT 'normal',
      due_date TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    )
  `);

  return db;
}

// ═══════════════════════════════════════
//  工具定义：创建任务
// ═══════════════════════════════════════

export function createTaskCreateTool(dataDir: string): ToolDefinition {
  const db = initDB(dataDir);

  return {
    name: "task_create",
    description: "创建新任务或提醒。可选截止日期。",
    params: [
      { name: "title", type: "string", description: "任务标题", required: true },
      { name: "description", type: "string", description: "任务描述", required: false, default: "" },
      { name: "due_date", type: "string", description: "截止日期（如：明天、周五、2025-06-01）", required: false },
      { name: "priority", type: "string", description: "优先级：low/normal/high/urgent", required: false, default: "normal" },
    ],
    handler: async (params): Promise<ToolResult> => {
      const { title, description = "", due_date, priority = "normal" } = params;
      const now = nowISO();

      try {
        const stmt = db.prepare(`
          INSERT INTO tasks (title, description, priority, due_date, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `);
        const result = stmt.run(title, description, priority, due_date || null, now, now);

        const content = due_date
          ? `✓ 已创建任务「${title}」，截止：${due_date}`
          : `✓ 已创建任务「${title}」`;

        return {
          success: true,
          content,
          data: { id: result.lastInsertRowid, title, due_date, priority },
        };
      } catch (err: any) {
        return { success: false, content: "", error: `创建失败：${err.message}` };
      }
    },
  };
}

// ═══════════════════════════════════════
//  工具定义：列出任务
// ═══════════════════════════════════════

export function createTaskListTool(dataDir: string): ToolDefinition {
  const db = initDB(dataDir);

  return {
    name: "task_list",
    description: "查看任务列表。可按状态筛选。",
    params: [
      { name: "status", type: "string", description: "筛选状态：pending/done/all", required: false, default: "pending" },
      { name: "limit", type: "number", description: "最多显示几条", required: false, default: 10 },
    ],
    handler: async (params): Promise<ToolResult> => {
      const { status = "pending", limit = 10 } = params;

      try {
        let query = "SELECT * FROM tasks";
        const conditions: string[] = [];
        const args: any[] = [];

        if (status !== "all") {
          conditions.push("status = ?");
          args.push(status);
        }

        if (conditions.length > 0) {
          query += " WHERE " + conditions.join(" AND ");
        }

        query += " ORDER BY CASE priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 WHEN 'low' THEN 4 END, created_at DESC";
        query += " LIMIT ?";
        args.push(limit);

        const rows = db.prepare(query).all(...args) as any[];

        if (rows.length === 0) {
          return {
            success: true,
            content: status === "pending" ? "当前没有待办任务。" : "没有找到任务。",
            data: [],
          };
        }

        const lines = [status === "pending" ? "待办任务：\n" : "任务列表：\n"];
        for (const row of rows) {
          const priorityMap: Record<string, string> = { urgent: "🔴", high: "🟡", normal: "⚪", low: "🔵" };
          const priority = priorityMap[row.priority] || "⚪";
          const due = row.due_date ? ` [${row.due_date}]` : "";
          lines.push(`${priority} ${row.id}. ${row.title}${due}`);
        }

        return {
          success: true,
          content: lines.join("\n"),
          data: rows,
        };
      } catch (err: any) {
        return { success: false, content: "", error: `查询失败：${err.message}` };
      }
    },
  };
}

// ═══════════════════════════════════════
//  工具定义：完成任务
// ═══════════════════════════════════════

export function createTaskCompleteTool(dataDir: string): ToolDefinition {
  const db = initDB(dataDir);

  return {
    name: "task_complete",
    description: "标记任务为已完成。输入任务标题关键词或 ID。",
    params: [
      { name: "query", type: "string", description: "任务标题关键词或 ID", required: true },
    ],
    handler: async (params): Promise<ToolResult> => {
      const { query } = params;
      const now = nowISO();

      try {
        // 先尝试按 ID 查找
        let task: any = null;
        const id = Number(query);
        if (!isNaN(id)) {
          task = db.prepare("SELECT * FROM tasks WHERE id = ? AND status = 'pending'").get(id);
        }

        // 按标题模糊匹配
        if (!task) {
          task = db.prepare("SELECT * FROM tasks WHERE title LIKE ? AND status = 'pending' LIMIT 1").get(`%${query}%`);
        }

        if (!task) {
          return {
            success: false,
            content: "",
            error: `未找到包含「${query}」的待办任务`,
          };
        }

        db.prepare("UPDATE tasks SET status = 'done', completed_at = ?, updated_at = ? WHERE id = ?")
          .run(now, now, task.id);

        return {
          success: true,
          content: `✓ 已完成「${task.title}」`,
          data: { id: task.id, title: task.title },
        };
      } catch (err: any) {
        return { success: false, content: "", error: `操作失败：${err.message}` };
      }
    },
  };
}

// ═══════════════════════════════════════
//  工具定义：删除任务
// ═══════════════════════════════════════

export function createTaskDeleteTool(dataDir: string): ToolDefinition {
  const db = initDB(dataDir);

  return {
    name: "task_delete",
    description: "删除任务。输入任务标题关键词或 ID。",
    params: [
      { name: "query", type: "string", description: "任务标题关键词或 ID", required: true },
    ],
    handler: async (params): Promise<ToolResult> => {
      const { query } = params;

      try {
        let task: any = null;
        const id = Number(query);
        if (!isNaN(id)) {
          task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
        }
        if (!task) {
          task = db.prepare("SELECT * FROM tasks WHERE title LIKE ? LIMIT 1").get(`%${query}%`);
        }

        if (!task) {
          return { success: false, content: "", error: `未找到任务「${query}」` };
        }

        db.prepare("DELETE FROM tasks WHERE id = ?").run(task.id);

        return {
          success: true,
          content: `✓ 已删除「${task.title}」`,
          data: { id: task.id },
        };
      } catch (err: any) {
        return { success: false, content: "", error: `删除失败：${err.message}` };
      }
    },
  };
}

/**
 * 获取所有任务管理工具
 */
export function createTaskTools(dataDir: string): ToolDefinition[] {
  return [
    createTaskCreateTool(dataDir),
    createTaskListTool(dataDir),
    createTaskCompleteTool(dataDir),
    createTaskDeleteTool(dataDir),
  ];
}

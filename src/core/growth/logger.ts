/**
 * core/growth/logger.ts — 交互日志器
 *
 * 轻量级 SQLite 日志，记录每次对话的关键指标。
 * 表结构极简，查询用 SQL 聚合，不走 LLM。
 */

import path from "path";
import fs from "fs";
import Database from "better-sqlite3";
import type { InteractionLog } from "./types.js";

// ═══════════════════════════════════════
//  日志器
// ═══════════════════════════════════════

export class InteractionLogger {
  private db: Database.Database;
  private insertStmt: Database.Statement;

  constructor(dataDir: string) {
    const dbPath = path.join(dataDir, "growth.db");
    fs.mkdirSync(dataDir, { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS interactions (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp     TEXT NOT NULL,
        intent        TEXT NOT NULL,
        rhythm        TEXT NOT NULL,
        input_length  INTEGER NOT NULL,
        response_length INTEGER NOT NULL DEFAULT 0,
        tool_used     TEXT,
        decomposition_used INTEGER NOT NULL DEFAULT 0,
        topic_hint    TEXT DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_interactions_timestamp
        ON interactions(timestamp);
      CREATE INDEX IF NOT EXISTS idx_interactions_intent
        ON interactions(intent);
    `);

    this.insertStmt = this.db.prepare(`
      INSERT INTO interactions
        (timestamp, intent, rhythm, input_length, response_length, tool_used, decomposition_used, topic_hint)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
  }

  // ── 记录交互 ──

  log(entry: Omit<InteractionLog, "id">): void {
    this.insertStmt.run(
      entry.timestamp,
      entry.intent,
      entry.rhythm,
      entry.inputLength,
      entry.responseLength,
      entry.toolUsed || null,
      entry.decompositionUsed ? 1 : 0,
      entry.topicHint || "",
    );
  }

  // ── 统计查询 ──

  /** 总交互次数 */
  totalCount(): number {
    const row = this.db.prepare("SELECT COUNT(*) as cnt FROM interactions").get() as any;
    return row?.cnt || 0;
  }

  /** 首次使用时间 */
  firstUseDate(): string | null {
    const row = this.db.prepare("SELECT timestamp FROM interactions ORDER BY id ASC LIMIT 1").get() as any;
    return row?.timestamp || null;
  }

  /** 意图分布 */
  intentDistribution(): Record<string, number> {
    const rows = this.db.prepare(
      "SELECT intent, COUNT(*) as cnt FROM interactions GROUP BY intent"
    ).all() as any[];
    const result: Record<string, number> = {};
    for (const r of rows) result[r.intent] = r.cnt;
    return result;
  }

  /** 节奏分布 */
  rhythmDistribution(): Record<string, number> {
    const rows = this.db.prepare(
      "SELECT rhythm, COUNT(*) as cnt FROM interactions GROUP BY rhythm"
    ).all() as any[];
    const result: Record<string, number> = {};
    for (const r of rows) result[r.rhythm] = r.cnt;
    return result;
  }

  /** 工具使用频率 */
  toolUsage(): Record<string, number> {
    const rows = this.db.prepare(
      "SELECT tool_used, COUNT(*) as cnt FROM interactions WHERE tool_used IS NOT NULL GROUP BY tool_used"
    ).all() as any[];
    const result: Record<string, number> = {};
    for (const r of rows) result[r.tool_used] = r.cnt;
    return result;
  }

  /** 平均输入长度 */
  avgInputLength(): number {
    const row = this.db.prepare("SELECT AVG(input_length) as avg FROM interactions").get() as any;
    return Math.round(row?.avg || 0);
  }

  /** 平均回复长度 */
  avgResponseLength(): number {
    const row = this.db.prepare("SELECT AVG(response_length) as avg FROM interactions").get() as any;
    return Math.round(row?.avg || 0);
  }

  /** 最近 N 次交互 */
  recent(count: number): InteractionLog[] {
    const rows = this.db.prepare(
      "SELECT * FROM interactions ORDER BY id DESC LIMIT ?"
    ).all(count) as any[];
    return rows.map(r => ({
      id: r.id,
      timestamp: r.timestamp,
      intent: r.intent,
      rhythm: r.rhythm,
      inputLength: r.input_length,
      responseLength: r.response_length,
      toolUsed: r.tool_used,
      decompositionUsed: !!r.decomposition_used,
      topicHint: r.topic_hint,
    }));
  }

  /** 思维分解使用次数 */
  decompositionCount(): number {
    const row = this.db.prepare(
      "SELECT COUNT(*) as cnt FROM interactions WHERE decomposition_used = 1"
    ).get() as any;
    return row?.cnt || 0;
  }

  /** 最近 7 天活跃天数 */
  activeDaysLastWeek(): number {
    const row = this.db.prepare(`
      SELECT COUNT(DISTINCT date(timestamp)) as cnt
      FROM interactions
      WHERE timestamp >= datetime('now', '-7 days')
    `).get() as any;
    return row?.cnt || 0;
  }

  /** 每小时分布（用于检测活跃时段） */
  hourlyDistribution(): number[] {
    const rows = this.db.prepare(
      "SELECT CAST(strftime('%H', timestamp) AS INTEGER) as hour, COUNT(*) as cnt FROM interactions GROUP BY hour"
    ).all() as any[];
    const hours = new Array(24).fill(0);
    for (const r of rows) hours[r.hour] = r.cnt;
    return hours;
  }

  /** 输入长度趋势（最近 20 次 vs 之前） */
  inputLengthTrend(): "growing" | "stable" | "shrinking" {
    const recent = this.db.prepare(
      "SELECT AVG(input_length) as avg FROM (SELECT input_length FROM interactions ORDER BY id DESC LIMIT 20)"
    ).get() as any;
    const older = this.db.prepare(
      "SELECT AVG(input_length) as avg FROM (SELECT input_length FROM interactions ORDER BY id DESC LIMIT -1 OFFSET 20)"
    ).get() as any;

    if (!older?.avg || !recent?.avg) return "stable";
    const diff = (recent.avg - older.avg) / older.avg;
    if (diff > 0.15) return "growing";
    if (diff < -0.15) return "shrinking";
    return "stable";
  }

  /** 主题关键词频率 */
  topTopics(limit: number = 10): Array<{ keyword: string; count: number }> {
    const rows = this.db.prepare(
      "SELECT topic_hint, COUNT(*) as cnt FROM interactions WHERE topic_hint != '' GROUP BY topic_hint ORDER BY cnt DESC LIMIT ?"
    ).all(limit) as any[];
    return rows.map(r => ({ keyword: r.topic_hint, count: r.cnt }));
  }

  /** 连续使用天数 */
  consecutiveDays(): number {
    const rows = this.db.prepare(`
      SELECT DISTINCT date(timestamp) as day
      FROM interactions
      ORDER BY day DESC
    `).all() as any[];

    if (rows.length === 0) return 0;

    let count = 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (const row of rows) {
      const expected = new Date(today);
      expected.setDate(expected.getDate() - count);
      const expectedStr = expected.toISOString().slice(0, 10);
      if (row.day === expectedStr) {
        count++;
      } else {
        break;
      }
    }
    return count;
  }

  close(): void {
    this.db.close();
  }
}

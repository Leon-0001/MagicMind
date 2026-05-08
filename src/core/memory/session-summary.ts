/**
 * core/memory/session-summary.ts — 会话摘要管理
 *
 * 每次会话结束后生成摘要，存为 JSON 文件。
 * 记忆编译器从这里读取摘要进行多层编译。
 */

import fs from "fs";
import path from "path";
import type { SessionSummary } from "../../shared/types.js";
import { safeReadFile, nowISO } from "../../shared/utils.js";

export class SessionSummaryManager {
  private dir: string;
  private _cache: Map<string, SessionSummary> = new Map();

  constructor(dataDir: string) {
    this.dir = path.join(dataDir, "sessions");
    fs.mkdirSync(this.dir, { recursive: true });
    this._loadAll();
  }

  private _loadAll() {
    try {
      const files = fs.readdirSync(this.dir).filter(f => f.endsWith(".json"));
      for (const file of files) {
        try {
          const raw = safeReadFile(path.join(this.dir, file));
          if (raw) {
            const summary = JSON.parse(raw) as SessionSummary;
            this._cache.set(summary.sessionId, summary);
          }
        } catch { /* skip corrupted */ }
      }
    } catch { /* dir doesn't exist yet */ }
  }

  /** 保存或更新会话摘要 */
  save(summary: SessionSummary): void {
    this._cache.set(summary.sessionId, summary);
    const filePath = path.join(this.dir, `${summary.sessionId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(summary, null, 2), "utf-8");
  }

  /** 获取指定时间范围内的摘要 */
  getSummariesInRange(from: Date, to: Date): SessionSummary[] {
    const fromMs = from.getTime();
    const toMs = to.getTime();
    return [...this._cache.values()].filter(s => {
      const t = new Date(s.updatedAt).getTime();
      return t >= fromMs && t <= toMs;
    }).sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());
  }

  /** 获取所有摘要（按时间排序） */
  getAll(): SessionSummary[] {
    return [...this._cache.values()].sort(
      (a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()
    );
  }

  /** 按 session ID 获取 */
  get(sessionId: string): SessionSummary | undefined {
    return this._cache.get(sessionId);
  }
}

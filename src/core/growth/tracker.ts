/**
 * core/growth/tracker.ts — 成长追踪器
 *
 * 里程碑检测 + 关系亲密度计算。
 * 基于日志器的统计数据，纯规则判断。
 */

import path from "path";
import fs from "fs";
import Database from "better-sqlite3";
import type {
  BehaviorPattern,
  Milestone,
  MilestoneKind,
  RapportLevel,
} from "./types.js";
import type { InteractionLogger } from "./logger.js";

// ═══════════════════════════════════════
//  关系亲密度等级阈值
// ═══════════════════════════════════════

const RAPPORT_THRESHOLDS: Array<{ level: RapportLevel; minInteractions: number; minDays: number }> = [
  { level: "partner",    minInteractions: 100, minDays: 14 },
  { level: "trusted",    minInteractions: 50,  minDays: 7 },
  { level: "familiar",   minInteractions: 20,  minDays: 3 },
  { level: "acquainted", minInteractions: 5,   minDays: 1 },
  { level: "stranger",   minInteractions: 0,   minDays: 0 },
];

// ═══════════════════════════════════════
//  追踪器
// ═══════════════════════════════════════

export class GrowthTracker {
  private db: Database.Database;

  constructor(dataDir: string) {
    const dbPath = path.join(dataDir, "growth.db");
    fs.mkdirSync(dataDir, { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS milestones (
        kind        TEXT PRIMARY KEY,
        reached_at  TEXT NOT NULL,
        description TEXT NOT NULL
      );
    `);
  }

  // ── 里程碑检测 ──

  /**
   * 检查是否有新里程碑达成。
   * 返回新达成的里程碑列表（已达成的不会重复返回）。
   */
  checkMilestones(logger: InteractionLogger, pattern: BehaviorPattern): Milestone[] {
    const newMilestones: Milestone[] = [];
    const total = pattern.totalInteractions;
    const now = new Date().toISOString();

    const checks: Array<{ kind: MilestoneKind; condition: boolean; desc: string }> = [
      {
        kind: "first_use",
        condition: total >= 1,
        desc: "第一次使用 MagicMind，开始了一段新的思维伙伴关系",
      },
      {
        kind: "first_decomposition",
        condition: logger.decompositionCount() >= 1,
        desc: "第一次使用思维分解，学会了用框架思考问题",
      },
      {
        kind: "first_tool",
        condition: Object.keys(pattern.toolUsage).length >= 1,
        desc: "第一次使用工具，扩展了 AI 的能力边界",
      },
      {
        kind: "explorer",
        condition: Object.keys(pattern.toolUsage).length >= 3,
        desc: "探索者：使用了 3 种以上不同工具",
      },
      {
        kind: "thinker",
        condition: logger.decompositionCount() >= 5,
        desc: "思考者：使用了 5 次以上思维分解",
      },
      {
        kind: "regular",
        condition: logger.consecutiveDays() >= 3,
        desc: "常客：连续 3 天使用 MagicMind",
      },
      {
        kind: "power_user",
        condition: total >= 50,
        desc: "资深用户：总交互超过 50 次",
      },
      {
        kind: "partner",
        condition: total >= 100,
        desc: "思维伙伴：总交互超过 100 次，我们已经很了解彼此了",
      },
    ];

    const insertMilestone = this.db.prepare(
      "INSERT OR IGNORE INTO milestones (kind, reached_at, description) VALUES (?, ?, ?)"
    );

    for (const check of checks) {
      if (!check.condition) continue;

      // 检查是否已记录
      const existing = this.db.prepare(
        "SELECT kind FROM milestones WHERE kind = ?"
      ).get(check.kind);

      if (!existing) {
        insertMilestone.run(check.kind, now, check.desc);
        newMilestones.push({
          kind: check.kind,
          reachedAt: now,
          description: check.desc,
        });
      }
    }

    return newMilestones;
  }

  // ── 关系亲密度 ──

  calculateRapport(logger: InteractionLogger): {
    level: RapportLevel;
    progress: number;
  } {
    const total = logger.totalCount();
    const firstDate = logger.firstUseDate();
    if (!firstDate) return { level: "stranger", progress: 0 };

    const daysSinceFirst = Math.max(
      1,
      Math.floor((Date.now() - new Date(firstDate).getTime()) / 86400000)
    );

    for (const threshold of RAPPORT_THRESHOLDS) {
      if (total >= threshold.minInteractions && daysSinceFirst >= threshold.minDays) {
        // 找到下一个等级，计算当前等级内的进度
        const currentIdx = RAPPORT_THRESHOLDS.indexOf(threshold);
        const prevThreshold = RAPPORT_THRESHOLDS[currentIdx - 1];

        let progress = 100;
        if (prevThreshold) {
          const interactionProgress = prevThreshold.minInteractions > 0
            ? (total - threshold.minInteractions) / (prevThreshold.minInteractions - threshold.minInteractions) * 100
            : 100;
          const dayProgress = prevThreshold.minDays > 0
            ? (daysSinceFirst - threshold.minDays) / (prevThreshold.minDays - threshold.minDays) * 100
            : 100;
          progress = Math.min(100, Math.round((interactionProgress + dayProgress) / 2));
        }

        return { level: threshold.level, progress: Math.max(0, progress) };
      }
    }

    return { level: "stranger", progress: 0 };
  }

  // ── 获取所有已达成里程碑 ──

  getAllMilestones(): Milestone[] {
    const rows = this.db.prepare(
      "SELECT kind, reached_at, description FROM milestones ORDER BY reached_at ASC"
    ).all() as any[];

    return rows.map(r => ({
      kind: r.kind,
      reachedAt: r.reached_at,
      description: r.description,
    }));
  }

  close(): void {
    this.db.close();
  }
}

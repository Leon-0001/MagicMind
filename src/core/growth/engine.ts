/**
 * core/growth/engine.ts — 增长引擎入口
 *
 * 编排日志器、检测器、追踪器，提供统一的对外接口。
 */

import { InteractionLogger } from "./logger.js";
import { detectPattern, deriveStyleHints } from "./detector.js";
import { GrowthTracker } from "./tracker.js";
import type {
  GrowthReport,
  InteractionLog,
  Milestone,
  StyleHints,
} from "./types.js";
import { nowISO } from "../../shared/utils.js";

export class GrowthEngine {
  readonly logger: InteractionLogger;
  readonly tracker: GrowthTracker;

  constructor(dataDir: string) {
    this.logger = new InteractionLogger(dataDir);
    this.tracker = new GrowthTracker(dataDir);
  }

  // ── 记录一次交互 ──

  log(entry: Omit<InteractionLog, "id">): Milestone[] {
    this.logger.log(entry);

    // 每次交互后检查里程碑（轻量，SQL 查询）
    const pattern = detectPattern(this.logger);
    return this.tracker.checkMilestones(this.logger, pattern);
  }

  // ── 获取风格提示（供响应策略使用） ──

  getStyleHints(): StyleHints | null {
    const total = this.logger.totalCount();
    if (total < 3) return null; // 交互太少，不调整风格

    const pattern = detectPattern(this.logger);
    return deriveStyleHints(pattern);
  }

  // ── 生成成长报告 ──

  getReport(): GrowthReport {
    const pattern = detectPattern(this.logger);
    const styleHints = deriveStyleHints(pattern);
    const milestones = this.tracker.getAllMilestones();
    const rapport = this.tracker.calculateRapport(this.logger);

    const firstDate = this.logger.firstUseDate();
    const daysSinceFirst = firstDate
      ? Math.max(1, Math.floor((Date.now() - new Date(firstDate).getTime()) / 86400000))
      : 0;

    return {
      totalInteractions: pattern.totalInteractions,
      firstUseDate: firstDate || nowISO(),
      daysSinceFirstUse: daysSinceFirst,
      rapport: rapport.level,
      rapportProgress: rapport.progress,
      pattern,
      milestones,
      styleHints,
    };
  }

  // ── 关系亲密度描述 ──

  rapportDescription(level: string): string {
    const descriptions: Record<string, string> = {
      stranger: "刚认识，互相了解的起点",
      acquainted: "开始熟悉你的习惯和偏好",
      familiar: "了解你的风格，能更好地配合你",
      trusted: "深入了解，像一个可信赖的伙伴",
      partner: "高度默契的思维伙伴",
    };
    return descriptions[level] || level;
  }

  close(): void {
    this.logger.close();
    this.tracker.close();
  }
}

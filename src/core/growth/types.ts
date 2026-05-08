/**
 * core/growth/types.ts — 增长引擎类型定义
 *
 * 增长引擎的核心理念：
 *   用户和 AI 的关系会随时间深化，AI 应该能感知这种变化。
 *   不是冷冰冰的"用户画像"，而是像朋友一样逐渐了解彼此。
 */

// ═══════════════════════════════════════
//  交互日志
// ═══════════════════════════════════════

/** 单次交互记录 */
export interface InteractionLog {
  id: number;
  timestamp: string;          // ISO 时间戳
  intent: string;             // 意图类型
  rhythm: string;             // 节奏模式
  inputLength: number;        // 用户输入长度
  responseLength: number;     // AI 回复长度
  toolUsed: string | null;    // 使用的工具名
  decompositionUsed: boolean; // 是否触发了思维分解
  topicHint: string;          // 主题关键词（从输入中提取的前 20 字）
}

// ═══════════════════════════════════════
//  检测到的行为模式
// ═══════════════════════════════════════

/** 行为模式快照 */
export interface BehaviorPattern {
  detectedAt: string;
  totalInteractions: number;

  // 意图分布
  intentDistribution: Record<string, number>;

  // 节奏偏好
  rhythmPreference: Record<string, number>;

  // 活跃时段（24 小时制，0-23）
  activeHours: number[];

  // 对话长度趋势
  avgInputLength: number;
  avgResponseLength: number;
  inputLengthTrend: "growing" | "stable" | "shrinking";

  // 工具使用频率
  toolUsage: Record<string, number>;

  // 主题聚类（简单的关键词频率）
  topTopics: Array<{ keyword: string; count: number }>;

  // 思维分解使用率
  decompositionRate: number;

  // 最近 7 天活跃天数
  activeDaysLastWeek: number;
}

// ═══════════════════════════════════════
//  成长追踪
// ═══════════════════════════════════════

/** 里程碑类型 */
export type MilestoneKind =
  | "first_use"           // 第一次使用
  | "first_decomposition" // 第一次使用思维分解
  | "first_tool"          // 第一次使用工具
  | "explorer"            // 使用了 3 种以上不同工具
  | "thinker"             // 使用了 5 次以上思维分解
  | "regular"             // 连续 3 天使用
  | "power_user"          // 总交互超过 50 次
  | "partner"             // 总交互超过 100 次
  | string;               // 可扩展

/** 单条里程碑 */
export interface Milestone {
  kind: MilestoneKind;
  reachedAt: string;
  description: string;
}

/** 关系亲密度等级 */
export type RapportLevel =
  | "stranger"   // 陌生人：刚认识
  | "acquainted" // 熟悉：开始了解习惯
  | "familiar"   // 熟悉：知道偏好和风格
  | "trusted"    // 信任：深入了解
  | "partner";   // 伙伴：高度默契

/** 成长报告 */
export interface GrowthReport {
  // 基础统计
  totalInteractions: number;
  firstUseDate: string;
  daysSinceFirstUse: number;

  // 关系亲密度
  rapport: RapportLevel;
  rapportProgress: number; // 0-100，当前等级内的进度百分比

  // 行为模式
  pattern: BehaviorPattern;

  // 已达成里程碑
  milestones: Milestone[];

  // 风格建议（给响应优化用的）
  styleHints: StyleHints;
}

/** 风格提示（基于行为模式生成，影响响应方式） */
export interface StyleHints {
  preferredResponseLength: "brief" | "standard" | "detailed";
  preferredTone: "direct" | "warm" | "analytical" | "balanced";
  wantsFramework: boolean;      // 用户是否经常使用思维分解（喜欢结构化思考）
  prefersQuickAction: boolean;  // 用户是否经常用 fast 节奏（喜欢快速执行）
  topicFocus: string[];         // 用户近期关注的主要话题
}

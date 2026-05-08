/**
 * core/growth/detector.ts — 行为模式检测器
 *
 * 纯规则 + SQL 聚合，零 token 消耗。
 * 从日志器的统计数据中提取行为模式。
 */

import type { BehaviorPattern, StyleHints } from "./types.js";
import type { InteractionLogger } from "./logger.js";

// ═══════════════════════════════════════
//  模式检测
// ═══════════════════════════════════════

export function detectPattern(logger: InteractionLogger): BehaviorPattern {
  const hours = logger.hourlyDistribution();
  const activeHours: number[] = [];
  const maxHour = Math.max(...hours, 1);
  for (let i = 0; i < 24; i++) {
    if (hours[i] >= maxHour * 0.3) activeHours.push(i);
  }

  return {
    detectedAt: new Date().toISOString(),
    totalInteractions: logger.totalCount(),
    intentDistribution: logger.intentDistribution(),
    rhythmPreference: logger.rhythmDistribution(),
    activeHours,
    avgInputLength: logger.avgInputLength(),
    avgResponseLength: logger.avgResponseLength(),
    inputLengthTrend: logger.inputLengthTrend(),
    toolUsage: logger.toolUsage(),
    topTopics: logger.topTopics(10),
    decompositionRate: logger.totalCount() > 0
      ? logger.decompositionCount() / logger.totalCount()
      : 0,
    activeDaysLastWeek: logger.activeDaysLastWeek(),
  };
}

// ═══════════════════════════════════════
//  风格提示生成
// ═══════════════════════════════════════

/**
 * 从行为模式中推导风格提示。
 * 这些提示会影响后续的响应方式。
 */
export function deriveStyleHints(pattern: BehaviorPattern): StyleHints {
  // 响应长度偏好：看用户输入长度
  let preferredResponseLength: StyleHints["preferredResponseLength"] = "standard";
  if (pattern.avgInputLength < 15) {
    preferredResponseLength = "brief";  // 短输入 → 喜欢简洁
  } else if (pattern.avgInputLength > 80) {
    preferredResponseLength = "detailed"; // 长输入 → 喜欢详细
  }

  // 语气偏好：看节奏分布
  const rhythm = pattern.rhythmPreference;
  const companionCount = rhythm["companion"] || 0;
  const fastCount = rhythm["fast"] || 0;
  const slowCount = rhythm["slow"] || 0;
  const total = Object.values(rhythm).reduce((s, v) => s + v, 0) || 1;

  let preferredTone: StyleHints["preferredTone"] = "balanced";
  if (companionCount / total > 0.3) {
    preferredTone = "warm";
  } else if (fastCount / total > 0.5) {
    preferredTone = "direct";
  } else if (slowCount / total > 0.3) {
    preferredTone = "analytical";
  }

  // 是否喜欢框架化思考
  const wantsFramework = pattern.decompositionRate > 0.15;

  // 是否偏好快速执行
  const prefersQuickAction = fastCount / total > 0.4;

  // 近期关注话题
  const topicFocus = pattern.topTopics.slice(0, 5).map(t => t.keyword);

  return {
    preferredResponseLength,
    preferredTone,
    wantsFramework,
    prefersQuickAction,
    topicFocus,
  };
}

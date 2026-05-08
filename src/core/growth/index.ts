/**
 * core/growth/index.ts — 增长引擎统一导出
 */

export { GrowthEngine } from "./engine.js";
export { InteractionLogger } from "./logger.js";
export { detectPattern, deriveStyleHints } from "./detector.js";
export { GrowthTracker } from "./tracker.js";

export type {
  InteractionLog,
  BehaviorPattern,
  StyleHints,
  Milestone,
  MilestoneKind,
  RapportLevel,
  GrowthReport,
} from "./types.js";

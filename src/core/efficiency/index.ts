/**
 * core/efficiency/index.ts — Token 效率模块统一导出
 */

export {
  analyzeResponseStrategy,
  compressContext,
  resolveModel,
  buildLeveledPrompt,
  estimateTokens,
} from "./optimizer.js";

export type {
  ResponseStrategy,
  CompressedMessage,
  CompressionResult,
  TokenUsage,
  DetailLevel,
  ModelAlias,
  PromptLevel,
  PromptBuild,
} from "./optimizer.js";

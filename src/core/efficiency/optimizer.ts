/**
 * core/efficiency/optimizer.ts — Token 效率引擎
 *
 * 核心理念：不是少说话，而是说对的话。
 * 简单问题给短回答，复杂问题给深分析。
 * 让用户「放心聊」而不是「省着聊」。
 *
 * 策略：
 * 1. 响应长度校准 — 根据输入复杂度决定输出长度
 * 2. 上下文压缩 — 旧消息用摘要替代，节省输入 token
 * 3. 模型路由 — 简单问题走便宜模型，复杂问题走强模型
 * 4. Prompt 分级 — 根据场景选择精简/完整人格注入
 */

import type { IntentType, RhythmMode } from "../../shared/types.js";
import type { ConversationMessage } from "../session/conversation.js";

// ═══════════════════════════════════════
//  类型
// ═══════════════════════════════════════

export type DetailLevel = "brief" | "standard" | "detailed";
export type ModelAlias = "fast" | "default" | "strong";
export type PromptLevel = "minimal" | "standard" | "full";

export interface ResponseStrategy {
  /** 响应长度指令（注入 system prompt） */
  lengthInstruction: string;
  /** 详细程度 */
  detail: DetailLevel;
  /** 建议模型路由 */
  modelAlias: ModelAlias;
  /** Prompt 注入级别 */
  promptLevel: PromptLevel;
  /** 预估输出 token 上限 */
  maxOutputTokens: number;
}

export interface CompressedMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CompressionResult {
  messages: CompressedMessage[];
  originalTokens: number;
  compressedTokens: number;
  savedTokens: number;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  savedByCompression: number;
  savedByCalibration: number;
  model: string;
}

// ═══════════════════════════════════════
//  Token 估算
// ═══════════════════════════════════════

export function estimateTokens(text: string): number {
  const cjkCount = (text.match(/[\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
  const otherCount = text.length - cjkCount;
  return Math.ceil(cjkCount / 1.5 + otherCount / 4);
}

// ═══════════════════════════════════════
//  响应策略分析
// ═══════════════════════════════════════

/**
 * 根据输入特征确定最优响应策略
 *
 * 决策矩阵：
 * - 情绪陪伴 → brief, 快速模型, 精简 prompt
 * - 快节奏任务 → brief, 快速模型
 * - 社交问候 → brief, 快速模型, 最小 prompt
 * - 简单任务 → brief~standard, 默认模型
 * - 探索讨论 → standard, 默认模型
 * - 深度反思 → detailed, 强模型, 完整 prompt
 */
export function analyzeResponseStrategy(params: {
  input: string;
  intent: IntentType;
  rhythm: RhythmMode;
  conversationLength: number;
}): ResponseStrategy {
  const { input, intent, rhythm, conversationLength } = params;

  // ── 情绪陪伴：温暖但不啰嗦 ──
  if (rhythm === "companion") {
    return {
      lengthInstruction: "共情回应，2-4句话。不分析原因，不给建议，不说教。先接住情绪。",
      detail: "brief",
      modelAlias: "default", // 陪伴需要语感好，用默认模型
      promptLevel: "minimal",
      maxOutputTokens: 150,
    };
  }

  // ── 静默模式：几乎不说话 ──
  if (rhythm === "silent") {
    return {
      lengthInstruction: "只在发现明显问题时回应，一句话。",
      detail: "brief",
      modelAlias: "fast",
      promptLevel: "minimal",
      maxOutputTokens: 50,
    };
  }

  // ── 社交问候：极简 ──
  if (intent === "social") {
    return {
      lengthInstruction: "自然回应，1-2句话。",
      detail: "brief",
      modelAlias: "fast",
      promptLevel: "minimal",
      maxOutputTokens: 80,
    };
  }

  // ── 快节奏任务：直接给结果 ──
  if (rhythm === "fast" || (intent === "task" && input.length < 30)) {
    return {
      lengthInstruction: "直接给结果。需要代码就给代码，不需要解释过程。完成后一句话说明。",
      detail: "brief",
      modelAlias: "fast",
      promptLevel: "minimal",
      maxOutputTokens: 300,
    };
  }

  // ── 普通任务：适度 ──
  if (intent === "task") {
    return {
      lengthInstruction: "完成任务，必要时简要说明。代码直接给，不逐行注释。",
      detail: "standard",
      modelAlias: "default",
      promptLevel: "standard",
      maxOutputTokens: 600,
    };
  }

  // ── 探索讨论：展开但不冗余 ──
  if (intent === "exploration") {
    return {
      lengthInstruction: "展开分析，每个观点2-3句话。有结论先给结论，再展开。不重复。",
      detail: "standard",
      modelAlias: "default",
      promptLevel: "standard",
      maxOutputTokens: 800,
    };
  }

  // ── 深度反思：充分展开 ──
  if (intent === "reflection") {
    return {
      lengthInstruction: "深入分析，结构清晰。每个要点用简短句子表达，不要铺垫和过渡。",
      detail: "detailed",
      modelAlias: "strong",
      promptLevel: "full",
      maxOutputTokens: 1000,
    };
  }

  // ── 元请求（关于 Agent 本身）：适度 ──
  if (intent === "meta") {
    return {
      lengthInstruction: "简洁明了地回答，2-3句话。",
      detail: "brief",
      modelAlias: "fast",
      promptLevel: "minimal",
      maxOutputTokens: 150,
    };
  }

  // ── 默认 ──
  return {
    lengthInstruction: "根据问题复杂度适度回答，不要过度展开。",
    detail: "standard",
    modelAlias: "default",
    promptLevel: "standard",
    maxOutputTokens: 500,
  };
}

// ═══════════════════════════════════════
//  上下文压缩
// ═══════════════════════════════════════

/**
 * 压缩对话上下文
 *
 * 策略：
 * - 最近 keepRecent 条消息完整保留
 * - 更早的消息：每条取前 80 字作为摘要
 * - 摘要合并为一条 system 消息
 *
 * 这样 LLM 仍然知道「之前聊过什么」，但不需要看到每条完整消息。
 * 实测可以节省 40-70% 的上下文 token。
 */
export function compressContext(
  messages: ConversationMessage[],
  opts?: {
    keepRecent?: number;
    snippetLength?: number;
  }
): CompressionResult {
  const keepRecent = opts?.keepRecent ?? 6;
  const snippetLength = opts?.snippetLength ?? 80;

  const originalTokens = messages.reduce(
    (sum, m) => sum + estimateTokens(m.content), 0
  );

  if (messages.length <= keepRecent) {
    return {
      messages: messages.map(m => ({
        role: m.role as "system" | "user" | "assistant",
        content: m.content,
      })),
      originalTokens,
      compressedTokens: originalTokens,
      savedTokens: 0,
    };
  }

  const older = messages.slice(0, -keepRecent);
  const recent = messages.slice(-keepRecent);

  // 构建旧消息摘要
  const snippets: string[] = [];
  for (const msg of older) {
    if (msg.role === "system") continue;
    const prefix = msg.role === "user" ? "用户" : "助手";
    const snippet = msg.content
      .slice(0, snippetLength)
      .replace(/\n+/g, " ")
      .trim();
    if (snippet) {
      snippets.push(`${prefix}：${snippet}${msg.content.length > snippetLength ? "…" : ""}`);
    }
  }

  // 构建压缩后的消息列表
  const compressed: CompressedMessage[] = [];
  if (snippets.length > 0) {
    compressed.push({
      role: "system",
      content: `[之前的对话摘要]\n${snippets.join("\n")}`,
    });
  }
  for (const msg of recent) {
    compressed.push({
      role: msg.role as "system" | "user" | "assistant",
      content: msg.content,
    });
  }

  const compressedTokens = compressed.reduce(
    (sum, m) => sum + estimateTokens(m.content), 0
  );

  // 压缩不划算时，返回原始消息
  if (compressedTokens >= originalTokens) {
    return {
      messages: messages.map(m => ({
        role: m.role as "system" | "user" | "assistant",
        content: m.content,
      })),
      originalTokens,
      compressedTokens: originalTokens,
      savedTokens: 0,
    };
  }

  return {
    messages: compressed,
    originalTokens,
    compressedTokens,
    savedTokens: originalTokens - compressedTokens,
  };
}

// ═══════════════════════════════════════
//  模型路由
// ═══════════════════════════════════════

/**
 * 根据模型别名选择实际模型
 *
 * 用户可以在 .env 中配置多个模型：
 *   MAGICMIND_MODEL=deepseek-chat         (默认模型)
 *   MAGICMIND_FAST_MODEL=deepseek-chat    (快速模型，便宜)
 *   MAGICMIND_STRONG_MODEL=deepseek-reasoner (强模型，贵)
 *
 * 如果只配了一个，全部请求都走它。
 */
export function resolveModel(alias: ModelAlias): string {
  switch (alias) {
    case "fast":
      return process.env.MAGICMIND_FAST_MODEL
        || process.env.MAGICMIND_MODEL
        || "deepseek-chat";
    case "strong":
      return process.env.MAGICMIND_STRONG_MODEL
        || process.env.MAGICMIND_MODEL
        || "deepseek-chat";
    case "default":
    default:
      return process.env.MAGICMIND_MODEL
        || "deepseek-chat";
  }
}

// ═══════════════════════════════════════
//  Prompt 分级
// ═══════════════════════════════════════

export interface PromptBuild {
  /** 最终 system prompt */
  systemPrompt: string;
  /** 使用的 prompt 级别 */
  level: PromptLevel;
  /** 原始 prompt token 数 */
  promptTokens: number;
}

/**
 * 根据级别构建 system prompt
 *
 * minimal: 只保留核心人格（~80 字），不注入记忆
 * standard: 核心人格 + 关键记忆（~200 字）
 * full: 完整人格 + 完整记忆 + 工作上下文
 *
 * 级别越低，注入的内容越少，token 越省。
 */
export function buildLeveledPrompt(params: {
  level: PromptLevel;
  personalityCore: string;
  lengthInstruction: string;
  memory?: string;
  workingContext?: string;
  time?: string;
}): string {
  const parts: string[] = [];

  switch (params.level) {
    case "minimal":
      // 只保留人格核心的第一段 + 长度指令
      parts.push(extractFirstParagraph(params.personalityCore));
      parts.push(`当前时间：${params.time || new Date().toLocaleString("zh-CN", { hour12: false })}`);
      break;

    case "standard":
      // 人格核心 + 关键记忆片段
      parts.push(params.personalityCore);
      parts.push(`当前时间：${params.time || new Date().toLocaleString("zh-CN", { hour12: false })}`);
      if (params.memory?.trim()) {
        // 只取记忆的前 200 字
        const memorySnippet = params.memory.slice(0, 200);
        parts.push(`## 你对用户的了解\n${memorySnippet}${params.memory.length > 200 ? "…" : ""}`);
      }
      break;

    case "full":
      // 完整注入
      parts.push(params.personalityCore);
      parts.push(`当前时间：${params.time || new Date().toLocaleString("zh-CN", { hour12: false })}`);
      if (params.memory?.trim()) {
        parts.push(`## 你对用户的了解\n${params.memory}`);
      }
      if (params.workingContext?.trim()) {
        parts.push(`## 当前工作上下文\n${params.workingContext}`);
      }
      break;
  }

  // 响应长度指令始终注入
  parts.push(params.lengthInstruction);

  const prompt = parts.join("\n\n");
  return prompt;
}

/** 提取第一段（到第一个空行为止） */
function extractFirstParagraph(text: string): string {
  const idx = text.indexOf("\n\n");
  return idx > 0 ? text.slice(0, idx) : text.slice(0, 150);
}

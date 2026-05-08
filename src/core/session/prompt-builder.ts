/**
 * core/session/prompt-builder.ts — System Prompt 构建器
 *
 * 把记忆、人格、上下文、交互节奏组装成一个连贯的 system prompt。
 * 这是 Agent「灵魂」的具象化——不同的组装方式会产生不同的气质。
 */

import type { AssembledMemory, ContextWeights, RhythmMode } from "../../shared/types.js";
import type { PersonalityProfile } from "../../identity/personality.js";

export interface PromptBuildOpts {
  /** 人格模板 */
  personality: PersonalityProfile;
  /** 记忆（四层组装） */
  memory?: AssembledMemory;
  /** 工作上下文（当前项目、任务） */
  workingContext?: string;
  /** 当前节奏模式 */
  rhythm?: RhythmMode;
  /** 用户名 */
  userName?: string;
  /** 当前时间 */
  time?: string;
  /** 额外指令（来自思维引擎等） */
  extraInstructions?: string;
}

/**
 * 构建 system prompt
 *
 * 结构：
 * 1. 人格核心（始终在最前面，定义 Agent 的基本气质）
 * 2. 记忆（用户画像 + 近期上下文）
 * 3. 工作上下文
 * 4. 节奏指令（根据当前模式调整行为）
 * 5. 额外指令
 */
export function buildSystemPrompt(opts: PromptBuildOpts): string {
  const parts: string[] = [];

  // ── 1. 人格核心 ──
  parts.push(opts.personality.core);

  // ── 2. 时间感知 ──
  const time = opts.time || new Date().toLocaleString("zh-CN", { hour12: false });
  parts.push(`当前时间：${time}`);

  // ── 3. 用户名 ──
  if (opts.userName) {
    parts.push(`你正在和 ${opts.userName} 对话。`);
  }

  // ── 4. 记忆 ──
  if (opts.memory?.raw && opts.memory.raw.trim()) {
    parts.push(`## 你对用户的了解\n\n${opts.memory.raw}`);
  }

  // ── 5. 工作上下文 ──
  if (opts.workingContext?.trim()) {
    parts.push(`## 当前工作上下文\n\n${opts.workingContext}`);
  }

  // ── 6. 节奏指令 ──
  const rhythmInstruction = getRhythmInstruction(opts.rhythm || "normal");
  if (rhythmInstruction) {
    parts.push(rhythmInstruction);
  }

  // ── 7. 额外指令 ──
  if (opts.extraInstructions?.trim()) {
    parts.push(opts.extraInstructions);
  }

  return parts.join("\n\n");
}

/**
 * 获取节奏指令
 *
 * 不同节奏模式下，Agent 的行为会微妙地变化
 */
function getRhythmInstruction(mode: RhythmMode): string {
  switch (mode) {
    case "fast":
      return `## 当前节奏：快速模式
用户正在执行任务中。保持简洁，直接给结果，不要多余的解释。能一步完成的不要分两步。`;

    case "slow":
      return `## 当前节奏：慢思考模式
用户在探索一个想法或问题。不要急着给答案，先帮用户理清思路。可以提问、拆解、展示不同角度。多用「你觉得呢？」「你考虑过……吗？」`;

    case "silent":
      return `## 当前节奏：静默模式
用户正在专注工作。除非发现明显问题，否则不要主动说话。如果需要回应，保持极简。`;

    case "companion":
      return `## 当前节奏：陪伴模式
用户可能情绪低落或需要倾嘘。不要分析原因、不要给建议、不要催促。先共情，再倾听。语气温暖但不刻意。少问问题，多给空间。`;

    case "normal":
    default:
      return "";
  }
}

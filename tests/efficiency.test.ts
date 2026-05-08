/**
 * tests/efficiency.test.ts — 效率引擎测试
 *
 * 验证响应策略分析、上下文压缩、Prompt 分级。
 */

import { describe, it, expect } from "vitest";
import {
  analyzeResponseStrategy,
  compressContext,
  buildLeveledPrompt,
} from "../src/core/efficiency/optimizer.js";
import type { ConversationMessage } from "../src/core/session/conversation.js";

// ── analyzeResponseStrategy ──

describe("analyzeResponseStrategy", () => {

  it("简单任务 → minimal prompt + fast 模型", () => {
    const strategy = analyzeResponseStrategy({
      input: "帮我写个排序函数",
      intent: "task",
      rhythm: "fast",
      conversationLength: 0,
    });
    expect(strategy.promptLevel).toBe("minimal");
    expect(strategy.modelAlias).toBe("fast");
  });

  it("模糊探索 → standard prompt + default 模型", () => {
    const strategy = analyzeResponseStrategy({
      input: "我想开一家咖啡店",
      intent: "exploration",
      rhythm: "slow",
      conversationLength: 0,
    });
    // exploration + slow → 需要较长思考但不是最深层分析
    expect(strategy.promptLevel).toBe("standard");
    expect(strategy.maxOutputTokens).toBeGreaterThanOrEqual(500);
  });

  it("情感陪伴 → 简短温暖回复", () => {
    const strategy = analyzeResponseStrategy({
      input: "今天好累啊",
      intent: "emotional",
      rhythm: "companion",
      conversationLength: 0,
    });
    // companion → brief detail + default model + minimal prompt + ≤150 token
    expect(strategy.detail).toBe("brief");
    expect(strategy.promptLevel).toBe("minimal");
    expect(strategy.maxOutputTokens).toBeLessThanOrEqual(200);
  });

  it("长对话 → 限制输出长度", () => {
    const strategy = analyzeResponseStrategy({
      input: "继续聊",
      intent: "task",
      rhythm: "normal",
      conversationLength: 50,
    });
    expect(strategy.maxOutputTokens).toBeLessThanOrEqual(800);
  });
});

// ── compressContext ──

describe("compressContext", () => {

  it("短对话不压缩", () => {
    const messages: ConversationMessage[] = [
      { role: "user", content: "你好", timestamp: Date.now() } as any,
      { role: "assistant", content: "你好！", timestamp: Date.now() } as any,
    ];
    const result = compressContext(messages, { keepRecent: 6 });
    expect(result.savedTokens).toBe(0);
    expect(result.messages.length).toBe(2);
  });

  it("长对话压缩旧消息", () => {
    const messages: ConversationMessage[] = [];
    for (let i = 0; i < 20; i++) {
      messages.push({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `这是第 ${i} 条消息，包含一些内容用于测试压缩功能。`,
        timestamp: Date.now() + i * 1000,
      } as any);
    }
    const result = compressContext(messages, { keepRecent: 6, snippetLength: 20 });
    expect(result.savedTokens).toBeGreaterThan(0);
    expect(result.messages.length).toBeLessThan(20);
  });
});

// ── buildLeveledPrompt ──

describe("buildLeveledPrompt", () => {

  it("minimal → 短 prompt", () => {
    const prompt = buildLeveledPrompt({
      level: "minimal",
      personalityCore: "友好的 AI 助手",
      lengthInstruction: "简洁回答",
    });
    expect(prompt.length).toBeLessThan(300);
    expect(prompt).toContain("简洁");
  });

  it("standard → 中等 prompt", () => {
    const prompt = buildLeveledPrompt({
      level: "standard",
      personalityCore: "友好的 AI 助手",
      lengthInstruction: "正常回答",
    });
    expect(prompt).toContain("友好的 AI 助手");
  });

  it("full → 完整 prompt（含记忆）", () => {
    const prompt = buildLeveledPrompt({
      level: "full",
      personalityCore: "友好的 AI 助手",
      lengthInstruction: "详细回答",
      memory: "用户喜欢喝咖啡",
    });
    expect(prompt).toContain("友好的 AI 助手");
    expect(prompt).toContain("用户喜欢喝咖啡");
    expect(prompt).toContain("详细");
  });
});

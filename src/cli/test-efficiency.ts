/**
 * test-efficiency.ts — 验证 Token 效率引擎
 */

import {
  analyzeResponseStrategy,
  compressContext,
  resolveModel,
  buildLeveledPrompt,
  estimateTokens,
} from "../core/efficiency/optimizer.js";
import type { IntentType, RhythmMode } from "../shared/types.js";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[90m",
  green: "\x1b[32m",
  cyan: "\x1b[36m",
  yellow: "\x1b[33m",
  bold: "\x1b[1m",
};

async function main() {
  console.log(`${C.cyan}=== Token 效率引擎测试 ===${C.reset}\n`);

  // ── 1. 响应策略分析 ──
  console.log(`${C.bold}[1/4] 响应策略分析${C.reset}`);
  const cases: Array<{ input: string; intent: IntentType; rhythm: RhythmMode; expect: string }> = [
    { input: "你好", intent: "social", rhythm: "normal", expect: "brief" },
    { input: "帮我写个函数", intent: "task", rhythm: "fast", expect: "brief" },
    { input: "今天好累", intent: "emotional", rhythm: "companion", expect: "brief" },
    { input: "你觉得微服务怎么样", intent: "exploration", rhythm: "slow", expect: "standard" },
    { input: "我想开一家咖啡店", intent: "exploration", rhythm: "normal", expect: "standard" },
  ];

  for (const c of cases) {
    const s = analyzeResponseStrategy({
      input: c.input, intent: c.intent, rhythm: c.rhythm, conversationLength: 5,
    });
    const ok = s.detail === c.expect ? `${C.green}✓${C.reset}` : `✗ (got ${s.detail})`;
    console.log(`  ${ok} 「${c.input}」→ ${s.detail} | 模型: ${s.modelAlias} | Prompt: ${s.promptLevel} | 上限: ${s.maxOutputTokens} token`);
    console.log(`       指令：${s.lengthInstruction}`);
  }

  // ── 2. 上下文压缩 ──
  console.log(`\n${C.bold}[2/4] 上下文压缩${C.reset}`);
  const messages = [
    { role: "user" as const, content: "我想做一个技能交换平台，让大学生可以互相教对方技能", timestamp: "" },
    { role: "assistant" as const, content: "这是一个有趣的想法。你考虑过交换模式吗？时间银行还是积分制？", timestamp: "" },
    { role: "user" as const, content: "我觉得时间银行比较好，因为更公平", timestamp: "" },
    { role: "assistant" as const, content: "时间银行确实更平等。你考虑过如何验证技能质量吗？", timestamp: "" },
    { role: "user" as const, content: "可以通过互评系统", timestamp: "" },
    { role: "assistant" as const, content: "互评是个好思路。你需要考虑防刷单机制。", timestamp: "" },
    { role: "user" as const, content: "对，可以用行为分析来检测异常评价", timestamp: "" },
    { role: "assistant" as const, content: "行为分析是正确的方向。建议先从简单规则开始。", timestamp: "" },
  ];

  const compressed = compressContext(messages, { keepRecent: 4 });
  console.log(`  原始消息：${messages.length} 条`);
  console.log(`  压缩后：${compressed.messages.length} 条`);
  console.log(`  节省 token：${compressed.savedTokens} (${Math.round(compressed.savedTokens / compressed.originalTokens * 100)}%)`);
  console.log(`  ${C.dim}压缩内容预览：${compressed.messages[0]?.content.slice(0, 100)}...${C.reset}`);

  // ── 3. Prompt 分级 ──
  console.log(`\n${C.bold}[3/4] Prompt 分级${C.reset}`);
  const personalityCore = `你是 MagicMind，一个思维伙伴型 AI Agent。

你的核心信念：Agent 最大的价值不是替人做事，而是帮人想清楚事情。

你的行为准则：
1. 当用户提出一个模糊的想法时，先帮他建立思考框架
2. 当有多种方案时，诚实展示每条路的代价和收益
3. 当用户的决定有风险时，温和但诚实地指出`;

  for (const level of ["minimal", "standard", "full"] as const) {
    const prompt = buildLeveledPrompt({
      level,
      personalityCore,
      lengthInstruction: "回答简洁",
      memory: "用户是全栈开发者，对 AI Agent 设计很感兴趣",
    });
    const tokens = estimateTokens(prompt);
    console.log(`  ${C.green}✓${C.reset} ${level.padEnd(10)} → ${tokens} token (${prompt.length} 字符)`);
  }

  // ── 4. 模型路由 ──
  console.log(`\n${C.bold}[4/4] 模型路由${C.reset}`);
  for (const alias of ["fast", "default", "strong"] as const) {
    const model = resolveModel(alias);
    console.log(`  ${C.green}✓${C.reset} ${alias.padEnd(10)} → ${model}`);
  }

  // ── 模拟对比 ──
  console.log(`\n${C.cyan}━━━ 效率对比模拟 ━━━${C.reset}`);
  console.log(`\n  场景：用户说「你好」（社交问候）`);
  const oldPrompt = buildLeveledPrompt({
    level: "full",
    personalityCore: personalityCore,
    lengthInstruction: "",
    memory: "用户是全栈开发者，对 AI Agent 设计很感兴趣，最近在研究记忆系统",
  });
  const newStrategy = analyzeResponseStrategy({ input: "你好", intent: "social", rhythm: "normal", conversationLength: 0 });
  const newPrompt = buildLeveledPrompt({
    level: newStrategy.promptLevel,
    personalityCore: personalityCore,
    lengthInstruction: newStrategy.lengthInstruction,
    memory: "用户是全栈开发者",
  });
  const oldTokens = estimateTokens(oldPrompt);
  const newTokens = estimateTokens(newPrompt);
  console.log(`  优化前 system prompt：${oldTokens} token`);
  console.log(`  优化后 system prompt：${newTokens} token`);
  console.log(`  ${C.green}节省：${oldTokens - newTokens} token (${Math.round((oldTokens - newTokens) / oldTokens * 100)}%)${C.reset}`);
  console.log(`  ${C.dim}响应指令：${newStrategy.lengthInstruction}${C.reset}`);

  console.log(`\n${C.green}全部测试完成。${C.reset}`);
}

main().catch(console.error);

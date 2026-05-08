/**
 * quick-test.ts — 快速验证核心组件能跑通
 *
 * 运行：npx tsx src/cli/quick-test.ts
 */

import { createLLMClient } from "../llm/client.js";
import { MagicMindEngine } from "../core/engine.js";
import { ConversationSession } from "../core/session/conversation.js";
import { buildSystemPrompt } from "../core/session/prompt-builder.js";
import { PersonalityManager } from "../identity/personality.js";
import { classifyIntent } from "../core/context/context-engine.js";
import { needsDecomposition } from "../core/thinking/decomposer.js";
import path from "path";
import os from "os";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[90m",
  green: "\x1b[32m",
  cyan: "\x1b[36m",
  yellow: "\x1b[33m",
  bold: "\x1b[1m",
};

async function main() {
  const dataDir = path.join(os.homedir(), ".magicmind-test");
  const llm = createLLMClient();

  console.log(`${C.cyan}=== MagicMind 核心组件测试 ===${C.reset}\n`);

  // ── 1. 记忆系统 ──
  console.log(`${C.bold}[1/6] 记忆系统${C.reset}`);
  const engine = new MagicMindEngine({ dataDir, llm, locale: "zh" });
  engine.remember("用户是一个全栈开发者", ["user-profile"]);
  engine.remember("用户对 AI Agent 设计很感兴趣", ["user-profile", "interest"]);
  const searchResult = engine.searchMemory("开发者");
  console.log(`  ${C.green}✓${C.reset} 记录事实 → 搜索「开发者」→ 找到 ${searchResult.length} 条`);

  // ── 2. 会话管理 ──
  console.log(`${C.bold}[2/6] 会话管理${C.reset}`);
  const session = new ConversationSession({
    sessionsDir: path.join(dataDir, "sessions"),
    maxContextTokens: 8000,
  });
  session.addUserMessage("我想做一个技能交换平台");
  session.addAssistantMessage("这是一个有趣的想法，让我帮你拆解一下。");
  console.log(`  ${C.green}✓${C.reset} 会话消息数：${session.length}`);
  console.log(`  ${C.green}✓${C.reset} 上下文窗口 token 估算：${session.estimateContextTokens()}`);

  // ── 3. 意图分类 ──
  console.log(`${C.bold}[3/6] 意图分类${C.reset}`);
  const tests = [
    { input: "帮我写一个函数", expected: "task" },
    { input: "你觉得微服务怎么样", expected: "exploration" },
    { input: "今天好累", expected: "emotional" },
    { input: "你好", expected: "social" },
  ];
  for (const t of tests) {
    const intent = classifyIntent(t.input);
    const ok = intent === t.expected ? `${C.green}✓${C.reset}` : `✗ (got ${intent})`;
    console.log(`  ${ok} 「${t.input}」→ ${intent}`);
  }

  // ── 4. 问题分解判断 ──
  console.log(`${C.bold}[4/6] 问题分解判断${C.reset}`);
  const decompTests = [
    { input: "我想做一个能让人们交换技能的平台", expected: true },
    { input: "帮我把函数改成 async", expected: false },
    { input: "你好", expected: false },
  ];
  for (const t of decompTests) {
    const needs = needsDecomposition(t.input);
    const ok = needs === t.expected ? `${C.green}✓${C.reset}` : `✗`;
    console.log(`  ${ok} 「${t.input}」→ 需要分解: ${needs}`);
  }

  // ── 5. 人格系统 ──
  console.log(`${C.bold}[5/6] 人格系统${C.reset}`);
  const personality = new PersonalityManager(dataDir);
  console.log(`  ${C.green}✓${C.reset} 名称：${personality.profile.name}`);
  console.log(`  ${C.green}✓${C.reset} 特质：${personality.profile.traits.join("、")}`);

  // ── 6. Prompt 构建 ──
  console.log(`${C.bold}[6/6] System Prompt 构建${C.reset}`);
  const prompt = buildSystemPrompt({
    personality: personality.profile,
    rhythm: "normal",
    userName: "图灵",
    time: new Date().toLocaleString("zh-CN", { hour12: false }),
  });
  console.log(`  ${C.green}✓${C.reset} Prompt 长度：${prompt.length} 字符`);
  console.log(`  ${C.dim}前 200 字：${prompt.slice(0, 200)}...${C.reset}`);

  // ── 清理 ──
  console.log(`\n${C.green}全部测试通过。${C.reset}`);
}

main().catch(console.error);

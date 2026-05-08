/**
 * test-llm.ts — 快速验证 DeepSeek API 连通性
 */

import { OpenAICompatibleClient } from "../llm/client.js";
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
  red: "\x1b[31m",
  bold: "\x1b[1m",
  magenta: "\x1b[35m",
};

async function main() {
  const apiKey = process.env.MAGICMIND_API_KEY!;
  const baseUrl = process.env.MAGICMIND_BASE_URL || "https://api.deepseek.com/v1";
  const model = process.env.MAGICMIND_MODEL || "deepseek-chat";

  const llm = new OpenAICompatibleClient({ apiKey, baseUrl, model });
  const dataDir = path.join(os.homedir(), ".magicmind");

  console.log(`${C.cyan}=== MagicMind + DeepSeek 连通测试 ===${C.reset}\n`);

  // ── 测试 1：简单 LLM 调用 ──
  console.log(`${C.bold}[1/3] 基础 LLM 连通性${C.reset}`);
  try {
    const resp = await llm.chat({
      messages: [{ role: "user", content: "用一句话介绍你自己" }],
      maxTokens: 100,
    });
    console.log(`  ${C.green}✓${C.reset} DeepSeek 响应：${resp.content.slice(0, 100)}`);
  } catch (err: any) {
    console.error(`  ${C.red}✗${C.reset} 连接失败：${err.message}`);
    return;
  }

  // ── 测试 2：思维引擎分解（真实 LLM） ──
  console.log(`${C.bold}[2/3] 思维引擎（问题分解）${C.reset}`);
  const engine = new MagicMindEngine({ dataDir, llm, locale: "zh" });
  const userInput = "我想做一个能让大学生互相交换技能的平台";
  const needs = needsDecomposition(userInput);
  console.log(`  输入：「${userInput}」`);
  console.log(`  需要分解：${needs}`);

  if (needs) {
    const result = await engine.decomposer.decompose(userInput);
    console.log(`  ${C.green}✓${C.reset} 理解：${result.understanding}`);
    if (result.clarificationQuestions.length > 0) {
      console.log(`  ${C.yellow}?${C.reset} 澄清问题：`);
      result.clarificationQuestions.forEach((q, i) => console.log(`    ${i + 1}. ${q}`));
    }
    if (result.dimensions.length > 0) {
      console.log(`  ${C.cyan}◆${C.reset} 维度：${result.dimensions.map(d => d.name).join("、")}`);
    }
    if (result.suggestedNextStep) {
      console.log(`  ${C.magenta}→${C.reset} 建议：${result.suggestedNextStep}`);
    }
  }

  // ── 测试 3：完整对话流程 ──
  console.log(`${C.bold}[3/3] 完整对话流程${C.reset}`);
  const personality = new PersonalityManager(dataDir);
  const session = new ConversationSession({
    sessionsDir: path.join(dataDir, "sessions"),
    maxContextTokens: 8000,
  });

  // 模拟一轮对话
  session.addUserMessage("我今天好累，不想工作");
  const intent = classifyIntent("我今天好累，不想工作");
  console.log(`  意图分类：${intent}`);

  const systemPrompt = buildSystemPrompt({
    personality: personality.profile,
    rhythm: "companion",
    time: new Date().toLocaleString("zh-CN", { hour12: false }),
  });

  const messages = session.getContextWindow(systemPrompt);
  console.log(`  上下文消息数：${messages.length}`);

  try {
    const resp = await llm.chat({
      messages,
      temperature: 0.7,
      maxTokens: 500,
    });
    console.log(`  ${C.green}✓${C.reset} MagicMind 回应：\n`);
    console.log(`  ${resp.content.split("\n").join("\n  ")}`);
  } catch (err: any) {
    console.error(`  ${C.red}✗${C.reset} 对话失败：${err.message}`);
  }

  console.log(`\n${C.green}全部测试完成。${C.reset}`);
}

main().catch(console.error);

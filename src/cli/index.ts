/**
 * cli/index.ts — MagicMind CLI
 *
 * 对话优先级：工具 → 思维分解 → 普通对话
 * 效率：Token 效率引擎 + 规则路由（零 token 决策）
 *
 * 用法：npx tsx src/cli/index.ts
 */

import fs from "fs";
import path from "path";
import os from "os";
import { createLLMClient } from "../llm/client.js";
import { MagicMindEngine } from "../core/engine.js";
import { ConversationSession } from "../core/session/conversation.js";
import { PersonalityManager } from "../identity/personality.js";
import { classifyIntent } from "../core/context/context-engine.js";
import { needsDecomposition } from "../core/thinking/decomposer.js";
import {
  analyzeResponseStrategy,
  compressContext,
  resolveModel,
  buildLeveledPrompt,
  estimateTokens,
} from "../core/efficiency/optimizer.js";
import { ToolRegistry, ToolExecutor, routeTool, webSearchTool, createTaskTools } from "../core/tools/index.js";
import { GrowthEngine } from "../core/growth/index.js";
import { HeartbeatEngine } from "../core/heartbeat/index.js";
import type { ProblemDecomposition, RhythmMode } from "../shared/types.js";

// ── 加载 .env ──
function loadEnv(): void {
  const envPath = path.resolve(".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnv();

// ═══════════════════════════════════════
//  颜色
// ═══════════════════════════════════════

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[90m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  magenta: "\x1b[35m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
};

// ═══════════════════════════════════════
//  节奏检测
// ═══════════════════════════════════════

function detectRhythm(input: string): RhythmMode {
  const text = input.trim();
  if (/好累|好烦|不开心|焦虑|压力大|难过|无聊|tired|stressed|sad|anxious|frustrated/i.test(text)) {
    return "companion";
  }
  if (text.length < 30 && /(帮我|给我|改|删|查|看|找|fix|change|make|run|show)/i.test(text)) {
    return "fast";
  }
  if (/你觉得|你认为|你怎么看|有什么建议|怎么.*比较好|该.*还是|what do you think|how should/i.test(text)) {
    return "slow";
  }
  return "normal";
}

// ═══════════════════════════════════════
//  格式化输出
// ═══════════════════════════════════════

function formatDecomposition(d: ProblemDecomposition): string {
  const lines: string[] = [];
  lines.push("");
  lines.push(`${C.cyan}━━━ 思维框架 ━━━${C.reset}`);
  lines.push("");
  if (d.understanding) {
    lines.push(`${C.bold}我的理解：${C.reset} ${d.understanding}`);
    lines.push("");
  }
  if (d.clarificationQuestions.length > 0) {
    lines.push(`${C.yellow}需要你确认：${C.reset}`);
    d.clarificationQuestions.forEach((q, i) => { lines.push(`  ${i + 1}. ${q}`); });
    lines.push("");
  }
  if (d.dimensions.length > 0) {
    lines.push(`${C.green}关键维度：${C.reset}`);
    d.dimensions.forEach(dim => {
      lines.push(`  ${C.bold}${dim.name}${C.reset} — ${dim.description}`);
      dim.options.forEach(opt => { lines.push(`    · ${opt}`); });
      if (dim.recommendation) {
        lines.push(`    ${C.magenta}→ 建议：${dim.recommendation}${C.reset}`);
      }
    });
    lines.push("");
  }
  if (d.constraints.length > 0) {
    lines.push(`${C.dim}约束条件：${d.constraints.join("、")}${C.reset}`);
    lines.push("");
  }
  if (d.suggestedNextStep) {
    lines.push(`${C.cyan}建议下一步：${C.reset} ${d.suggestedNextStep}`);
  }
  lines.push("");
  lines.push(`${C.cyan}━━━━━━━━━━━━━━━━${C.reset}`);
  return lines.join("\n");
}

function formatTokenIndicator(saved: number, model: string): string {
  if (saved <= 0) return "";
  const modelShort = model.split("/").pop()?.split("-").slice(-1)[0] || model;
  return `${C.dim}[省 ~${saved} token · ${modelShort}]${C.reset}`;
}

// ═══════════════════════════════════════
//  主题关键词提取（简单版）
// ═══════════════════════════════════════

function extractTopicHint(text: string): string {
  // 去掉常见动词/助词/标点，取前 20 字作为主题提示
  const cleaned = text
    .replace(/^(帮我|给我|请|我想|我要|我想问|请问|查一下|搜一下|提醒我|加个)/g, "")
    .replace(/[，。？！、；：''（）\[\]【】,.?!;:()\[\]]/g, "")
    .trim();
  return cleaned.slice(0, 20);
}

// ═══════════════════════════════════════
//  主流程
// ═══════════════════════════════════════

async function main() {
  const dataDir = path.join(os.homedir(), ".magicmind");

  // LLM 客户端
  const apiKey = process.env.MAGICMIND_API_KEY;
  const baseUrl = process.env.MAGICMIND_BASE_URL;
  const model = process.env.MAGICMIND_MODEL;
  const llm = createLLMClient({ apiKey, baseUrl, model });
  const isReal = !!apiKey;

  // 初始化子系统
  const engine = new MagicMindEngine({ dataDir, llm, locale: "zh" });
  const personality = new PersonalityManager(dataDir);
  const session = new ConversationSession({
    sessionsDir: path.join(dataDir, "sessions"),
    maxContextTokens: 8000,
  });

  // 初始化工具系统
  const toolRegistry = new ToolRegistry();
  toolRegistry.register(webSearchTool);
  toolRegistry.registerAll(createTaskTools(dataDir));
  const toolExecutor = new ToolExecutor(toolRegistry);

  // 初始化增长引擎
  const growthEngine = new GrowthEngine(dataDir);

  // 初始化心跳引擎
  const heartbeatEngine = new HeartbeatEngine(dataDir, { tickMs: 60_000 });

  // 尝试加载记忆
  let memoryLoaded = false;
  try {
    await engine.memory.ensureMemory();
    memoryLoaded = true;
  } catch { /* 首次运行正常 */ }

  // ── 普通对话处理函数 ──
  async function handleConversation(text: string, intent: string, rhythm: RhythmMode): Promise<void> {
    const strategy = analyzeResponseStrategy({
      input: text, intent: intent as any, rhythm,
      conversationLength: session.length,
    });

    const memoryText = memoryLoaded ? engine.memory.getMemory() : undefined;
    const systemPrompt = buildLeveledPrompt({
      level: strategy.promptLevel,
      personalityCore: personality.profile.core,
      lengthInstruction: strategy.lengthInstruction,
      memory: memoryText,
      time: new Date().toLocaleString("zh-CN", { hour12: false }),
    });

    const compressed = compressContext(
      session.messages as any[],
      { keepRecent: 6, snippetLength: 80 }
    );

    const llmMessages = [
      { role: "system" as const, content: systemPrompt },
      ...compressed.messages.filter(m => m.role !== "system") as any,
    ];

    const targetModel = resolveModel(strategy.modelAlias);

    if (isReal) {
      const stream = llm.chatStream({
        messages: llmMessages,
        model: targetModel,
        temperature: 0.7,
        maxTokens: strategy.maxOutputTokens,
      });

      process.stdout.write("\n");
      let content = "";
      for await (const chunk of stream) {
        if (chunk.content) {
          process.stdout.write(chunk.content);
          content += chunk.content;
        }
      }
      process.stdout.write("\n\n");

      const indicator = formatTokenIndicator(compressed.savedTokens, targetModel);
      if (indicator) console.log(indicator);

      session.addAssistantMessage(content, {
        model: targetModel,
        savedTokens: compressed.savedTokens,
        detail: strategy.detail,
      });
    } else {
      const mockLines = [
        `[演示模式] 意图: ${intent} | 节奏: ${rhythm} | 详细度: ${strategy.detail}`,
        `Prompt: ${strategy.promptLevel} | 模型: ${strategy.modelAlias} | 上限: ${strategy.maxOutputTokens} token`,
        compressed.savedTokens > 0 ? `上下文压缩: 省 ${compressed.savedTokens} token` : "",
      ].filter(Boolean);
      console.log(`\n${mockLines.join("\n")}\n`);
      session.addAssistantMessage(mockLines.join("\n"));
    }
  }

  // ── 启动信息 ──
  console.log(`
${C.cyan}╔══════════════════════════════════════╗
║         MagicMind v0.1.0             ║
║    你的思维伙伴 · Thinking Partner    ║
╚══════════════════════════════════════╝${C.reset}
`);
  if (!isReal) {
    console.log(`${C.yellow}⚠ 未检测到 API Key，当前为演示模式。${C.reset}`);
    console.log(`${C.dim}  在 .env 文件中设置 MAGICMIND_API_KEY 以接入真实 LLM${C.reset}\n`);
  } else {
    console.log(`${C.green}✓ 已接入 LLM${C.reset} ${C.dim}(${model || "default"})${C.reset}`);
  }
  const rapport = growthEngine.tracker.calculateRapport(growthEngine.logger);

  // 启动心跳引擎
  heartbeatEngine.start({
    onAlert(message) {
      // 清除当前行，显示心跳提醒，恢复提示符
      process.stdout.write(`\n${C.cyan}[心跳]${C.reset} ${message}\n`);
      process.stdout.write("> ");
    },
  });

  console.log(`${C.dim}记忆：${memoryLoaded ? "已加载" : "首次运行"}`);
  console.log(`人格：${personality.profile.name} | 工具：${toolRegistry.size} 个 | 心跳：已启动 | 关系：${growthEngine.rapportDescription(rapport.level)}${C.reset}`);
  console.log("");
  console.log(`${C.dim}/memory · /remember · /reflect · /stats · /save · /clear · /help · /quit${C.reset}`);
  console.log("");

  const readline = await import("readline");
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  let turnCount = 0;

  const prompt = () => {
    rl.question(`${C.green}> ${C.reset}`, async (input: string) => {
      const text = input.trim();
      if (!text) { prompt(); return; }

      // ── 特殊命令 ──
      if (text === "/quit" || text === "/exit") {
        session.save();
        growthEngine.close();
        heartbeatEngine.stop();
        console.log(`${C.dim}会话已保存。${C.reset}`);
        rl.close();
        return;
      }

      if (text === "/memory") {
        const memory = engine.memory.getMemory();
        console.log(memory ? `\n${memory}\n` : `${C.dim}暂无记忆。${C.reset}\n`);
        prompt(); return;
      }

      if (text.startsWith("/remember ")) {
        const fact = text.slice(10).trim();
        if (fact) {
          engine.remember(fact, ["manual"]);
          console.log(`${C.green}✓ 已记住${C.reset}\n`);
        }
        prompt(); return;
      }

      if (text === "/save") {
        session.save();
        console.log(`${C.green}✓ 已保存${C.reset}\n`);
        prompt(); return;
      }

      if (text === "/clear") {
        session.clear(); turnCount = 0;
        console.log(`${C.green}✓ 已清空${C.reset}\n`);
        prompt(); return;
      }

      if (text === "/reflect") {
        const lastUser = [...session.messages].reverse().find(m => m.role === "user");
        const lastAssistant = [...session.messages].reverse().find(m => m.role === "assistant");
        if (lastUser && lastAssistant) {
          const reflection = await engine.reflect(lastUser.content, lastAssistant.content);
          console.log(`\n${C.magenta}━━━ 反思 ━━━${C.reset}`);
          console.log(`目标达成：${reflection.goalAchieved ? "✓" : "✗"}`);
          if (reflection.whatWorked.length) console.log(`做得好：${reflection.whatWorked.join("、")}`);
          if (reflection.whatDidnt.length) console.log(`待改进：${reflection.whatDidnt.join("、")}`);
          if (reflection.lessonsLearned.length) console.log(`教训：${reflection.lessonsLearned.join("、")}`);
          if (reflection.nextTimeAdvice) console.log(`下次建议：${reflection.nextTimeAdvice}`);
          console.log(`${C.magenta}━━━━━━━━━━━${C.reset}\n`);
        } else {
          console.log(`${C.dim}还没有足够的对话内容来反思。${C.reset}\n`);
        }
        prompt(); return;
      }

      if (text === "/stats") {
        const totalInput = session.estimateContextTokens();
        const logs = toolExecutor.getLogs(10);
        console.log(`\n${C.cyan}会话统计${C.reset}`);
        console.log(`  消息数：${session.length}`);
        console.log(`  上下文 token：~${totalInput}`);
        console.log(`  记忆：${memoryLoaded ? "已加载" : "无"}`);
        if (logs.length > 0) {
          console.log(`  最近工具调用：`);
          for (const log of logs.slice(-5)) {
            console.log(`    ${log.tool} → ${log.duration}ms`);
          }
        }
        console.log("");
        prompt(); return;
      }

      if (text === "/growth") {
        const report = growthEngine.getReport();
        console.log(`\n${C.cyan}━━━ 成长报告 ━━━${C.reset}`);
        console.log(`关系亲密度：${C.bold}${growthEngine.rapportDescription(report.rapport)}${C.reset}（${report.rapportProgress}%）`);
        console.log(`总交互：${report.totalInteractions} 次 | 相处：${report.daysSinceFirstUse} 天`);
        if (report.milestones.length > 0) {
          console.log(`\n已达成里程碑：`);
          for (const m of report.milestones) {
            console.log(`  🏆 ${m.description}`);
          }
        }
        const p = report.pattern;
        if (Object.keys(p.intentDistribution).length > 0) {
          console.log(`\n意图分布：`);
          for (const [k, v] of Object.entries(p.intentDistribution)) {
            console.log(`  ${k}：${v} 次`);
          }
        }
        if (report.styleHints.topicFocus.length > 0) {
          console.log(`\n近期关注：${report.styleHints.topicFocus.join("、")}`);
        }
        console.log(`${C.cyan}━━━━━━━━━━━━━━━━${C.reset}\n`);
        prompt(); return;
      }

      if (text === "/heartbeat") {
        const msgs = await heartbeatEngine.runOnce();
        if (msgs.length === 0) {
          console.log(`${C.dim}心跳正常，暂无提醒。${C.reset}`);
        } else {
          for (const m of msgs) {
            console.log(`${C.cyan}[心跳]${C.reset} ${m}`);
          }
        }
        console.log("");
        prompt(); return;
      }

      if (text === "/help") {
        console.log(`
${C.cyan}命令${C.reset}
  /memory          查看记忆
  /remember <内容>  记录事实
  /reflect         反思上一轮
  /stats           会话统计
  /growth          成长报告
  /heartbeat       手动触发心跳检查
  /save            保存会话
  /clear           清空会话
  /quit            退出

${C.cyan}工具（自动触发）${C.reset}
  「查一下 XXX」      → Web 搜索
  「提醒我 XXX」      → 创建任务
  「看看任务列表」    → 查看待办
  「XXX 做完了」      → 完成任务
`);
        prompt(); return;
      }

      // ══════════════════════════════════════
      //  核心对话流程：工具 > 分解 > 对话
      // ══════════════════════════════════════
      turnCount++;
      const intent = classifyIntent(text);
      const rhythm = detectRhythm(text);
      session.addUserMessage(text, { intent, rhythm });

      const route = routeTool(text);

      try {

        if (route.toolCall) {
          const toolResult = await toolExecutor.execute(route.toolCall);

          if (toolResult.success && toolResult.content) {
            // 工具成功 → 让 LLM 基于结果组织自然语言
            if (isReal) {
              const toolContext = buildLeveledPrompt({
                level: "minimal",
                personalityCore: personality.profile.core,
                lengthInstruction: "基于工具查询结果，用自然语言简洁回答用户。如果用户是创建任务或完成任务，一句话确认即可。",
                time: new Date().toLocaleString("zh-CN", { hour12: false }),
              });

              const toolStream = llm.chatStream({
                messages: [
                  { role: "system" as const, content: toolContext },
                  { role: "user" as const, content: text },
                  { role: "system" as const, content: `[工具结果]\n${toolResult.content}` },
                ],
                model: resolveModel("fast"),
                temperature: 0.5,
                maxTokens: 300,
              });

              process.stdout.write("\n");
              let toolContent = "";
              for await (const chunk of toolStream) {
                if (chunk.content) {
                  process.stdout.write(chunk.content);
                  toolContent += chunk.content;
                }
              }
              process.stdout.write("\n\n");
              session.addAssistantMessage(toolContent, { tool: route.toolCall.tool });
            } else {
              console.log(`\n${toolResult.content}\n`);
              session.addAssistantMessage(toolResult.content, { tool: route.toolCall.tool });
            }
          } else {
            // 工具失败 → 回退到普通对话
            console.log(`${C.dim}[工具] ${toolResult.error}${C.reset}`);
            await handleConversation(text, intent, rhythm);
          }

        } else if (needsDecomposition(text)) {
          // 优先级 2：思维引擎
          const memoryText = engine.memory.getMemory();
          const decomposition = await engine.decomposer.decompose(text, memoryText);
          console.log(formatDecomposition(decomposition));

          const frameworkText = [
            decomposition.understanding,
            decomposition.clarificationQuestions.length > 0
              ? `\n需要确认：${decomposition.clarificationQuestions.join("；")}` : "",
            decomposition.dimensions.length > 0
              ? `\n关键维度：${decomposition.dimensions.map(d => d.name).join("、")}` : "",
            decomposition.suggestedNextStep
              ? `\n建议下一步：${decomposition.suggestedNextStep}` : "",
          ].filter(Boolean).join("");

          session.addAssistantMessage(frameworkText, { type: "decomposition" });

        } else {
          // 优先级 3：普通对话
          await handleConversation(text, intent, rhythm);
        }

        if (turnCount % 5 === 0) session.save();

      } catch (err: any) {
        console.error(`${C.red}错误：${err.message}${C.reset}\n`);
      }

      // 增长引擎：记录交互
      const lastMsg = [...session.messages].reverse().find(m => m.role === "assistant");
      const milestones = growthEngine.log({
        timestamp: new Date().toISOString(),
        intent,
        rhythm,
        inputLength: text.length,
        responseLength: lastMsg?.content.length || 0,
        toolUsed: route.toolCall?.tool || null,
        decompositionUsed: !route.toolCall && needsDecomposition(text),
        topicHint: extractTopicHint(text),
      });
      for (const m of milestones) {
        console.log(`${C.yellow}🏆 ${m.description}${C.reset}`);
      }

      heartbeatEngine.touch();
      prompt();
    });
  };

  prompt();
}

main().catch(console.error);

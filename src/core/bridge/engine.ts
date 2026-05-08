/**
 * core/bridge/engine.ts — 桥接引擎
 *
 * 初始化所有 MagicMind 子系统，为每个聊天维护独立会话，
 * 统一处理消息（工具 → 分解 → 对话）。
 */

import path from "path";
import { MagicMindEngine } from "../engine.js";
import { PersonalityManager } from "../../identity/personality.js";
import { ConversationSession } from "../session/conversation.js";
import { classifyIntent } from "../context/index.js";
import { needsDecomposition } from "../thinking/index.js";
import { analyzeResponseStrategy, compressContext, buildLeveledPrompt } from "../efficiency/optimizer.js";
import { ToolRegistry, ToolExecutor, routeTool, webSearchTool, createTaskTools } from "../tools/index.js";
import { GrowthEngine } from "../growth/index.js";
import { createLLMClient } from "../../llm/client.js";
import type { LLMClient, RhythmMode } from "../../shared/types.js";

function detectRhythm(input: string): RhythmMode {
  if (/好累|好烦|不开心|焦虑|压力大|难过|无聊|tired|stressed|sad/i.test(input)) return "companion";
  if (input.length < 30 && /(帮我|改|删|查|看|找|fix|change|make|run)/i.test(input)) return "fast";
  if (/你觉得|你认为|你怎么看|有什么建议|怎么.*比较好/i.test(input)) return "slow";
  return "normal";
}

const MODEL_ALIASES: Record<string, string> = {
  fast:    process.env.MAGICMIND_FAST_MODEL ?? "deepseek-chat",
  default: process.env.MAGICMIND_MODEL ?? "deepseek-chat",
  strong:  process.env.MAGICMIND_STRONG_MODEL ?? "deepseek-chat",
};

function resolveModel(alias: string): string {
  return MODEL_ALIASES[alias] ?? MODEL_ALIASES.default;
}

/** 桥接引擎返回的结果 */
export interface BridgeResult {
  text: string;
  type: "message" | "tool" | "decomposition";
  /** 如果是分解结果，包含结构化数据 */
  decomposition?: unknown;
}

export class BridgeEngine {
  readonly llm: LLMClient;
  readonly engine: MagicMindEngine;
  readonly personality: PersonalityManager;
  readonly toolRegistry: ToolRegistry;
  readonly toolExecutor: ToolExecutor;
  readonly growthEngine: GrowthEngine;
  private isReal: boolean;
  private sessions = new Map<string, ConversationSession>();
  private dataDir: string;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    const apiKey = process.env.MAGICMIND_API_KEY;
    const baseUrl = process.env.MAGICMIND_BASE_URL;
    const model = process.env.MAGICMIND_MODEL;

    this.llm = createLLMClient({ apiKey, baseUrl, model });
    this.isReal = !!apiKey;

    this.engine = new MagicMindEngine({ dataDir, llm: this.llm, locale: "zh" });
    this.personality = new PersonalityManager(dataDir);
    this.toolRegistry = new ToolRegistry();
    this.toolRegistry.register(webSearchTool);
    this.toolRegistry.registerAll(createTaskTools(dataDir));
    this.toolExecutor = new ToolExecutor(this.toolRegistry);
    this.growthEngine = new GrowthEngine(dataDir);

    // 异步初始化记忆（不阻塞构造函数）
    this.engine.memory.ensureMemory().catch(() => {});
  }

  /** 获取或创建聊天会话 */
  getOrCreateSession(chatId: string): ConversationSession {
    if (!this.sessions.has(chatId)) {
      this.sessions.set(chatId, new ConversationSession({
        sessionsDir: path.join(this.dataDir, "bridge-sessions"),
        maxContextTokens: 8000,
        id: chatId,
      }));
    }
    return this.sessions.get(chatId)!;
  }

  /**
   * 处理消息，返回回复文本
   *
   * 流程：工具路由 → 思维分解 → 普通对话
   */
  async processMessage(text: string, chatId: string): Promise<BridgeResult> {
    const session = this.getOrCreateSession(chatId);
    const intent = classifyIntent(text);
    const rhythm = detectRhythm(text);
    session.addUserMessage(text, { intent, rhythm });

    // 优先级 1：工具路由
    const route = routeTool(text);
    if (route.toolCall) {
      const toolResult = await this.toolExecutor.execute(route.toolCall);
      if (toolResult.success && toolResult.content) {
        if (this.isReal) {
          const toolContext = buildLeveledPrompt({
            level: "minimal",
            personalityCore: this.personality.profile.core,
            lengthInstruction: "基于工具查询结果，用自然语言简洁回答用户。如果用户是创建任务或完成任务，一句话确认即可。",
            time: new Date().toLocaleString("zh-CN", { hour12: false }),
          });

          const response = await this.llm.chat({
            messages: [
              { role: "system", content: toolContext },
              { role: "user", content: text },
              { role: "system", content: `[工具结果]\n${toolResult.content}` },
            ],
            model: resolveModel("fast"),
            temperature: 0.5,
            maxTokens: 300,
          });

          session.addAssistantMessage(response.content, { tool: route.toolCall.tool });
          return { text: response.content, type: "tool" };
        }

        session.addAssistantMessage(toolResult.content, { tool: route.toolCall.tool });
        return { text: toolResult.content, type: "tool" };
      }
      // 工具失败 → 回退到对话
    }

    // 优先级 2：思维分解
    if (needsDecomposition(text)) {
      const memoryText = this.engine.memory.getMemory();
      const decomposition = await this.engine.decomposer.decompose(text, memoryText);

      const frameworkText = [
        decomposition.understanding,
        decomposition.clarificationQuestions.length > 0
          ? `\n需要确认：${decomposition.clarificationQuestions.join("；")}` : "",
        decomposition.dimensions.length > 0
          ? `\n关键维度：${decomposition.dimensions.map((d: any) => d.name).join("、")}` : "",
        decomposition.suggestedNextStep
          ? `\n建议下一步：${decomposition.suggestedNextStep}` : "",
      ].filter(Boolean).join("");

      session.addAssistantMessage(frameworkText, { type: "decomposition" });
      return { text: frameworkText, type: "decomposition", decomposition };
    }

    // 优先级 3：普通对话
    const strategy = analyzeResponseStrategy({
      input: text, intent: intent as any, rhythm,
      conversationLength: session.length,
    });

    const memoryText = this.engine.memory.getMemory();
    const systemPrompt = buildLeveledPrompt({
      level: strategy.promptLevel,
      personalityCore: this.personality.profile.core,
      lengthInstruction: strategy.lengthInstruction,
      memory: memoryText,
      time: new Date().toLocaleString("zh-CN", { hour12: false }),
    });

    const compressed = compressContext(
      session.messages as any[],
      { keepRecent: 6, snippetLength: 80 }
    );

    if (this.isReal) {
      const response = await this.llm.chat({
        messages: [
          { role: "system", content: systemPrompt },
          ...compressed.messages.filter((m: any) => m.role !== "system") as any,
        ],
        model: resolveModel(strategy.modelAlias),
        temperature: 0.7,
        maxTokens: strategy.maxOutputTokens,
      });

      session.addAssistantMessage(response.content, {
        model: resolveModel(strategy.modelAlias),
        savedTokens: compressed.savedTokens,
      });

      // 记录交互到增长引擎
      this.growthEngine.log({
        timestamp: new Date().toISOString(),
        intent,
        rhythm,
        inputLength: text.length,
        responseLength: response.content.length,
        toolUsed: route.toolCall?.tool || null,
        decompositionUsed: false,
        topicHint: text.slice(0, 20),
      });

      return { text: response.content, type: "message" };
    }

    // Mock 模式
    const mock = `[演示模式] 意图: ${intent} | 节奏: ${rhythm} | 详细度: ${strategy.detail}`;
    session.addAssistantMessage(mock);
    return { text: mock, type: "message" };
  }

  /** 关闭引擎，清理资源 */
  close(): void {
    this.growthEngine.close();
  }
}

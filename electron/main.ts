/**
 * electron/main.ts — Electron 主进程
 *
 * 职责：
 *   1. 初始化后端（LLM、引擎、工具）
 *   2. 创建 BrowserWindow
 *   3. 注册 IPC 处理器
 */

import electron from "electron";
const { app, BrowserWindow, ipcMain } = electron;
import path from "path";
import { fileURLToPath } from "url";
import { createLLMClient } from "../src/llm/client.js";
import { MagicMindEngine } from "../src/core/engine.js";
import { ConversationSession } from "../src/core/session/conversation.js";
import { PersonalityManager } from "../src/identity/personality.js";
import { classifyIntent } from "../src/core/context/context-engine.js";
import { needsDecomposition } from "../src/core/thinking/decomposer.js";
import {
  analyzeResponseStrategy,
  compressContext,
  resolveModel,
  buildLeveledPrompt,
} from "../src/core/efficiency/optimizer.js";
import { ToolRegistry, ToolExecutor, routeTool, webSearchTool, createTaskTools } from "../src/core/tools/index.js";
import type { RhythmMode } from "../src/shared/types.js";

// ── 加载 .env ──
import fs from "fs";
function loadEnv() {
  const envPath = path.resolve(".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const idx = t.indexOf("=");
    if (idx === -1) continue;
    const k = t.slice(0, idx).trim();
    const v = t.slice(idx + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}
loadEnv();

// ═══════════════════════════════════════
//  后端初始化
// ═══════════════════════════════════════

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(app.getPath("home"), ".magicmind");
const isDev = process.env.NODE_ENV === "development";

const apiKey = process.env.MAGICMIND_API_KEY;
const baseUrl = process.env.MAGICMIND_BASE_URL;
const model = process.env.MAGICMIND_MODEL;
const llm = createLLMClient({ apiKey, baseUrl, model });
const isReal = !!apiKey;

const engine = new MagicMindEngine({ dataDir, llm, locale: "zh" });
const personality = new PersonalityManager(dataDir);
const session = new ConversationSession({
  sessionsDir: path.join(dataDir, "sessions"),
  maxContextTokens: 8000,
});

const toolRegistry = new ToolRegistry();
toolRegistry.register(webSearchTool);
toolRegistry.registerAll(createTaskTools(dataDir));
const toolExecutor = new ToolExecutor(toolRegistry);

let memoryLoaded = false;

// 节奏检测
function detectRhythm(input: string): RhythmMode {
  if (/好累|好烦|不开心|焦虑|压力大|难过|无聊|tired|stressed|sad/i.test(input)) return "companion";
  if (input.length < 30 && /(帮我|改|删|查|看|找|fix|change|make|run)/i.test(input)) return "fast";
  if (/你觉得|你认为|你怎么看|有什么建议|怎么.*比较好/i.test(input)) return "slow";
  return "normal";
}

// ═══════════════════════════════════════
//  IPC 处理器
// ═══════════════════════════════════════

function registerIPC() {
  // ── 聊天消息 ──
  ipcMain.handle("chat:send", async (_event, text: string) => {
    try {
      const intent = classifyIntent(text);
      const rhythm = detectRhythm(text);
      session.addUserMessage(text, { intent, rhythm });

      // 优先级 1：工具路由
      const route = routeTool(text);
      if (route.toolCall) {
        const toolResult = await toolExecutor.execute(route.toolCall);
        if (toolResult.success && toolResult.content) {
          if (isReal) {
            const toolContext = buildLeveledPrompt({
              level: "minimal",
              personalityCore: personality.profile.core,
              lengthInstruction: "基于工具查询结果，用自然语言简洁回答用户。如果用户是创建任务或完成任务，一句话确认即可。",
              time: new Date().toLocaleString("zh-CN", { hour12: false }),
            });

            const response = await llm.chat({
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
            return {
              type: "tool",
              content: response.content,
              toolName: route.toolCall.tool,
              toolResult: toolResult.content,
            };
          }
          session.addAssistantMessage(toolResult.content, { tool: route.toolCall.tool });
          return { type: "tool", content: toolResult.content, toolName: route.toolCall.tool };
        }
        // 工具失败 → 回退到对话
      }

      // 优先级 2：思维分解
      if (needsDecomposition(text)) {
        const memoryText = engine.memory.getMemory();
        const decomposition = await engine.decomposer.decompose(text, memoryText);
        const frameworkText = [
          decomposition.understanding,
          decomposition.clarificationQuestions.length > 0
            ? `\n需要确认：${decomposition.clarificationQuestions.join("；")}` : "",
          decomposition.suggestedNextStep
            ? `\n建议下一步：${decomposition.suggestedNextStep}` : "",
        ].filter(Boolean).join("");
        session.addAssistantMessage(frameworkText, { type: "decomposition" });
        return { type: "decomposition", content: "", decomposition };
      }

      // 优先级 3：普通对话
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

      if (isReal) {
        const response = await llm.chat({
          messages: [
            { role: "system", content: systemPrompt },
            ...compressed.messages.filter(m => m.role !== "system") as any,
          ],
          model: resolveModel(strategy.modelAlias),
          temperature: 0.7,
          maxTokens: strategy.maxOutputTokens,
        });

        session.addAssistantMessage(response.content, { model: resolveModel(strategy.modelAlias) });
        return { type: "message", content: response.content };
      }

      // Mock 模式
      const mock = `[演示] 意图: ${intent} | 节奏: ${rhythm}`;
      session.addAssistantMessage(mock);
      return { type: "message", content: mock };

    } catch (err: any) {
      return { type: "error", content: err.message };
    }
  });

  // ── 记忆 ──
  ipcMain.handle("memory:get", async () => {
    return engine.memory.getMemory() || "";
  });

  ipcMain.handle("memory:remember", async (_event, fact: string) => {
    engine.remember(fact, ["manual"]);
    return { success: true };
  });

  // ── 任务 ──
  ipcMain.handle("tasks:list", async (_event, status: string = "pending") => {
    const result = await toolExecutor.execute({ tool: "task_list", params: { status } });
    return result;
  });

  ipcMain.handle("tasks:create", async (_event, task: { title: string; due_date?: string; priority?: string }) => {
    const result = await toolExecutor.execute({ tool: "task_create", params: task });
    return result;
  });

  ipcMain.handle("tasks:complete", async (_event, query: string) => {
    const result = await toolExecutor.execute({ tool: "task_complete", params: { query } });
    return result;
  });

  ipcMain.handle("tasks:delete", async (_event, query: string) => {
    const result = await toolExecutor.execute({ tool: "task_delete", params: { query } });
    return result;
  });

  // ── 会话 ──
  ipcMain.handle("session:clear", async () => {
    session.clear();
    return { success: true };
  });

  ipcMain.handle("session:stats", async () => {
    return {
      messageCount: session.length,
      contextTokens: session.estimateContextTokens(),
      memoryLoaded,
      tools: toolRegistry.size,
      isReal,
      model: model || "default",
    };
  });
}

// ═══════════════════════════════════════
//  窗口创建
// ═══════════════════════════════════════

let mainWindow: BrowserWindow | null = null;

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: "MagicMind",
    backgroundColor: "#0d1117",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // 去掉菜单栏
  mainWindow.setMenuBarVisibility(false);

  if (isDev) {
    // 开发模式：加载 Vite 开发服务器
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    // 生产模式：加载打包后的文件
    mainWindow.loadFile(path.join(__dirname, "../dist-frontend/index.html"));
  }

  mainWindow.on("closed", () => { mainWindow = null; });
}

// ═══════════════════════════════════════
//  应用启动
// ═══════════════════════════════════════

app.whenReady().then(async () => {
  // 加载记忆
  try {
    await engine.ensureMemory();
    memoryLoaded = true;
  } catch { /* 首次运行 */ }

  registerIPC();
  createWindow();

  console.log(`[MagicMind] ${isDev ? "开发" : "生产"}模式 | LLM: ${isReal ? "已连接" : "演示"} | 工具: ${toolRegistry.size} 个`);
});

app.on("window-all-closed", () => {
  session.save();
  app.quit();
});

app.on("activate", () => {
  if (mainWindow === null) createWindow();
});

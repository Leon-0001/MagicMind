/**
 * cli/telegram.ts — Telegram Bot 启动入口
 *
 * 用法：MAGICMIND_TELEGRAM_TOKEN=xxx npx tsx src/cli/telegram.ts
 *
 * 环境变量（.env）：
 *   MAGICMIND_TELEGRAM_TOKEN  — Telegram Bot Token（从 @BotFather 获取）
 *   MAGICMIND_API_KEY         — DeepSeek API Key
 *   MAGICMIND_BASE_URL        — LLM API Base URL
 *   MAGICMIND_MODEL           — LLM 模型名
 */

import path from "path";
import os from "os";
import fs from "fs";
import { BridgeEngine } from "../core/bridge/engine.js";
import { TelegramAdapter } from "../core/bridge/telegram.js";

// ── 加载 .env ──
const envPath = path.resolve(import.meta.dirname ?? ".", "../../.env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      process.env[key] = val;
    }
  }
}

const C = {
  reset: "\x1b[0m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  dim: "\x1b[90m",
  bold: "\x1b[1m",
};

async function main() {
  const token = process.env.MAGICMIND_TELEGRAM_TOKEN;
  if (!token) {
    console.error(`${C.red}错误：未设置 MAGICMIND_TELEGRAM_TOKEN${C.reset}`);
    console.error(`${C.dim}请在 .env 文件中添加：MAGICMIND_TELEGRAM_TOKEN=你的Bot Token${C.reset}`);
    console.error(`${C.dim}获取方式：在 Telegram 中找 @BotFather，发送 /newbot 创建${C.reset}`);
    process.exit(1);
  }

  const dataDir = path.join(os.homedir(), ".magicmind");
  fs.mkdirSync(dataDir, { recursive: true });

  console.log(`${C.cyan}━━━ MagicMind Telegram Bot ━━━${C.reset}`);
  console.log(`${C.dim}数据目录：${dataDir}${C.reset}`);

  // 初始化桥接引擎
  const engine = new BridgeEngine(dataDir);
  console.log(`${C.dim}LLM：${process.env.MAGICMIND_API_KEY ? "已配置" : "Mock 模式"}${C.reset}`);
  console.log(`${C.dim}工具：${engine.toolRegistry.size} 个${C.reset}`);

  // 初始化 Telegram 适配器
  const telegram = new TelegramAdapter({ token, dataDir });

  // 验证 token
  const me = await telegram.getMe();
  if (!me) {
    console.error(`${C.red}错误：Telegram Bot Token 无效${C.reset}`);
    engine.close();
    process.exit(1);
  }

  console.log(`${C.green}✓ 已连接 @${me.username}（${me.first_name}）${C.reset}`);
  console.log(`${C.dim}等待消息中...（Ctrl+C 退出）${C.reset}\n`);

  // 启动消息监听
  telegram.startListening(async (msg) => {
    const chatId = msg.chatId;
    const text = msg.text;

    // 处理命令
    if (text === "/start") {
      await telegram.sendMessage(chatId, {
        text: `你好！我是 MagicMind 🪄\n\n你的 AI 思维伙伴，不只是回答问题，更帮你理清思路。\n\n直接发消息给我就行，比如：\n· "我想开一家咖啡店"\n· "帮我查一下 React 19 的新特性"\n· "提醒我明天下午开会"`,
      });
      return;
    }

    if (text === "/help") {
      await telegram.sendMessage(chatId, {
        text: `🪄 MagicMind 命令\n\n/start     开始对话\n/help      帮助\n/memory    查看记忆\n/stats     会话统计\n\n直接发消息就是和我聊天。\n· 「查一下 XXX」→ 搜索\n· 「提醒我 XXX」→ 创建任务\n· 「看看任务」→ 查看待办`,
      });
      return;
    }

    if (text === "/memory") {
      const memory = engine.engine.memory.getMemory();
      await telegram.sendMessage(chatId, {
        text: memory ? `🧠 记忆：\n${memory}` : "暂无记忆。",
      });
      return;
    }

    if (text === "/stats") {
      const session = engine.getOrCreateSession(chatId);
      await telegram.sendMessage(chatId, {
        text: `📊 本次会话：${session.length} 条消息`,
      });
      return;
    }

    // 普通消息 → 处理
    if (text && !text.startsWith("/")) {
      try {
        const result = await engine.processMessage(text, chatId);
        await telegram.sendMessage(chatId, {
          text: result.text,
          format: result.type === "decomposition" ? "markdown" : "text",
        });
      } catch (err: any) {
        console.error(`${C.red}处理失败：${err.message}${C.reset}`);
        await telegram.sendMessage(chatId, {
          text: `处理出错了：${err.message}`,
        });
      }
    }
  });

  // 优雅退出
  process.on("SIGINT", () => {
    console.log(`\n${C.dim}正在停止...${C.reset}`);
    telegram.stopListening();
    engine.close();
    process.exit(0);
  });
}

main().catch(console.error);

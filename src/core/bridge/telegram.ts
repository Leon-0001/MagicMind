/**
 * core/bridge/telegram.ts — Telegram Bot 适配器
 *
 * 使用 Telegram Bot API 的 long polling 接收消息，
 * 纯 fetch 实现，零额外依赖。
 *
 * 环境变量：MAGICMIND_TELEGRAM_TOKEN 或传入 config.token
 */

import type { BridgeAdapter, BridgeIncomingMessage, BridgeOutgoingMessage, BridgeConfig } from "./types.js";

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from: { id: number; first_name: string; username?: string };
    chat: { id: number; type: string };
    text?: string;
    date: number;
  };
}

export class TelegramAdapter implements BridgeAdapter {
  readonly platform = "telegram";
  private token: string;
  private baseUrl: string;
  private polling = false;
  private offset = 0;
  private pollTimeout = 30; // 秒
  private callback: ((msg: BridgeIncomingMessage) => Promise<void>) | null = null;

  constructor(config: BridgeConfig) {
    this.token = config.token;
    this.baseUrl = `https://api.telegram.org/bot${this.token}`;
  }

  get isRunning(): boolean {
    return this.polling;
  }

  /** 启动 long polling */
  startListening(callback: (msg: BridgeIncomingMessage) => Promise<void>): void {
    this.callback = callback;
    this.polling = true;
    this.pollLoop();
  }

  stopListening(): void {
    this.polling = false;
  }

  /** 发送消息到 Telegram */
  async sendMessage(chatId: string, message: BridgeOutgoingMessage): Promise<void> {
    const body: Record<string, unknown> = {
      chat_id: chatId,
      text: message.text,
    };

    if (message.format === "markdown") {
      body.parse_mode = "Markdown";
    }
    if (message.silent) {
      body.disable_notification = true;
    }

    await fetch(`${this.baseUrl}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  /** 获取 bot 信息（用于验证 token） */
  async getMe(): Promise<{ id: number; username: string; first_name: string } | null> {
    try {
      const res = await fetch(`${this.baseUrl}/getMe`);
      const data = await res.json() as any;
      if (data.ok) return data.result;
      return null;
    } catch {
      return null;
    }
  }

  // ── 内部 ──

  private async pollLoop(): Promise<void> {
    while (this.polling) {
      try {
        const updates = await this.getUpdates();
        for (const update of updates) {
          this.offset = update.update_id + 1;
          await this.handleUpdate(update);
        }
      } catch (err) {
        // 网络错误等，等几秒再重试
        if (this.polling) {
          await sleep(3000);
        }
      }
    }
  }

  private async getUpdates(): Promise<TelegramUpdate[]> {
    const url = `${this.baseUrl}/getUpdates?offset=${this.offset}&timeout=${this.pollTimeout}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), (this.pollTimeout + 5) * 1000);

    try {
      const res = await fetch(url, { signal: controller.signal });
      const data = await res.json() as any;
      if (data.ok && Array.isArray(data.result)) {
        return data.result as TelegramUpdate[];
      }
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  private async handleUpdate(update: TelegramUpdate): Promise<void> {
    const msg = update.message;
    if (!msg || !msg.text) return;
    if (!this.callback) return;

    // 忽略命令（以 / 开头且不是我们的命令）
    // 但保留 /start 和普通文本
    const text = msg.text;

    const bridgeMsg: BridgeIncomingMessage = {
      platform: "telegram",
      userId: String(msg.from.id),
      chatId: String(msg.chat.id),
      text,
      type: text.startsWith("/") ? "command" : "text",
      raw: msg,
      timestamp: msg.date * 1000,
    };

    await this.callback(bridgeMsg);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

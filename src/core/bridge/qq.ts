/**
 * core/bridge/qq.ts — QQ Bot 适配器
 *
 * 使用 QQ 开放平台 Bot API（WebSocket 网关 + REST API）。
 *
 * 环境变量：
 *   MAGICMIND_QQ_APPID   — Bot AppID
 *   MAGICMIND_QQ_TOKEN   — Bot Token
 *   MAGICMIND_QQ_SANDBOX — "1" 使用沙箱环境（可选）
 */

import { WebSocket } from "ws";
import type { BridgeAdapter, BridgeIncomingMessage, BridgeOutgoingMessage, BridgeConfig } from "./types.js";

/** QQ Bot 配置 */
export interface QQBotConfig extends BridgeConfig {
  appid: string;
  sandbox?: boolean;
  /** 自定义 intents 位掩码，默认：DIRECT_MESSAGE | PUBLIC_GUILD_MESSAGES */
  intents?: number;
}

// ── QQ 开放平台 WebSocket 协议常量 ──

const OPCODE = {
  DISPATCH:       0,   // 服务端事件推送
  HEARTBEAT:      1,   // 心跳
  IDENTIFY:       2,   // 鉴权
  HELLO:         10,   // 网关 hello
  HEARTBEAT_ACK: 11,   // 心跳回执
  RECONNECT:      7,   // 重连
  INVALID_SESSION: 9,  // 无效 session
} as const;

/** 需要订阅的事件 intents */
const INTENTS_DIRECT_MESSAGE     = 1 << 12;  // 私信事件
const INTENTS_PUBLIC_GUILD_MSG   = 1 << 9;   // @消息事件
const INTENTS_DEFAULT = INTENTS_DIRECT_MESSAGE | INTENTS_PUBLIC_GUILD_MSG;

export class QQBotAdapter implements BridgeAdapter {
  readonly platform = "qq";
  private appid: string;
  private token: string;
  private baseUrl: string;
  private ws: WebSocket | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private callback: ((msg: BridgeIncomingMessage) => Promise<void>) | null = null;
  private seq: number = 0;           // 事件序列号
  private sessionId: string = "";
  private resumeUrl: string = "";    // 断线重连地址
  private running = false;
  private intents: number;

  constructor(config: QQBotConfig) {
    this.appid = config.appid;
    this.token = config.token;
    this.baseUrl = config.sandbox
      ? "https://sandbox.api.sgroup.qq.com"
      : "https://api.sgroup.qq.com";
    this.intents = config.intents ?? INTENTS_DEFAULT;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** 启动 WebSocket 网关监听 */
  startListening(callback: (msg: BridgeIncomingMessage) => Promise<void>): void {
    this.callback = callback;
    this.running = true;
    this.connect();
  }

  stopListening(): void {
    this.running = false;
    this.clearHeartbeat();
    if (this.ws) {
      this.ws.close(1000, "shutdown");
      this.ws = null;
    }
  }

  /** 发送消息到 QQ */
  async sendMessage(chatId: string, message: BridgeOutgoingMessage): Promise<void> {
    // chatId 格式: "channel:{channel_id}" 或 "dms:{guild_id}"
    const colon = chatId.indexOf(":");
    if (colon < 0) return;
    const type = chatId.slice(0, colon);
    const id = chatId.slice(colon + 1);

    const body: Record<string, unknown> = { content: message.text };
    if (message.replyToMessageId) body.msg_id = message.replyToMessageId;

    const endpoint = type === "dms"
      ? `${this.baseUrl}/dms/${id}/messages`
      : `${this.baseUrl}/channels/${id}/messages`;

    try {
      await fetch(endpoint, {
        method: "POST",
        headers: {
          "Authorization": `Bot ${this.appid}.${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (err: any) {
      console.error(`[QQ] 发送失败: ${err.message}`);
    }
  }

  /** 获取 bot 信息（验证 token） */
  async getMe(): Promise<{ id: string; username: string } | null> {
    try {
      const res = await fetch(`${this.baseUrl}/users/@me`, {
        headers: { "Authorization": `Bot ${this.appid}.${this.token}` },
      });
      if (!res.ok) return null;
      const data = await res.json() as any;
      return { id: data.id, username: data.username };
    } catch {
      return null;
    }
  }

  // ═══════════════════════════════════════
  //  内部：WebSocket 连接
  // ═══════════════════════════════════════

  /** 获取网关地址并连接 */
  private async connect(): Promise<void> {
    const url = this.resumeUrl || await this.fetchGateway();
    if (!url) {
      console.error("[QQ] 无法获取网关地址");
      return;
    }
    this.openWebSocket(url);
  }

  private async fetchGateway(): Promise<string | null> {
    try {
      const res = await fetch(`${this.baseUrl}/gateway/bot`, {
        headers: { "Authorization": `Bot ${this.appid}.${this.token}` },
      });
      if (!res.ok) {
        console.error(`[QQ] 获取网关失败: ${res.status}`);
        return null;
      }
      const data = await res.json() as any;
      return data.url || null;
    } catch (err: any) {
      console.error(`[QQ] 获取网关异常: ${err.message}`);
      return null;
    }
  }

  private openWebSocket(url: string): void {
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.on("open", () => {
      console.log("[QQ] WebSocket 已连接");
    });

    ws.on("message", (raw: Buffer) => {
      try {
        const payload = JSON.parse(raw.toString());
        this.handlePayload(payload);
      } catch {
        // 忽略非法帧
      }
    });

    ws.on("close", (code: number, reason: Buffer) => {
      console.log(`[QQ] WebSocket 断开: ${code} ${reason.toString()}`);
      this.clearHeartbeat();
      // 自动重连（非主动关闭）
      if (this.running && code !== 1000) {
        console.log("[QQ] 3 秒后重连...");
        setTimeout(() => { if (this.running) this.connect(); }, 3000);
      }
    });

    ws.on("error", (err: Error) => {
      console.error(`[QQ] WebSocket 错误: ${err.message}`);
    });
  }

  // ═══════════════════════════════════════
  //  内部：协议处理
  // ═══════════════════════════════════════

  private handlePayload(payload: { op: number; t?: string; d?: any; s?: number }): void {
    const { op, t, d, s } = payload;

    // 更新序列号
    if (s !== null && s !== undefined) this.seq = s;

    switch (op) {
      case OPCODE.HELLO:
        this.onHello(d);
        break;

      case OPCODE.DISPATCH:
        this.onDispatch(t!, d);
        break;

      case OPCODE.HEARTBEAT_ACK:
        // 心跳回执，正常
        break;

      case OPCODE.RECONNECT:
        console.log("[QQ] 收到重连指令");
        this.resumeUrl = "";
        this.ws?.close();
        setTimeout(() => { if (this.running) this.connect(); }, 1000);
        break;

      case OPCODE.INVALID_SESSION:
        console.warn("[QQ] Session 无效，重新鉴权");
        this.sessionId = "";
        this.resumeUrl = "";
        this.ws?.close();
        setTimeout(() => { if (this.running) this.connect(); }, 2000);
        break;
    }
  }

  /** HELLO → 启动心跳 + 鉴权 */
  private onHello(d: any): void {
    const interval = d?.heartbeat_interval ?? 41250;
    this.startHeartbeat(interval);
    this.sendIdentify();
  }

  /** 发送鉴权包 */
  private sendIdentify(): void {
    this.send({
      op: OPCODE.IDENTIFY,
      d: {
        token: `Bot ${this.appid}.${this.token}`,
        intents: this.intents,
        properties: {
          os: process.platform,
          browser: "magicmind",
          device: "magicmind",
        },
      },
    });
  }

  /** 启动心跳定时器 */
  private startHeartbeat(intervalMs: number): void {
    this.clearHeartbeat();
    // 首次心跳延迟 1 秒
    setTimeout(() => {
      if (!this.running) return;
      this.send({ op: OPCODE.HEARTBEAT, d: this.seq || null });
      this.heartbeatTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.send({ op: OPCODE.HEARTBEAT, d: this.seq || null });
        }
      }, intervalMs);
    }, 1000);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  /** 发送 WebSocket 帧 */
  private send(payload: object): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  // ═══════════════════════════════════════
  //  内部：事件分发
  // ═══════════════════════════════════════

  private onDispatch(eventType: string, data: any): void {
    if (!data) return;

    // READY 事件 → 保存 session_id 和 resume_url
    if (eventType === "READY") {
      this.sessionId = data.session_id || "";
      this.resumeUrl = data.resume_gateway_url
        ? `wss://${data.resume_gateway_url}`
        : "";
      const user = data.user;
      console.log(`[QQ] 已就绪：${user?.username ?? "unknown"} (${user?.id ?? "?"})`);
      return;
    }

    if (!this.callback) return;

    // @消息
    if (eventType === "AT_MESSAGE_CREATE") {
      const author = data.author || {};
      // 去掉 @bot 的 mention 标签
      const text = (data.content || "").replace(/<@!?\d+>/g, "").trim();
      if (!text) return;

      this.callback({
        platform: "qq",
        userId: author.id || "",
        chatId: `channel:${data.channel_id}`,
        text,
        type: "text",
        raw: data,
        timestamp: Date.now(),
      });
    }

    // 私信
    if (eventType === "DIRECT_MESSAGE_CREATE") {
      const author = data.author || {};
      const text = (data.content || "").trim();
      if (!text) return;

      this.callback({
        platform: "qq",
        userId: author.id || "",
        chatId: `dms:${data.guild_id}`,
        text,
        type: "text",
        raw: data,
        timestamp: Date.now(),
      });
    }
  }
}

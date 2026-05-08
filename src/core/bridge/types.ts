/**
 * core/bridge/types.ts — 多平台桥接类型定义
 *
 * 统一消息格式，让同一套引擎逻辑跑在 Telegram、飞书、QQ 等平台上。
 */

/** 统一消息：从任意平台收到的消息 */
export interface BridgeIncomingMessage {
  /** 平台标识：telegram / feishu / qq / web */
  platform: string;
  /** 平台内用户 ID */
  userId: string;
  /** 平台内聊天 ID（群聊/私聊） */
  chatId: string;
  /** 消息文本 */
  text: string;
  /** 消息类型 */
  type: "text" | "command";
  /** 原始消息对象（平台特定） */
  raw?: unknown;
  /** 消息时间戳 */
  timestamp: number;
}

/** 统一回复：要发回平台的消息 */
export interface BridgeOutgoingMessage {
  text: string;
  /** 回复模式：普通文本 or Markdown */
  format?: "text" | "markdown";
  /** 是否静默发送（不通知用户） */
  silent?: boolean;
  /** 回复的消息 ID（用于 edit 模式，流式场景） */
  replyToMessageId?: string;
}

/** 桥接适配器接口 */
export interface BridgeAdapter {
  /** 平台标识 */
  readonly platform: string;

  /** 启动消息接收（阻塞），每收到一条消息调用 callback */
  startListening(callback: (msg: BridgeIncomingMessage) => Promise<void>): void;

  /** 停止接收 */
  stopListening(): void;

  /** 发送消息 */
  sendMessage(chatId: string, message: BridgeOutgoingMessage): Promise<void>;

  /** 是否正在运行 */
  readonly isRunning: boolean;
}

/** 桥接配置 */
export interface BridgeConfig {
  /** 平台 API token */
  token: string;
  /** 数据目录 */
  dataDir: string;
  /** 是否启用 */
  enabled?: boolean;
}

/**
 * core/bridge/index.ts — 桥接系统导出
 */

export { BridgeEngine } from "./engine.js";
export type { BridgeResult } from "./engine.js";
export { TelegramAdapter } from "./telegram.js";
export { QQBotAdapter } from "./qq.js";
export type { QQBotConfig } from "./qq.js";
export type {
  BridgeAdapter,
  BridgeIncomingMessage,
  BridgeOutgoingMessage,
  BridgeConfig,
} from "./types.js";

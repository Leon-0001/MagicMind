/**
 * core/session/conversation.ts — 会话管理
 *
 * 管理多轮对话的消息历史、token 估算、上下文窗口截断、会话持久化。
 * 这是让 Agent 能进行真正连续对话的关键基础设施。
 */

import fs from "fs";
import path from "path";
import type { LLMMessage, LLMClient } from "../../shared/types.js";
import { atomicWrite, safeReadFile, nowISO, fingerprint } from "../../shared/utils.js";

// ═══════════════════════════════════════
//  消息与会话类型
// ═══════════════════════════════════════

export interface ConversationMessage {
  role: "system" | "user" | "assistant";
  content: string;
  timestamp: string;
  /** 元数据（意图分类、节奏模式等） */
  meta?: Record<string, any>;
}

export interface ConversationSnapshot {
  id: string;
  messages: ConversationMessage[];
  createdAt: string;
  updatedAt: string;
  title?: string;
}

// ═══════════════════════════════════════
//  Token 估算
// ═══════════════════════════════════════

/**
 * 粗略估算 token 数
 *
 * 中文约 1.5 字 = 1 token，英文约 4 字符 = 1 token
 * 这里用混合估算，精度够用于上下文窗口管理
 */
function estimateTokens(text: string): number {
  const cjkCount = (text.match(/[\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
  const otherCount = text.length - cjkCount;
  return Math.ceil(cjkCount / 1.5 + otherCount / 4);
}

// ═══════════════════════════════════════
//  会话管理器
// ═══════════════════════════════════════

export class ConversationSession {
  readonly id: string;
  private _messages: ConversationMessage[] = [];
  private _maxContextTokens: number;
  private _sessionsDir: string;
  private _title?: string;

  constructor(opts: {
    id?: string;
    sessionsDir: string;
    maxContextTokens?: number;
  }) {
    this.id = opts.id || `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this._sessionsDir = opts.sessionsDir;
    this._maxContextTokens = opts.maxContextTokens || 8000;
    fs.mkdirSync(this._sessionsDir, { recursive: true });

    // 尝试恢复已有会话
    if (opts.id) {
      this._load();
    }
  }

  // ──────────── 消息操作 ────────────

  /** 添加用户消息 */
  addUserMessage(content: string, meta?: Record<string, any>): void {
    this._messages.push({
      role: "user",
      content,
      timestamp: nowISO(),
      meta,
    });
  }

  /** 添加助手消息 */
  addAssistantMessage(content: string, meta?: Record<string, any>): void {
    this._messages.push({
      role: "assistant",
      content,
      timestamp: nowISO(),
      meta,
    });
  }

  /** 添加系统消息（通常不直接调用，由 prompt builder 处理） */
  addSystemMessage(content: string): void {
    this._messages.push({
      role: "system",
      content,
      timestamp: nowISO(),
    });
  }

  /** 获取所有消息 */
  get messages(): readonly ConversationMessage[] {
    return this._messages;
  }

  /** 消息数量 */
  get length(): number {
    return this._messages.length;
  }

  /** 最后一条消息 */
  get lastMessage(): ConversationMessage | undefined {
    return this._messages[this._messages.length - 1];
  }

  /** 会话标题 */
  get title(): string | undefined {
    return this._title;
  }

  setTitle(title: string): void {
    this._title = title;
  }

  // ──────────── 上下文窗口管理 ────────────

  /**
   * 获取适合发送给 LLM 的消息列表
   *
   * 策略：
   * 1. system prompt 始终保留
   * 2. 从最新的消息往回取，直到 token 上限
   * 3. 超出窗口的旧消息不丢弃（仍保存在 _messages 中），只是不发给 LLM
   */
  getContextWindow(systemPrompt?: string): LLMMessage[] {
    const result: LLMMessage[] = [];

    // system prompt
    if (systemPrompt) {
      result.push({ role: "system", content: systemPrompt });
    }

    // 从最新消息往回取
    let tokenBudget = this._maxContextTokens - (systemPrompt ? estimateTokens(systemPrompt) : 0);
    const userMessages: LLMMessage[] = [];

    for (let i = this._messages.length - 1; i >= 0; i--) {
      const msg = this._messages[i];
      if (msg.role === "system") continue; // 跳过内嵌的 system 消息

      const tokens = estimateTokens(msg.content);
      if (tokenBudget - tokens < 0 && userMessages.length > 0) break; // 至少保留一条
      tokenBudget -= tokens;
      userMessages.unshift({ role: msg.role, content: msg.content });
    }

    result.push(...userMessages);
    return result;
  }

  /** 估算当前上下文的 token 总数 */
  estimateContextTokens(systemPrompt?: string): number {
    let total = systemPrompt ? estimateTokens(systemPrompt) : 0;
    for (const msg of this._messages) {
      total += estimateTokens(msg.content);
    }
    return total;
  }

  // ──────────── 摘要生成 ────────────

  /**
   * 生成会话摘要（用于记忆编译）
   * 返回最近 N 条消息的压缩摘要
   */
  getConversationDigest(maxMessages: number = 30): string {
    const recent = this._messages
      .filter(m => m.role !== "system")
      .slice(-maxMessages);

    if (recent.length === 0) return "";

    return recent.map(m => {
      const prefix = m.role === "user" ? "用户" : "助手";
      return `[${prefix}] ${m.content.slice(0, 200)}`;
    }).join("\n");
  }

  // ──────────── 持久化 ────────────

  /** 保存会话到磁盘 */
  save(): void {
    const snapshot: ConversationSnapshot = {
      id: this.id,
      messages: this._messages,
      createdAt: this._messages[0]?.timestamp || nowISO(),
      updatedAt: nowISO(),
      title: this._title,
    };
    const filePath = path.join(this._sessionsDir, `${this.id}.json`);
    atomicWrite(filePath, JSON.stringify(snapshot, null, 2));
  }

  /** 从磁盘加载会话 */
  private _load(): void {
    const filePath = path.join(this._sessionsDir, `${this.id}.json`);
    const raw = safeReadFile(filePath, "");
    if (!raw) return;
    try {
      const snapshot = JSON.parse(raw) as ConversationSnapshot;
      this._messages = snapshot.messages || [];
      this._title = snapshot.title;
    } catch {
      // 损坏的文件，忽略
    }
  }

  /** 清空会话 */
  clear(): void {
    this._messages = [];
    this._title = undefined;
  }
}

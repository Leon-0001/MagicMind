/**
 * shared/types.ts — MagicMind 核心类型定义
 *
 * 整个项目共享的类型，不依赖任何其他模块。
 */

// ═══════════════════════════════════════
//  用户模型
// ═══════════════════════════════════════

/** 用户画像：我们对用户的理解 */
export interface UserProfile {
  identity: string;                  // 用户是谁
  personality: string;               // 性格特质
  interests: string[];               // 在意的事物
  preferences: Record<string, string>; // 键值偏好（如 "communication_style": "concise"）
  longTermFocus: string[];           // 长期关注方向
  lastUpdated: string;               // ISO 时间
}

// ═══════════════════════════════════════
//  事实存储
// ═══════════════════════════════════════

/** 一条元事实 */
export interface Fact {
  id: number;
  fact: string;
  tags: string[];
  time: string | null;
  sessionId: string | null;
  createdAt: string;
  matchCount?: number;  // 搜索时填充
}

/** 事实写入参数 */
export interface FactEntry {
  fact: string;
  tags: string[];
  time?: string;
  session_id?: string;
}

// ═══════════════════════════════════════
//  记忆层
// ═══════════════════════════════════════

/** 四层记忆的组装结果 */
export interface AssembledMemory {
  facts: string;     // 稳定的用户画像
  today: string;     // 今天的粗颗粒摘要
  week: string;      // 本周主题归纳
  longterm: string;  // 长期上下文
  raw: string;       // 拼接后的完整文本
}

/** 会话摘要 */
export interface SessionSummary {
  sessionId: string;
  summary: string;
  updatedAt: string;
  createdAt: string;
}

// ═══════════════════════════════════════
//  上下文
// ═══════════════════════════════════════

/** 四层上下文 */
export interface ContextLayers {
  immediate: string;  // 当前对话、光标、打开的文件
  working: string;    // 当前项目、任务、近期决策
  personal: string;   // 用户画像（来自记忆系统）
  world: string;      // 时事、领域知识
}

/** 上下文组装权重 */
export interface ContextWeights {
  immediate: number;
  working: number;
  personal: number;
  world: number;
}

/** 意图分类 */
export type IntentType =
  | "task"        // 明确的任务指令
  | "exploration" // 探索性提问
  | "reflection"  // 反思、评估、征求意见
  | "emotional"   // 情绪表达
  | "social"      // 闲聊、寒暄
  | "meta";       // 关于 Agent 本身的问题

// ═══════════════════════════════════════
//  交互节奏
// ═══════════════════════════════════════

export type RhythmMode =
  | "fast"       // 用户在执行中，快速响应
  | "slow"       // 用户在思考中，帮用户理清思路
  | "silent"     // 用户在专注中，不打扰
  | "companion"  // 用户情绪低落，温暖陪伴
  | "normal";    // 默认节奏

// ═══════════════════════════════════════
//  思维引擎
// ═══════════════════════════════════════

/** 问题分解结果 */
export interface ProblemDecomposition {
  originalRequest: string;
  understanding: string;          // 对用户意图的理解
  clarificationQuestions: string[]; // 需要用户澄清的问题
  dimensions: ProblemDimension[];  // 问题的各个维度
  constraints: string[];           // 识别到的约束
  suggestedNextStep: string;       // 建议的下一步
}

export interface ProblemDimension {
  name: string;
  description: string;
  options: string[];
  recommendation?: string;
}

/** 多方案评估 */
export interface OptionEvaluation {
  name: string;
  description: string;
  advantages: string[];
  tradeoffs: string[];
  risks: string[];
  suitableFor: string;
  estimatedEffort: "low" | "medium" | "high";
}

/** 反思结果 */
export interface Reflection {
  goalAchieved: boolean;
  whatWorked: string[];
  whatDidnt: string[];
  surprises: string[];
  lessonsLearned: string[];
  nextTimeAdvice: string;
}

// ═══════════════════════════════════════
//  LLM
// ═══════════════════════════════════════

export interface LLMMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMRequest {
  messages: LLMMessage[];
  systemPrompt?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface LLMResponse {
  content: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
  };
}

export interface LLMStreamChunk {
  content: string;
  done: boolean;
}

/** LLM 客户端接口：所有 provider 实现此接口 */
export interface LLMClient {
  chat(request: LLMRequest): Promise<LLMResponse>;
  /** 流式调用，返回异步迭代器 */
  chatStream(request: LLMRequest): AsyncGenerator<LLMStreamChunk>;
  /** 轻量文本调用（无工具、无流式），用于记忆编译等内部任务 */
  text(prompt: string, opts?: {
    systemPrompt?: string;
    maxTokens?: number;
    temperature?: number;
  }): Promise<string>;
}

// ═══════════════════════════════════════
//  成长引擎
// ═══════════════════════════════════════

/** 从交互中提取的行为模式 */
export interface BehaviorPattern {
  id: string;
  pattern: string;       // 描述观察到的模式
  confidence: number;    // 0-1
  observedCount: number; // 观察次数
  firstSeen: string;
  lastSeen: string;
  action: string;        // 基于此模式应采取的行动
}

/** 沟通风格偏好 */
export interface CommunicationStyle {
  verbosity: "concise" | "normal" | "detailed";
  formality: "casual" | "normal" | "formal";
  directness: "gentle" | "balanced" | "direct";
  examplePreference: "heavy" | "moderate" | "minimal";
}

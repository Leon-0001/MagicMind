/**
 * llm/client.ts — LLM 客户端抽象层
 *
 * 当前实现：Mock client（用于开发和测试）
 * 后续接入真实 provider（OpenAI 兼容、Anthropic 等）
 */

import type { LLMClient, LLMRequest, LLMResponse, LLMStreamChunk } from "../shared/types.js";
import { LLM_DEFAULTS } from "../shared/config.js";

/**
 * Mock LLM Client — 用于开发阶段
 *
 * 不调用真实 API，返回合理的模拟响应。
 * 接入真实 provider 后替换此类。
 */
export class MockLLMClient implements LLMClient {
  async chat(request: LLMRequest): Promise<LLMResponse> {
    const content = `[MockLLM] 收到 ${request.messages.length} 条消息的请求。接入真实 LLM 后此处将返回实际响应。`;
    return {
      content,
      usage: { promptTokens: 0, completionTokens: 0 },
    };
  }

  async *chatStream(request: LLMRequest): AsyncGenerator<LLMStreamChunk> {
    const resp = await this.chat(request);
    yield { content: resp.content, done: true };
  }

  async text(prompt: string): Promise<string> {
    return `[MockLLM] 收到文本编译请求（${prompt.length} 字符）。接入真实 LLM 后此处将返回实际编译结果。`;
  }
}

/**
 * OpenAI 兼容 LLM Client
 *
 * 支持任何 OpenAI API 兼容的 endpoint（OpenAI、DeepSeek、Moonshot、Ollama 等）
 */
export class OpenAICompatibleClient implements LLMClient {
  private apiKey: string;
  private baseUrl: string;
  private defaultModel: string;

  constructor(opts: {
    apiKey: string;
    baseUrl?: string;
    model?: string;
  }) {
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    this.defaultModel = opts.model || "gpt-4o-mini";
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    const model = request.model || this.defaultModel;
    const messages = request.systemPrompt
      ? [{ role: "system", content: request.systemPrompt }, ...request.messages]
      : request.messages;

    const body = {
      model,
      messages,
      temperature: request.temperature ?? LLM_DEFAULTS.TEMPERATURE,
      max_tokens: request.maxTokens ?? LLM_DEFAULTS.MAX_TOKENS,
    };

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      request.timeoutMs ?? LLM_DEFAULTS.TIMEOUT_MS
    );

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`LLM API error ${res.status}: ${errText}`);
      }

      const data = await res.json() as any;
      const choice = data.choices?.[0];
      return {
        content: choice?.message?.content || "",
        usage: data.usage
          ? { promptTokens: data.usage.prompt_tokens, completionTokens: data.usage.completion_tokens }
          : undefined,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async *chatStream(request: LLMRequest): AsyncGenerator<LLMStreamChunk> {
    const model = request.model || this.defaultModel;
    const messages = request.systemPrompt
      ? [{ role: "system", content: request.systemPrompt }, ...request.messages]
      : request.messages;

    const body = {
      model,
      messages,
      temperature: request.temperature ?? LLM_DEFAULTS.TEMPERATURE,
      max_tokens: request.maxTokens ?? LLM_DEFAULTS.MAX_TOKENS,
      stream: true,
    };

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      request.timeoutMs ?? LLM_DEFAULTS.TIMEOUT_MS
    );

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`LLM API error ${res.status}: ${errText}`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          if (data === "[DONE]") return;

          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              yield { content: delta, done: false };
            }
          } catch {
            // ignore malformed JSON lines
          }
        }
      }
    } finally {
      clearTimeout(timeout);
    }

    yield { content: "", done: true };
  }

  async text(prompt: string, opts?: {
    systemPrompt?: string;
    maxTokens?: number;
    temperature?: number;
  }): Promise<string> {
    const resp = await this.chat({
      messages: [{ role: "user", content: prompt }],
      systemPrompt: opts?.systemPrompt,
      maxTokens: opts?.maxTokens ?? 300,
      temperature: opts?.temperature ?? LLM_DEFAULTS.TEMPERATURE,
    });
    return resp.content;
  }
}

/**
 * 创建 LLM 客户端
 *
 * 有 apiKey 时创建真实客户端，否则使用 Mock
 */
export function createLLMClient(opts?: {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}): LLMClient {
  if (opts?.apiKey) {
    return new OpenAICompatibleClient({
      apiKey: opts.apiKey,
      baseUrl: opts.baseUrl,
      model: opts.model,
    });
  }
  return new MockLLMClient();
}

// ═══════════════════════════════════════
//  多厂商 Tiered LLM Client
// ═══════════════════════════════════════

/** 每个 tier 的独立 LLM 配置 */
export interface TierConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

/**
 * TieredLLMClient — 按模型名路由到不同 provider
 *
 * 内部维护 model→client 映射表。
 * 当 chat/chatStream/text 指定 model 时，
 * 自动路由到对应的 provider 实例。
 */
export class TieredLLMClient implements LLMClient {
  /** model 名 → client 映射 */
  private modelMap: Map<string, LLMClient> = new Map();
  /** 兜底 client（用于未映射的 model） */
  private fallback: LLMClient;

  constructor(
    tiers: Map<string, TierConfig>,
    fallback: LLMClient,
  ) {
    this.fallback = fallback;
    for (const [modelName, cfg] of tiers) {
      this.modelMap.set(
        modelName,
        new OpenAICompatibleClient({
          apiKey: cfg.apiKey,
          baseUrl: cfg.baseUrl,
          model: cfg.model,
        }),
      );
    }
  }

  /** 根据 model 名选择 client */
  private pick(model?: string): LLMClient {
    if (model && this.modelMap.has(model)) {
      return this.modelMap.get(model)!;
    }
    return this.fallback;
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    return this.pick(request.model).chat(request);
  }

  async *chatStream(request: LLMRequest): AsyncGenerator<LLMStreamChunk> {
    yield* this.pick(request.model).chatStream(request);
  }

  async text(prompt: string, opts?: {
    systemPrompt?: string;
    maxTokens?: number;
    temperature?: number;
  }): Promise<string> {
    // text() 用于记忆编译等内部任务，直接用 fallback client（默认模型）
    return this.fallback.text(prompt, opts);
  }
}

/**
 * 从环境变量读取 per-tier 配置
 *
 * 环境变量命名规则：
 *   全局：MAGICMIND_API_KEY / MAGICMIND_BASE_URL / MAGICMIND_MODEL
 *   快速：MAGICMIND_FAST_API_KEY / MAGICMIND_FAST_BASE_URL / MAGICMIND_FAST_MODEL
 *   强力：MAGICMIND_STRONG_API_KEY / MAGICMIND_STRONG_BASE_URL / MAGICMIND_STRONG_MODEL
 *
 * per-tier 未设置时继承全局值。
 */
export function createTieredLLMClient(): LLMClient {
  const globalKey  = process.env.MAGICMIND_API_KEY || "";
  const globalUrl  = process.env.MAGICMIND_BASE_URL || "https://api.openai.com/v1";
  const globalModel = process.env.MAGICMIND_MODEL || "deepseek-chat";

  // 没有全局 key → Mock 模式
  if (!globalKey) {
    return new MockLLMClient();
  }

  const defaultTier: TierConfig = {
    apiKey:  globalKey,
    baseUrl: globalUrl,
    model:   globalModel,
  };

  // 读取 per-tier 环境变量，缺省回退到全局
  const fastTier: TierConfig = {
    apiKey:  process.env.MAGICMIND_FAST_API_KEY   || globalKey,
    baseUrl: process.env.MAGICMIND_FAST_BASE_URL   || globalUrl,
    model:   process.env.MAGICMIND_FAST_MODEL      || globalModel,
  };

  const strongTier: TierConfig = {
    apiKey:  process.env.MAGICMIND_STRONG_API_KEY  || globalKey,
    baseUrl: process.env.MAGICMIND_STRONG_BASE_URL  || globalUrl,
    model:   process.env.MAGICMIND_STRONG_MODEL     || globalModel,
  };

  // 构建 model→client 映射
  const tiers = new Map<string, TierConfig>();
  tiers.set(fastTier.model, fastTier);
  if (strongTier.model !== fastTier.model) {
    tiers.set(strongTier.model, strongTier);
  }

  // 默认 client（default tier）
  const fallback = new OpenAICompatibleClient({
    apiKey:  defaultTier.apiKey,
    baseUrl: defaultTier.baseUrl,
    model:   defaultTier.model,
  });

  const client = new TieredLLMClient(tiers, fallback);

  // 打印配置摘要
  const uniqueProviders = new Set([
    fastTier.baseUrl,
    defaultTier.baseUrl,
    strongTier.baseUrl,
  ]);
  console.log(`[LLM] 多厂商模式：${uniqueProviders.size} 个 provider, ${tiers.size + 1} 个 model`);
  console.log(`  fast    → ${fastTier.model} @ ${fastTier.baseUrl}`);
  console.log(`  default → ${defaultTier.model} @ ${defaultTier.baseUrl}`);
  console.log(`  strong  → ${strongTier.model} @ ${strongTier.baseUrl}`);

  return client;
}

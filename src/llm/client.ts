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

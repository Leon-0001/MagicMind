/**
 * core/thinking/evaluator.ts — 多方案评估器
 *
 * 当有多种可能的路径时，不是只给一个推荐，
 * 而是并行展示多条路径的代价和收益。
 */

import type { LLMClient, OptionEvaluation } from "../../shared/types.js";

// ═══════════════════════════════════════
//  评估 Prompt
// ═══════════════════════════════════════

const EVALUATE_PROMPT_ZH = `你是一个思维伙伴。用户需要在多个方案中做选择，你的任务是帮用户看清每条路的代价。

请评估以下方案，输出 JSON 数组（严格遵守格式，不要输出其他内容）：

[
  {
    "name": "方案名称",
    "description": "一句话描述",
    "advantages": ["优势1", "优势2"],
    "tradeoffs": ["代价1", "代价2"],
    "risks": ["风险1"],
    "suitableFor": "适合什么场景",
    "estimatedEffort": "low | medium | high"
  }
]

规则：
- 诚实评估代价和风险，不要粉饰
- 每个方案的 tradeoffs 至少 2 条
- estimatedEffort 只能是 "low"、"medium"、"high" 之一
- 用中文回答`;

const EVALUATE_PROMPT_EN = `You are a thinking partner. The user needs to choose between multiple approaches. Your job is to help them see the true cost of each path.

Evaluate the following options and output a JSON array (strictly, no other content):

[
  {
    "name": "Option name",
    "description": "One-line description",
    "advantages": ["Advantage 1", "Advantage 2"],
    "tradeoffs": ["Tradeoff 1", "Tradeoff 2"],
    "risks": ["Risk 1"],
    "suitableFor": "What scenario this suits",
    "estimatedEffort": "low | medium | high"
  }
]

Rules:
- Be honest about costs and risks — do not sugarcoat
- Each option must have at least 2 tradeoffs
- estimatedEffort must be "low", "medium", or "high"
- Answer in English`;

// ═══════════════════════════════════════
//  评估器
// ═══════════════════════════════════════

export class OptionEvaluator {
  private llm: LLMClient;
  private isZh: boolean;

  constructor(opts: { llm: LLMClient; locale?: string }) {
    this.llm = opts.llm;
    this.isZh = !opts.locale || opts.locale.startsWith("zh");
  }

  /**
   * 评估多个方案
   *
   * @param problem - 问题描述
   * @param options - 待评估的方案列表（可以是字符串描述）
   * @param context - 额外上下文
   */
  async evaluate(
    problem: string,
    options: string[],
    context?: string
  ): Promise<OptionEvaluation[]> {
    const systemPrompt = this.isZh ? EVALUATE_PROMPT_ZH : EVALUATE_PROMPT_EN;

    const optionsBlock = options
      .map((opt, i) => `${i + 1}. ${opt}`)
      .join("\n");

    const contextBlock = context ? `\n\n## 额外上下文\n\n${context}` : "";

    const prompt = `## 问题\n\n${problem}\n\n## 待评估方案\n\n${optionsBlock}${contextBlock}`;

    try {
      const response = await this.llm.text(prompt, {
        systemPrompt,
        maxTokens: 1200,
        temperature: 0.4,
      });

      const jsonStr = this._extractJSON(response);
      const parsed = JSON.parse(jsonStr);

      return (Array.isArray(parsed) ? parsed : [parsed]).map((item: any) => ({
        name: item.name || "",
        description: item.description || "",
        advantages: item.advantages || [],
        tradeoffs: item.tradeoffs || [],
        risks: item.risks || [],
        suitableFor: item.suitableFor || "",
        estimatedEffort: (["low", "medium", "high"].includes(item.estimatedEffort)
          ? item.estimatedEffort
          : "medium") as "low" | "medium" | "high",
      }));
    } catch {
      // 解析失败时，返回原始方案列表作为基本结构
      return options.map(opt => ({
        name: opt,
        description: "",
        advantages: [],
        tradeoffs: [],
        risks: [],
        suitableFor: "",
        estimatedEffort: "medium" as const,
      }));
    }
  }

  private _extractJSON(text: string): string {
    const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (codeBlockMatch) return codeBlockMatch[1].trim();
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (jsonMatch) return jsonMatch[0];
    return text;
  }
}

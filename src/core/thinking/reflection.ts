/**
 * core/thinking/reflection.ts — 反思循环
 *
 * 任务执行完毕后自动反思：
 *   - 目标达成了吗？
 *   - 过程中有意外吗？
 *   - 下次遇到类似问题，应该怎么做更好？
 * 反思结果写入记忆，下次遇到类似场景时自动调用。
 */

import type { LLMClient, Reflection } from "../../shared/types.js";

const REFLECT_PROMPT_ZH = `你是一个思维伙伴。刚刚完成了一个任务，请进行反思。

任务描述：{task}
执行结果：{result}

请输出 JSON 格式（严格遵守，不要输出其他内容）：

{
  "goalAchieved": true/false,
  "whatWorked": ["做得好的地方1", "做得好的地方2"],
  "whatDidnt": ["做得不好的地方1", "做得不好的地方2"],
  "surprises": ["意外发现1"],
  "lessonsLearned": ["教训1", "教训2"],
  "nextTimeAdvice": "下次遇到类似问题的建议"
}

规则：
- 诚实评估，不要粉饰
- 如果目标没达成，明确说 false
- lessonsLearned 要具体可操作
- 用中文回答`;

const REFLECT_PROMPT_EN = `You are a thinking partner. A task has just been completed. Please reflect.

Task description: {task}
Execution result: {result}

Output JSON format (strictly, no other content):

{
  "goalAchieved": true/false,
  "whatWorked": ["What went well 1", "What went well 2"],
  "whatDidnt": ["What didn't go well 1", "What didn't go well 2"],
  "surprises": ["Surprise 1"],
  "lessonsLearned": ["Lesson 1", "Lesson 2"],
  "nextTimeAdvice": "Advice for similar problems next time"
}

Rules:
- Be honest — do not sugarcoat
- If the goal was not achieved, say false explicitly
- lessonsLearned must be specific and actionable
- Answer in English`;

export class ReflectionEngine {
  private llm: LLMClient;
  private isZh: boolean;

  constructor(opts: { llm: LLMClient; locale?: string }) {
    this.llm = opts.llm;
    this.isZh = !opts.locale || opts.locale.startsWith("zh");
  }

  /**
   * 对完成的任务进行反思
   *
   * @param task - 任务描述
   * @param result - 执行结果描述
   */
  async reflect(task: string, result: string): Promise<Reflection> {
    const template = this.isZh ? REFLECT_PROMPT_ZH : REFLECT_PROMPT_EN;
    const systemPrompt = template
      .replace("{task}", task)
      .replace("{result}", result);

    try {
      const response = await this.llm.text(systemPrompt, {
        maxTokens: 600,
        temperature: 0.3,
      });

      const jsonStr = this._extractJSON(response);
      const parsed = JSON.parse(jsonStr);

      return {
        goalAchieved: !!parsed.goalAchieved,
        whatWorked: parsed.whatWorked || [],
        whatDidnt: parsed.whatDidnt || [],
        surprises: parsed.surprises || [],
        lessonsLearned: parsed.lessonsLearned || [],
        nextTimeAdvice: parsed.nextTimeAdvice || "",
      };
    } catch {
      return {
        goalAchieved: false,
        whatWorked: [],
        whatDidnt: [],
        surprises: [],
        lessonsLearned: [],
        nextTimeAdvice: this.isZh ? "反思解析失败，请手动回顾" : "Reflection parsing failed, please review manually",
      };
    }
  }

  private _extractJSON(text: string): string {
    const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (codeBlockMatch) return codeBlockMatch[1].trim();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) return jsonMatch[0];
    return text;
  }
}

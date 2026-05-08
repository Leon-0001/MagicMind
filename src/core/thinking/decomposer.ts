/**
 * core/thinking/decomposer.ts — 问题分解器
 *
 * 当用户提出一个模糊的想法时，不直接给答案，
 * 而是帮用户建立思考框架：
 *   - 理解用户的真实意图
 *   - 拆解问题的各个维度
 *   - 识别约束条件
 *   - 提出澄清问题
 *   - 建议下一步
 */

import type { LLMClient, ProblemDecomposition } from "../../shared/types.js";

// ═══════════════════════════════════════
//  分解 Prompt
// ═══════════════════════════════════════

const DECOMPOSE_PROMPT_ZH = `你是一个思维伙伴。用户提出了一个想法或问题，你的任务不是直接给答案，而是帮用户建立思考框架。

请分析用户的输入，输出以下 JSON 格式（严格遵守，不要输出其他内容）：

{
  "understanding": "你对用户真实意图的理解（1-2 句）",
  "clarificationQuestions": ["需要用户澄清的问题1", "需要用户澄清的问题2"],
  "dimensions": [
    {
      "name": "维度名称",
      "description": "这个维度为什么重要",
      "options": ["选项1", "选项2", "选项3"],
      "recommendation": "如果你有倾向性的建议"
    }
  ],
  "constraints": ["识别到的约束条件1", "约束条件2"],
  "suggestedNextStep": "建议用户先做什么"
}

规则：
- 澄清问题不超过 3 个，只问最关键的
- 维度 2-4 个，每个维度 2-4 个选项
- 如果用户的需求已经足够明确，clarificationQuestions 可以为空
- 用中文回答`;

const DECOMPOSE_PROMPT_EN = `You are a thinking partner. The user has proposed an idea or question. Your job is NOT to give the answer, but to help the user build a thinking framework.

Analyze the user's input and output the following JSON format (strictly, no other content):

{
  "understanding": "Your understanding of the user's true intent (1-2 sentences)",
  "clarificationQuestions": ["Question to clarify 1", "Question to clarify 2"],
  "dimensions": [
    {
      "name": "Dimension name",
      "description": "Why this dimension matters",
      "options": ["Option 1", "Option 2", "Option 3"],
      "recommendation": "Your leaning suggestion if any"
    }
  ],
  "constraints": ["Identified constraint 1", "Constraint 2"],
  "suggestedNextStep": "What the user should do first"
}

Rules:
- Clarification questions: max 3, only the most critical
- Dimensions: 2-4, each with 2-4 options
- If the user's need is already clear enough, clarificationQuestions can be empty
- Answer in English`;

// ═══════════════════════════════════════
//  快速判断：是否需要分解
// ═══════════════════════════════════════

/** 明确的任务指令（不需要分解） */
const DIRECT_TASK_RE = [
  /^(帮我|给我|请|please|help me)\s*(写|改|删|查|看|找|创建|修复|把.*改)/i,
  /^(帮我|给我)\s*把.{2,20}\s*(改成|修改为|删除|移动|改为)/,
  /^(把|将|让)\s*.{2,20}\s*(改成|修改为|删除|移动)/,
  /^(run|execute|install|npm|git|cd|ls|cat|mkdir)/i,
];

/** 不需要分解的简单对话模式 */
const SIMPLE_CONVERSATION_RE = [
  // 自我介绍请求
  /你(是谁|是哪个|叫什么|是什么|哪来的|从哪来)/,
  /^(介绍|说说)(一下)?(你|你自己|自己)/,
  /(who are you|introduce yourself|what are you)/i,
  // 简单事实性问题
  /^(什么是|是什么|啥是|啥意思|怎么理解).{1,15}[?？]?$/,
  /^.{1,15}(是什么|是啥|啥意思|怎么翻译|英文怎么说).{0,10}[?？]?$/,
  /^(what is|what does|define|explain).{1,30}[?]?$/i,
  // 纯问候（即使较长）
  /^(你好|嗨|hi|hello|hey|早|晚安).{0,5}$/i,
];

/** 简单事实/算术问题（不需要分解） */
const SIMPLE_FACT_RE = [
  // 中文算术：一加一、3乘5、100除以4
  /[零一二三四五六七八九十百千万亿两\d]+\s*[加减乘除]\s*[零一二三四五六七八九十百千万亿两\d]/,
  // 等于疑问：等于几、等于多少
  /等于\s*(多少|几|啥|什么|何)/,
  // 短事实问题
  /^.{1,20}(谁发明|谁创造|什么时候|哪一年|首都是|怎么翻译|英文怎么说|多大|几岁|多重|多高|多长|多远)/,
  // 是否类短问（可以出现在句中或句尾）
  /(好不好|行不行|对不对|可以吗|好吗)[?？]?$/,
  /(能不能|会不会|是不是|要不要).{0,10}[?？]?$/,
];

/**
 * 判断用户输入是否需要问题分解
 *
 * 明确的任务指令 → false（直接执行）
 * 简单对话/事实问题 → false（直接对话）
 * 模糊的想法/复杂问题 → true（需要分解）
 */
export function needsDecomposition(input: string): boolean {
  const text = input.trim();
  // 太短不需要分解
  if (text.length < 6) return false;
  // 明确的任务指令不需要分解
  if (DIRECT_TASK_RE.some(r => r.test(text))) return false;
  // 简单对话不需要分解
  if (SIMPLE_CONVERSATION_RE.some(r => r.test(text))) return false;
  // 简单事实/算术问题不需要分解
  if (SIMPLE_FACT_RE.some(r => r.test(text))) return false;
  // 短问句（< 25 字符）以疑问词结尾 → 简单问题
  if (text.length < 25) {
    if (/[?？]/.test(text)) return false;
    if (/[几多少谁吗呢么]$/.test(text)) return false;
    if (/^谁/.test(text)) return false;
  }
  return true;
}

/**
 * LLM 二次判断：用 fast 模型判断是否需要分解
 * 用于正则无法判断的边界情况，消耗约 50 token
 */
export async function llmNeedsDecomposition(
  llm: LLMClient,
  input: string
): Promise<boolean> {
  const resp = await llm.text(
    `判断以下问题是否需要多维度分析框架来帮助用户思考。简单问题（算术、事实、定义、问候）回答\"否\"，复杂问题（规划、决策、探索、创意、如何做）回答\"是\"。只回答一个字。\n\n问题：${input}`,
    { maxTokens: 10, temperature: 0 }
  );
  return resp.includes("是");
}

// ═══════════════════════════════════════
//  分解器
// ═══════════════════════════════════════

export class ProblemDecomposer {
  private llm: LLMClient;
  private isZh: boolean;

  constructor(opts: { llm: LLMClient; locale?: string }) {
    this.llm = opts.llm;
    this.isZh = !opts.locale || opts.locale.startsWith("zh");
  }

  /**
   * 分解用户的问题
   *
   * @param userInput - 用户原始输入
   * @param context - 额外上下文（记忆、工作上下文等）
   * @returns 分解结果
   */
  async decompose(userInput: string, context?: string): Promise<ProblemDecomposition> {
    const systemPrompt = this.isZh ? DECOMPOSE_PROMPT_ZH : DECOMPOSE_PROMPT_EN;

    const contextBlock = context
      ? `\n\n## 额外上下文\n\n${context}`
      : "";

    const prompt = `用户输入：${userInput}${contextBlock}`;

    try {
      const response = await this.llm.text(prompt, {
        systemPrompt,
        maxTokens: 800,
        temperature: 0.4,
      });

      // 尝试从 LLM 响应中提取 JSON
      const jsonStr = this._extractJSON(response);
      const parsed = JSON.parse(jsonStr);

      return {
        originalRequest: userInput,
        understanding: parsed.understanding || "",
        clarificationQuestions: parsed.clificationQuestions || parsed.clarificationQuestions || [],
        dimensions: (parsed.dimensions || []).map((d: any) => ({
          name: d.name || "",
          description: d.description || "",
          options: d.options || [],
          recommendation: d.recommendation,
        })),
        constraints: parsed.constraints || [],
        suggestedNextStep: parsed.suggestedNextStep || "",
      };
    } catch {
      // JSON 解析失败时，返回一个基本结构
      return {
        originalRequest: userInput,
        understanding: userInput,
        clarificationQuestions: [],
        dimensions: [],
        constraints: [],
        suggestedNextStep: this.isZh ? "请进一步描述你的需求" : "Please describe your needs further",
      };
    }
  }

  /** 从 LLM 响应中提取 JSON 块 */
  private _extractJSON(text: string): string {
    // 尝试找 ```json ... ``` 块
    const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (codeBlockMatch) return codeBlockMatch[1].trim();

    // 尝试找 { ... } 块
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) return jsonMatch[0];

    return text;
  }
}

/**
 * core/engine.ts — MagicMind 引擎编排层
 *
 * 把记忆、上下文、思维三大子系统组装在一起。
 * 这是 Agent 运行时的核心。
 */

import type { LLMClient, AssembledMemory, ProblemDecomposition, OptionEvaluation, Reflection } from "../shared/types.js";
import { createMemorySystem } from "./memory/index.js";
import { ContextEngine, classifyIntent } from "./context/index.js";
import { ProblemDecomposer, needsDecomposition, OptionEvaluator, ReflectionEngine } from "./thinking/index.js";

export interface MagicMindEngineOpts {
  dataDir: string;
  llm: LLMClient;
  locale?: string;
}

export class MagicMindEngine {
  readonly memory: ReturnType<typeof createMemorySystem>;
  readonly context: ContextEngine;
  readonly decomposer: ProblemDecomposer;
  readonly evaluator: OptionEvaluator;
  readonly reflector: ReflectionEngine;

  private llm: LLMClient;
  private isZh: boolean;

  constructor(opts: MagicMindEngineOpts) {
    this.llm = opts.llm;
    this.isZh = !opts.locale || opts.locale.startsWith("zh");

    // 初始化三大子系统
    this.memory = createMemorySystem(opts.dataDir, opts.llm, opts.locale);
    this.context = new ContextEngine();
    this.decomposer = new ProblemDecomposer({ llm: opts.llm, locale: opts.locale });
    this.evaluator = new OptionEvaluator({ llm: opts.llm, locale: opts.locale });
    this.reflector = new ReflectionEngine({ llm: opts.llm, locale: opts.locale });
  }

  /**
   * 处理用户输入
   *
   * 核心流程：
   * 1. 意图分类 → 决定上下文权重
   * 2. 判断是否需要问题分解
   * 3. 组装上下文
   * 4. 返回处理结果（包含上下文和可选的分解结果）
   */
  async processInput(input: string, conversationHistory?: string[]): Promise<ProcessingResult> {
    // Step 1: 意图分类 + 上下文权重调整
    const intent = classifyIntent(input);
    const weights = this.context.route(input);

    // Step 2: 加载记忆到个人上下文
    const memoryText = this.memory.getMemory();
    if (memoryText) {
      this.context.updatePersonal(memoryText);
    }

    // Step 3: 组装上下文
    const assembledContext = this.context.assemble(4000);

    // Step 4: 判断是否需要问题分解
    let decomposition: ProblemDecomposition | null = null;
    if (needsDecomposition(input)) {
      decomposition = await this.decomposer.decompose(input, assembledContext);
    }

    return {
      intent,
      weights,
      context: assembledContext,
      decomposition,
    };
  }

  /**
   * 评估多个方案
   */
  async evaluateOptions(problem: string, options: string[]): Promise<OptionEvaluation[]> {
    const memoryText = this.memory.getMemory();
    return this.evaluator.evaluate(problem, options, memoryText);
  }

  /**
   * 对完成的任务进行反思
   */
  async reflect(task: string, result: string): Promise<Reflection> {
    return this.reflector.reflect(task, result);
  }

  /**
   * 编译记忆（通常在心跳或会话结束时调用）
   */
  async compileMemory() {
    return this.memory.ensureMemory();
  }

  /**
   * 搜索记忆
   */
  searchMemory(query: string, limit?: number) {
    return this.memory.factStore.search(query, limit);
  }

  /**
   * 记录一条事实
   */
  remember(fact: string, tags: string[] = []) {
    return this.memory.factStore.add({ fact, tags });
  }
}

export interface ProcessingResult {
  intent: string;
  weights: { immediate: number; working: number; personal: number; world: number };
  context: string;
  decomposition: ProblemDecomposition | null;
}

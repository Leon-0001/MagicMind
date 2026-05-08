/**
 * core/context/context-engine.ts — 上下文引擎
 *
 * 四层上下文的组装与动态加权：
 *   Layer 1: 即时上下文（当前对话、光标、打开的文件）
 *   Layer 2: 工作上下文（当前项目、任务、近期决策）
 *   Layer 3: 个人上下文（用户画像，来自记忆系统）
 *   Layer 4: 世界上下文（时事、领域知识）
 *
 * 根据意图分类动态调整各层权重，组装出最终的上下文窗口。
 */

import type { ContextLayers, ContextWeights, IntentType } from "../../shared/types.js";

// ═══════════════════════════════════════
//  默认权重表：意图 → 四层权重
// ═══════════════════════════════════════

const DEFAULT_WEIGHTS: Record<IntentType, ContextWeights> = {
  task:       { immediate: 0.5, working: 0.3, personal: 0.1, world: 0.1 },
  exploration:{ immediate: 0.2, working: 0.2, personal: 0.2, world: 0.4 },
  reflection: { immediate: 0.1, working: 0.2, personal: 0.5, world: 0.2 },
  emotional:  { immediate: 0.3, working: 0.0, personal: 0.6, world: 0.1 },
  social:     { immediate: 0.3, working: 0.0, personal: 0.5, world: 0.2 },
  meta:       { immediate: 0.2, working: 0.2, personal: 0.3, world: 0.3 },
};

// ═══════════════════════════════════════
//  意图分类器
// ═══════════════════════════════════════

const TASK_SIGNALS = [
  /帮我|给我|帮我做|帮我写|帮我改|帮我查/,
  /please|help me|create|write|fix|change|update|make|build|implement|add|remove|delete/i,
  /把.*改成|把.*修改|把.*删除|把.*移动/,
];

const EXPLORATION_SIGNALS = [
  /你觉得|你认为|你怎么看|有什么建议|有什么方案|有哪些/,
  /what do you think|how should|what are the options|any suggestions/i,
  /怎么.*比较好|该.*还是|有什么.*办法/,
];

const EMOTIONAL_SIGNALS = [
  /好累|好烦|不开心|焦虑|压力大|难过|开心|高兴|兴奋|无聊/,
  /tired|stressed|sad|happy|excited|bored|anxious|worried|frustrated/i,
  /今天.*被|心情|感觉.*不好|感觉.*很棒/,
];

const SOCIAL_SIGNALS = [
  /你好|早|晚安|嗨|hi|hello|hey|good morning|good night/i,
  /在吗|忙不忙|吃了吗/,
];

/**
 * 基于规则的意图分类器
 *
 * 接入 LLM 后可替换为更精确的分类。
 * 当前用关键词匹配，覆盖 80% 的常见场景。
 */
export function classifyIntent(input: string): IntentType {
  const text = input.trim();

  if (EMOTIONAL_SIGNALS.some(r => r.test(text))) return "emotional";
  if (EXPLORATION_SIGNALS.some(r => r.test(text))) return "exploration";
  if (TASK_SIGNALS.some(r => r.test(text))) return "task";
  if (SOCIAL_SIGNALS.some(r => r.test(text))) return "social";

  // 默认：短输入当社交，长输入当任务
  return text.length < 20 ? "social" : "task";
}

// ═══════════════════════════════════════
//  上下文引擎
// ═══════════════════════════════════════

export class ContextEngine {
  private _layers: ContextLayers = {
    immediate: "",
    working: "",
    personal: "",
    world: "",
  };

  private _weights: ContextWeights = DEFAULT_WEIGHTS.task;

  /** 更新即时上下文（每次交互时调用） */
  updateImmediate(context: string) {
    this._layers.immediate = context;
  }

  /** 更新工作上下文（会话级别） */
  updateWorking(context: string) {
    this._layers.working = context;
  }

  /** 更新个人上下文（来自记忆系统，每日编译） */
  updatePersonal(context: string) {
    this._layers.personal = context;
  }

  /** 更新世界上下文（按需检索） */
  updateWorld(context: string) {
    this._layers.world = context;
  }

  /** 根据用户输入调整权重 */
  route(input: string): ContextWeights {
    const intent = classifyIntent(input);
    this._weights = { ...DEFAULT_WEIGHTS[intent] };
    return this._weights;
  }

  /** 组装最终上下文（按权重截取） */
  assemble(maxChars: number = 4000): string {
    const { immediate, working, personal, world } = this._weights;
    const total = immediate + working + personal + world;
    if (total === 0) return this._layers.immediate;

    const parts: string[] = [];

    const alloc = (weight: number) => Math.floor((weight / total) * maxChars);

    if (this._layers.personal && personal > 0) {
      const limit = alloc(personal);
      const text = this._layers.personal.slice(0, limit);
      parts.push(`## 用户画像\n\n${text}`);
    }

    if (this._layers.working && working > 0) {
      const limit = alloc(working);
      const text = this._layers.working.slice(0, limit);
      parts.push(`## 当前工作上下文\n\n${text}`);
    }

    if (this._layers.immediate && immediate > 0) {
      const limit = alloc(immediate);
      const text = this._layers.immediate.slice(0, limit);
      parts.push(`## 即时上下文\n\n${text}`);
    }

    if (this._layers.world && world > 0) {
      const limit = alloc(world);
      const text = this._layers.world.slice(0, limit);
      parts.push(`## 世界上下文\n\n${text}`);
    }

    return parts.join("\n\n");
  }

  /** 获取当前各层状态（调试用） */
  getSnapshot(): { layers: ContextLayers; weights: ContextWeights } {
    return {
      layers: { ...this._layers },
      weights: { ...this._weights },
    };
  }
}

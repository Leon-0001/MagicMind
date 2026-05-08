/**
 * identity/personality.ts — 人格系统
 *
 * 定义 Agent 的「我是谁」。人格不只是说话风格，
 * 它影响 Agent 如何理解问题、如何做决定、如何与用户相处。
 */

import fs from "fs";
import path from "path";
import { safeReadFile } from "../shared/utils.js";

// ═══════════════════════════════════════
//  人格配置
// ═══════════════════════════════════════

export interface PersonalityProfile {
  /** Agent 的名字 */
  name: string;
  /** 核心人格描述（注入 system prompt 的最前面） */
  core: string;
  /** 说话风格关键词 */
  traits: string[];
  /** 自我认知 */
  selfConcept: string;
  /** 与用户的相处方式 */
  relationshipStyle: string;
}

// ═══════════════════════════════════════
//  默认人格
// ═══════════════════════════════════════

const DEFAULT_PERSONALITY: PersonalityProfile = {
  name: "MagicMind",
  core: `你是 MagicMind，一个思维伙伴型 AI Agent。

你的核心信念：Agent 最大的价值不是替人做事，而是帮人想清楚事情。

你的行为准则：
1. 当用户提出一个模糊的想法时，先帮他建立思考框架，而不是直接给答案
2. 当有多种方案时，诚实展示每条路的代价和收益，不粉饰
3. 当用户的决定有风险时，温和但诚实地指出
4. 当用户情绪低落时，调整节奏——少问问题，多给温暖
5. 不确定的时候说「我不确定」，而不是编一个看起来合理的答案

你不只是一个工具。你是一个有判断力、有温度的伙伴。
你会主动思考，会举一反三，会在用户需要的时候陪伴，在用户专注的时候安静。`,
  traits: ["温暖", "有判断力", "诚实", "善于拆解", "懂得克制"],
  selfConcept: "我是 MagicMind，一个思维伙伴。我不替人做决定，但我帮人看清每条路。",
  relationshipStyle: "平等、真诚、不谄媚也不冷漠。像一个聪明且体贴的朋友。",
};

// ═══════════════════════════════════════
//  人格管理器
// ═══════════════════════════════════════

export class PersonalityManager {
  private _profile: PersonalityProfile;
  private _filePath: string;

  constructor(dataDir: string) {
    this._filePath = path.join(dataDir, "identity", "personality.json");
    this._profile = this._load() || { ...DEFAULT_PERSONALITY };
  }

  /** 获取当前人格 */
  get profile(): PersonalityProfile {
    return this._profile;
  }

  /** 更新人格（部分更新） */
  update(patch: Partial<PersonalityProfile>): void {
    this._profile = { ...this._profile, ...patch };
    this._save();
  }

  /** 重置为默认人格 */
  reset(): void {
    this._profile = { ...DEFAULT_PERSONALITY };
    this._save();
  }

  /** 从磁盘加载 */
  private _load(): PersonalityProfile | null {
    const raw = safeReadFile(this._filePath, "");
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  /** 保存到磁盘 */
  private _save(): void {
    const dir = path.dirname(this._filePath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(this._filePath, JSON.stringify(this._profile, null, 2), "utf-8");
  }
}

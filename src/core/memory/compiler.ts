/**
 * core/memory/compiler.ts — 记忆编译器（四层时间金字塔）
 *
 * 四个独立编译函数，各自有指纹缓存，互不依赖：
 *   compileToday()    → today.md（当天 sessions）
 *   compileWeek()     → week.md（过去7天滑动窗口）
 *   compileLongterm() → longterm.md（fold 周报到长期）
 *   compileFacts()    → facts.md（重要事实，继承上一版）
 *
 * assemble() 同步读取四个文件，拼成 memory.md。
 */

import fs from "fs";
import path from "path";
import type { LLMClient, SessionSummary, AssembledMemory } from "../../shared/types.js";
import { MEMORY_WINDOWS, MEMORY_LIMITS } from "../../shared/config.js";
import { fingerprint, atomicWrite, safeReadFile, getLogicalDay, nowISO } from "../../shared/utils.js";
import { SessionSummaryManager } from "./session-summary.js";

// ═══════════════════════════════════════
//  Prompt 模板
// ═══════════════════════════════════════

const PROMPTS = {
  today: {
    zh: `请把今天的对话摘要整理成一份"用户近况与大主题清单"。

提炼原则：
- 把同一主题/项目的多次往返归并为一件事，不要逐条流水账
- 时间标注用主时段（"上午/傍晚"或粗略 HH:MM 区间），不需精确到分钟
- 记忆的核心职责是维护用户模型，优先记录用户是谁、喜欢什么、在意什么、最近关注什么
- 工作相关内容只允许保留到大主题层级：只写用户最近关注的领域/项目/主题，不写该主题里的细节

不要记录：执行步骤、文件名、工具、命令、具体方案、助手的具体产出内容。

输出 3-5 条粗颗粒事件，每条 1-2 句。最多 300 字。不要输出 Markdown 标题。`,

    en: `Distill today's conversation summaries into a "user-current-state and broad-theme list".

Principles:
- Merge multiple back-and-forth on the same topic into ONE event
- Memory's core job is to maintain a user model: who the user is, what they like, what they care about
- Work-related content may only be kept at the broad-theme level

Do NOT record: execution steps, filenames, tools, specific solutions, assistant output details.

Output 3-5 coarse events, 1-2 sentences each. Max 180 words. No Markdown headings.`,
  },

  week: {
    zh: `请把过去 7 天的对话摘要整理成一份"本周用户主题概要"。

到 week 这一层，记录已经是粗线条的了。它不是"每天发生的事"的集合，而是归纳用户这一周大致在关注什么、投入什么、发生了什么重要变化。

提炼层级：
- 持续性的关注主题放最前
- 够分量的个人近况、创作主题、关系变化次之
- 时间用模糊表述（"周初/前几天/这两天"）

不要保留：执行步骤、具体方案、工具偏好、来回修改、助手产出内容。

输出 3-5 条本周主题/事件。最多 400 字。不要输出 Markdown 标题。`,

    en: `Distill the past 7 days' conversation summaries into a "weekly user-theme overview".

At the week layer, distill what the user was broadly focused on, invested in, and what important changes happened.

Do NOT keep: execution steps, specific solutions, tool preferences, revisions, assistant output.

Output 3-5 weekly themes/events. Max 240 words. No Markdown headings.`,
  },

  longterm: {
    zh: `请把以下内容整合成一份长期用户画像记录。

到 longterm 这一层，只保留"如果一年后回看仍然适合用来理解用户这个人"的内容：
- 用户的身份、人格特质、审美、兴趣、价值取向
- 用户长期喜欢或讨厌的事物
- 用户长期关系和稳定生活背景
- 用户持续关注或投入的长期方向

去掉：具体任务、工作方式、工具习惯、助手产出、任何"这周/那周"级别的细节。

最多 400 字。不要输出 Markdown 标题。`,

    en: `Consolidate the following into a long-term user-profile record.

Keep only what would still help understand the user as a person "if reviewed a year from now":
- Identity, personality traits, aesthetics, interests, values
- Long-term likes/dislikes, relationships, stable life background
- Persistent focus directions

Remove: specific tasks, work style, tool habits, assistant output, any "this week" level details.

Max 240 words. No Markdown headings.`,
  },

  facts: {
    zh: "将以下重要事实去重合并（200字以内）。只保留稳定的、跨时间有效的用户画像。矛盾时以最新为准。不要输出 Markdown 标题。",
    en: "Deduplicate and merge the following key facts (under 120 words). Keep only stable, time-persistent user-profile facts. Prefer latest when conflicting. No Markdown headings.",
  },
} as const;

// ═══════════════════════════════════════
//  编译器
// ═══════════════════════════════════════

export class MemoryCompiler {
  private summaryManager: SessionSummaryManager;
  private llm: LLMClient;
  private memoryDir: string;
  private isZh: boolean;

  constructor(opts: {
    summaryManager: SessionSummaryManager;
    llm: LLMClient;
    memoryDir: string;
    locale?: string;
  }) {
    this.summaryManager = opts.summaryManager;
    this.llm = opts.llm;
    this.memoryDir = opts.memoryDir;
    this.isZh = !opts.locale || opts.locale.startsWith("zh");
    fs.mkdirSync(this.memoryDir, { recursive: true });
  }

  // ──────────── 编译今天 ────────────

  async compileToday(opts?: { since?: string }): Promise<"compiled" | "skipped"> {
    const outputPath = path.join(this.memoryDir, "today.md");
    const fpPath = outputPath + ".fingerprint";

    const { rangeStart } = getLogicalDay(MEMORY_WINDOWS.LOGICAL_DAY_HOUR);
    const sessions = this.summaryManager.getSummariesInRange(rangeStart, new Date());

    if (sessions.length === 0) {
      try { fs.unlinkSync(fpPath); } catch {}
      const cur = safeReadFile(outputPath, "");
      if (cur.length > 0) atomicWrite(outputPath, "");
      return "compiled";
    }

    const fpKeys = sessions.map(s => `${s.sessionId}:${s.updatedAt}`);
    const fp = fingerprint(fpKeys);
    if (this._isFresh(fpPath, fp) && fs.existsSync(outputPath)) return "skipped";

    const input = sessions.map(s => s.summary).join("\n\n---\n\n");
    const result = await this._compileLLM(input, this.isZh ? PROMPTS.today.zh : PROMPTS.today.en, MEMORY_LIMITS.TODAY_MAX_TOKENS);

    atomicWrite(outputPath, result);
    fs.writeFileSync(fpPath, fp, "utf-8");
    return "compiled";
  }

  // ──────────── 编译本周 ────────────

  async compileWeek(opts?: { since?: string }): Promise<"compiled" | "skipped"> {
    const outputPath = path.join(this.memoryDir, "week.md");
    const fpPath = outputPath + ".fingerprint";

    const now = new Date();
    const weekAgo = new Date(now.getTime() - MEMORY_WINDOWS.WEEK_MS);
    const sessions = this.summaryManager.getSummariesInRange(weekAgo, now);

    if (sessions.length === 0) {
      try { fs.unlinkSync(fpPath); } catch {}
      const cur = safeReadFile(outputPath, "");
      if (cur.length > 0) atomicWrite(outputPath, "");
      return "compiled";
    }

    const fpKeys = sessions.map(s => `${s.sessionId}:${s.updatedAt}`);
    const fp = fingerprint(fpKeys);
    if (this._isFresh(fpPath, fp) && fs.existsSync(outputPath)) return "skipped";

    const input = sessions.map(s => s.summary).join("\n\n---\n\n");
    const result = await this._compileLLM(input, this.isZh ? PROMPTS.week.zh : PROMPTS.week.en, MEMORY_LIMITS.WEEK_MAX_TOKENS);

    atomicWrite(outputPath, result);
    fs.writeFileSync(fpPath, fp, "utf-8");
    return "compiled";
  }

  // ──────────── 编译长期 ────────────

  async compileLongterm(): Promise<"compiled" | "skipped"> {
    const weekPath = path.join(this.memoryDir, "week.md");
    const longtermPath = path.join(this.memoryDir, "longterm.md");
    const fpPath = longtermPath + ".fingerprint";

    const weekContent = safeReadFile(weekPath, "").trim();
    if (!weekContent) return "skipped";

    const fp = fingerprint([weekContent]);
    if (this._isFresh(fpPath, fp) && fs.existsSync(longtermPath)) return "skipped";

    const prevLongterm = safeReadFile(longtermPath, "").trim();
    const input = prevLongterm
      ? (this.isZh
          ? `## 上一份长期情况\n\n${prevLongterm}\n\n## 本周新增\n\n${weekContent}`
          : `## Previous long-term context\n\n${prevLongterm}\n\n## This week's additions\n\n${weekContent}`)
      : weekContent;

    const result = await this._compileLLM(input, this.isZh ? PROMPTS.longterm.zh : PROMPTS.longterm.en, MEMORY_LIMITS.LONGTERM_MAX_TOKENS);

    atomicWrite(longtermPath, result);
    fs.writeFileSync(fpPath, fp, "utf-8");
    return "compiled";
  }

  // ──────────── 编译事实 ────────────

  async compileFacts(): Promise<"compiled" | "skipped"> {
    const outputPath = path.join(this.memoryDir, "facts.md");

    const prevFacts = safeReadFile(outputPath, "").trim();
    const thirtyDaysAgo = new Date(Date.now() - MEMORY_WINDOWS.FACTS_WINDOW_DAYS * 86400000);
    const sessions = this.summaryManager.getSummariesInRange(thirtyDaysAgo, new Date());

    const factParts: string[] = [];
    for (const s of sessions) {
      if (!s.summary) continue;
      const m = s.summary.match(/##\s*重要事实\s*\n([\s\S]*?)(?=\n##|$)/);
      if (m) {
        const text = m[1].trim();
        if (text && text !== "无") factParts.push(text);
      }
    }

    if (factParts.length === 0) {
      if (!prevFacts) atomicWrite(outputPath, "");
      return "compiled";
    }

    const combined = prevFacts ? `${prevFacts}\n${factParts.join("\n")}` : factParts.join("\n");
    const result = await this._compileLLM(combined, this.isZh ? PROMPTS.facts.zh : PROMPTS.facts.en, MEMORY_LIMITS.FACTS_MAX_TOKENS);

    atomicWrite(outputPath, result);
    return "compiled";
  }

  // ──────────── 组装 ────────────

  assemble(): AssembledMemory {
    const read = (name: string) => {
      const raw = safeReadFile(path.join(this.memoryDir, name), "").trim();
      return raw || (this.isZh ? "（暂无）" : "(none)");
    };

    const facts = read("facts.md");
    const today = read("today.md");
    const week = read("week.md");
    const longterm = read("longterm.md");

    const section = (title: string, content: string) => `## ${title}\n\n${content}`;
    const raw = [
      section(this.isZh ? "重要事实" : "Key facts", facts),
      section(this.isZh ? "今天" : "Today", today),
      section(this.isZh ? "本周早些时候" : "Earlier this week", week),
      section(this.isZh ? "长期情况" : "Long-term context", longterm),
    ].join("\n\n") + "\n";

    const assembled: AssembledMemory = { facts, today, week, longterm, raw };
    atomicWrite(path.join(this.memoryDir, "memory.md"), raw);
    return assembled;
  }

  // ──────────── 全量编译 ────────────

  async compileAll(): Promise<AssembledMemory> {
    await this.compileToday();
    await this.compileWeek();
    await this.compileLongterm();
    await this.compileFacts();
    return this.assemble();
  }

  // ──────────── 内部 ────────────

  private _isFresh(fpPath: string, fp: string): boolean {
    try {
      return fs.readFileSync(fpPath, "utf-8").trim() === fp;
    } catch {
      return false;
    }
  }

  private async _compileLLM(input: string, systemPrompt: string, maxTokens: number): Promise<string> {
    const result = await this.llm.text(input, { systemPrompt, maxTokens, temperature: 0.3 });
    return result.trim();
  }
}

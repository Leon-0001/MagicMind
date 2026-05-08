/**
 * core/memory/index.ts — 记忆系统统一导出
 */

export { FactStore } from "./fact-store.js";
export { SessionSummaryManager } from "./session-summary.js";
export { MemoryCompiler } from "./compiler.js";

import fs from "fs";
import path from "path";
import type { LLMClient, AssembledMemory } from "../../shared/types.js";
import { safeReadFile } from "../../shared/utils.js";
import { FactStore } from "./fact-store.js";
import { SessionSummaryManager } from "./session-summary.js";
import { MemoryCompiler } from "./compiler.js";

/**
 * 记忆系统：一站式创建
 *
 * @param dataDir - 数据根目录（如 ~/.magicmind/agent）
 * @param llm - LLM 客户端（用于记忆编译）
 */
export function createMemorySystem(dataDir: string, llm: LLMClient, locale?: string) {
  const memoryDir = path.join(dataDir, "memory");
  fs.mkdirSync(memoryDir, { recursive: true });

  const factStore = new FactStore(path.join(memoryDir, "facts.db"));
  const summaryManager = new SessionSummaryManager(dataDir);
  const compiler = new MemoryCompiler({ summaryManager, llm, memoryDir, locale });

  /** 读取当前组装好的记忆全文 */
  function getMemory(): string {
    return safeReadFile(path.join(memoryDir, "memory.md"), "");
  }

  /** 读取记忆并编译（如果需要） */
  async function ensureMemory(): Promise<AssembledMemory> {
    return compiler.compileAll();
  }

  return {
    factStore,
    summaryManager,
    compiler,
    getMemory,
    ensureMemory,
  };
}

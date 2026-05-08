/**
 * tests/needs-decomposition.test.ts — 分解过滤器测试
 *
 * 验证 needsDecomposition 能正确区分"需要分解"和"不需要分解"的输入。
 */

import { describe, it, expect } from "vitest";
import { needsDecomposition } from "../src/core/thinking/decomposer.js";

describe("needsDecomposition", () => {

  describe("应该分解（模糊想法/复杂问题）", () => {
    const shouldDecompose = [
      "我想开一家咖啡店",
      "你认为咖啡店应该怎么开",
      "我想在大学城开咖啡店，你觉得怎么样",
      "帮我规划一下未来三年的职业发展",
      "如何提高团队的协作效率",
      "帮我分析一下 React 和 Vue 各自的优势",
      "我想做一个个人知识库系统，有什么建议",
    ];

    for (const input of shouldDecompose) {
      it(`✓ 「${input}」→ 分解`, () => {
        expect(needsDecomposition(input)).toBe(true);
      });
    }
  });

  describe("不应该分解（简单算术）", () => {
    const mathQuestions = [
      "一加一等于几",
      "三乘五等于多少",
      "100除以4等于几",
      "二加三等于几",
    ];

    for (const input of mathQuestions) {
      it(`✓ 「${input}」→ 跳过`, () => {
        expect(needsDecomposition(input)).toBe(false);
      });
    }
  });

  describe("不应该分解（简单事实）", () => {
    const factualQuestions = [
      "谁发明了电话",
      "地球到月球有多远",
      "Python是什么语言",
      "JavaScript是什么",
    ];

    for (const input of factualQuestions) {
      it(`✓ 「${input}」→ 跳过`, () => {
        expect(needsDecomposition(input)).toBe(false);
      });
    }
  });

  describe("不应该分解（短问句/疑问词结尾）", () => {
    const shortQuestions = [
      "好吃吗",
      "去不去呢",
      "这个方案好不好",
      "你能不能帮我看看",
    ];

    for (const input of shortQuestions) {
      it(`✓ 「${input}」→ 跳过`, () => {
        expect(needsDecomposition(input)).toBe(false);
      });
    }
  });

  describe("不应该分解（明确任务指令）", () => {
    const directTasks = [
      "帮我写个排序函数",
      "帮我改一下这段代码",
      "帮我查一下错误日志",
      "run npm install",
    ];

    for (const input of directTasks) {
      it(`✓ 「${input}」→ 跳过`, () => {
        expect(needsDecomposition(input)).toBe(false);
      });
    }
  });

  describe("不应该分解（问候）", () => {
    const greetings = [
      "你好",
      "hi",
      "hello",
      "早安",
    ];

    for (const input of greetings) {
      it(`✓ 「${input}」→ 跳过`, () => {
        expect(needsDecomposition(input)).toBe(false);
      });
    }
  });

  describe("不应该分解（太短）", () => {
    const tooShort = [
      "ok",
      "好",
      "嗯",
      "hi",
    ];

    for (const input of tooShort) {
      it(`✓ 「${input}」→ 跳过（太短）`, () => {
        expect(needsDecomposition(input)).toBe(false);
      });
    }
  });
});

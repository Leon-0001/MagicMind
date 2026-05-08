/**
 * tests/tool-router.test.ts — 工具路由测试
 *
 * 验证 routeTool 能正确识别工具触发词，且不误触发。
 */

import { describe, it, expect } from "vitest";
import { routeTool } from "../src/core/tools/router.js";

describe("routeTool", () => {

  describe("应该路由到工具", () => {
    it("提醒我 → task_create", () => {
      const result = routeTool("提醒我明天下午三点开会");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("task_create");
      expect(result.toolCall!.params.title).toContain("开会");
    });

    it("加个任务 → task_create", () => {
      const result = routeTool("加个任务：写周报");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("task_create");
    });

    it("看看任务列表 → task_list", () => {
      const result = routeTool("看看任务列表");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("task_list");
    });

    it("看看待办 → task_list", () => {
      const result = routeTool("看看待办");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("task_list");
    });

    it("待办列表 → task_list", () => {
      const result = routeTool("待办列表");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("task_list");
    });

    it("任务做完了 → task_complete", () => {
      const result = routeTool("写周报做完了");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("task_complete");
    });

    it("查一下 → web_search", () => {
      const result = routeTool("查一下 React 19 的新特性");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("web_search");
      expect(result.toolCall!.params.query).toContain("React 19");
    });

    it("搜一下 → web_search", () => {
      const result = routeTool("搜一下 DeepSeek API 文档");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("web_search");
    });

    it("搜索怎么样 → web_search", () => {
      const result = routeTool("Python 怎么样");
      expect(result.toolCall).not.toBeNull();
      expect(result.toolCall!.tool).toBe("web_search");
    });
  });

  describe("不应该路由到工具", () => {
    const noToolCases = [
      "一加一等于几",
      "我想开一家咖啡店",
      "你好",
      "帮我写个排序函数",
      "今天天气不错",
    ];

    for (const input of noToolCases) {
      it(`「${input}」→ 无工具`, () => {
        const result = routeTool(input);
        expect(result.toolCall).toBeNull();
      });
    }
  });
});

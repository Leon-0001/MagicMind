import { routeTool } from "../core/tools/router.js";
import { needsDecomposition } from "../core/thinking/decomposer.js";

const tests = [
  "提醒我今天下午15点39开会",
  "查一下 Tauri 和 Electron 的区别",
  "看看任务列表",
  "周报做完了",
  "我想开一家咖啡店",
  "你好",
  "帮我写个排序函数",
];

for (const t of tests) {
  const route = routeTool(t);
  const needs = needsDecomposition(t);
  const path = route.toolCall ? `工具:${route.toolCall.tool}` : needs ? "分解" : "对话";
  console.log(`  ${path.padEnd(18)}「${t}」`);
}

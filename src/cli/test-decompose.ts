import { needsDecomposition } from "../core/thinking/decomposer.js";

const tests = [
  ["你好，你是哪个模型，介绍一下你自己", false],
  ["你是谁", false],
  ["你好", false],
  ["什么是微服务", false],
  ["我想开一家咖啡店", true],
  ["我想做一个能让人们交换技能的平台", true],
  ["帮我写一个排序函数", false],
  ["帮我把函数改成 async", false],
];

for (const [input, expected] of tests) {
  const got = needsDecomposition(input as string);
  const ok = got === expected ? "✓" : "✗";
  console.log(`  ${ok} 「${input}」→ ${got ? "分解" : "直接"} (expected ${expected ? "分解" : "直接"})`);
}

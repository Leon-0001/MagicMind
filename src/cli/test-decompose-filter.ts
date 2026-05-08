/**
 * test-decompose-filter.ts — 验证分解过滤器
 */

import { needsDecomposition } from "../core/thinking/decomposer.js";

const C = {
  reset: "\x1b[0m", green: "\x1b[32m", red: "\x1b[31m",
  cyan: "\x1b[36m", dim: "\x1b[90m", bold: "\x1b[1m",
};

const cases: [string, boolean][] = [
  // 应该分解的
  ["我想开一家咖啡店", true],
  ["你认为咖啡店应该怎么开", true],
  ["我想在大学城开咖啡店，你觉得怎么样", true],
  ["帮我规划一下未来三年的职业发展", true],
  ["如何提高团队的协作效率", true],

  // 不应该分解的（修复目标）
  ["一加一等于几", false],           // 中文算术
  ["三乘五等于多少", false],         // 中文算术
  ["100除以4等于几", false],         // 数字算术
  ["谁发明了电话", false],           // 短事实
  ["地球到月球有多远", false],       // 短事实
  ["Python是什么语言", false],       // 定义
  ["JavaScript是什么", false],       // 定义
  ["好吃吗", false],                 // 短问句
  ["去不去呢", false],               // 短问句
  ["你好", false],                   // 问候
  ["帮我写个排序函数", false],       // 明确任务
  ["这个方案好不好", false],         // 是否类
  ["你能不能帮我看看", false],       // 能不能
];

console.log(`${C.cyan}=== 分解过滤器测试 ===${C.reset}\n`);

let pass = 0;
let fail = 0;

for (const [input, expected] of cases) {
  const result = needsDecomposition(input);
  const ok = result === expected;
  const icon = ok ? `${C.green}✓${C.reset}` : `${C.red}✗${C.reset}`;
  const label = expected ? "分解" : "跳过";
  const actual = result ? "分解" : "跳过";

  if (ok) {
    pass++;
    console.log(`  ${icon} 「${input}」→ ${actual}`);
  } else {
    fail++;
    console.log(`  ${icon} 「${input}」→ ${actual}（期望：${label}）`);
  }
}

console.log(`\n${C.bold}结果：${pass}/${pass + fail} 通过${C.reset}`);
if (fail > 0) {
  console.log(`${C.red}${fail} 个用例失败${C.reset}`);
}

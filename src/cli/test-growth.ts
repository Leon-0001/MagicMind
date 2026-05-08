/**
 * test-growth.ts — 验证增长引擎
 */

import os from "os";
import path from "path";
import { GrowthEngine } from "../core/growth/index.js";

const C = {
  reset: "\x1b[0m", green: "\x1b[32m", cyan: "\x1b[36m",
  yellow: "\x1b[33m", bold: "\x1b[1m", dim: "\x1b[90m",
};

async function main() {
  const dataDir = path.join(os.tmpdir(), "mm-growth-test");
  const engine = new GrowthEngine(dataDir);

  console.log(`${C.cyan}=== 增长引擎测试 ===${C.reset}\n`);

  // 模拟一系列交互
  const interactions = [
    { intent: "task", rhythm: "fast", input: "提醒我明天开会", tool: "task_create" },
    { intent: "task", rhythm: "fast", input: "看看任务列表", tool: "task_list" },
    { intent: "exploration", rhythm: "normal", input: "查一下 Tauri 和 Electron 的区别", tool: "web_search" },
    { intent: "exploration", rhythm: "slow", input: "我想开一家咖啡店", tool: null },
    { intent: "task", rhythm: "fast", input: "帮我写个排序函数", tool: null },
    { intent: "emotional", rhythm: "companion", input: "今天好累啊", tool: null },
    { intent: "exploration", rhythm: "slow", input: "怎么做个人知识库", tool: null },
    { intent: "task", rhythm: "normal", input: "写一篇技术博客", tool: null },
  ];

  console.log(`${C.bold}[1/4] 记录交互${C.reset}`);
  for (const inter of interactions) {
    const milestones = engine.log({
      timestamp: new Date().toISOString(),
      intent: inter.intent,
      rhythm: inter.rhythm,
      inputLength: inter.input.length,
      responseLength: 80 + Math.floor(Math.random() * 100),
      toolUsed: inter.tool,
      decompositionUsed: inter.input.includes("咖啡") || inter.input.includes("知识库"),
      topicHint: inter.input.slice(0, 15),
    });
    if (milestones.length > 0) {
      for (const m of milestones) {
        console.log(`  ${C.yellow}🏆 ${m.description}${C.reset}`);
      }
    }
  }
  console.log(`  ${C.green}✓${C.reset} 已记录 ${interactions.length} 次交互\n`);

  // 风格提示
  console.log(`${C.bold}[2/4] 风格提示${C.reset}`);
  const hints = engine.getStyleHints();
  if (hints) {
    console.log(`  响应长度偏好：${hints.preferredResponseLength}`);
    console.log(`  语气偏好：${hints.preferredTone}`);
    console.log(`  喜欢框架化思考：${hints.wantsFramework ? "是" : "否"}`);
    console.log(`  偏好快速执行：${hints.prefersQuickAction ? "是" : "否"}`);
    console.log(`  关注话题：${hints.topicFocus.join("、") || "暂无"}`);
  } else {
    console.log(`  ${C.dim}交互太少，暂无风格提示${C.reset}`);
  }
  console.log("");

  // 成长报告
  console.log(`${C.bold}[3/4] 成长报告${C.reset}`);
  const report = engine.getReport();
  console.log(`  关系亲密度：${engine.rapportDescription(report.rapport)}（${report.rapportProgress}%）`);
  console.log(`  总交互：${report.totalInteractions} 次`);
  console.log(`  里程碑：${report.milestones.length} 个`);
  for (const m of report.milestones) {
    console.log(`    🏆 ${m.description}`);
  }
  console.log("");

  // 行为模式
  console.log(`${C.bold}[4/4] 行为模式${C.reset}`);
  const p = report.pattern;
  console.log(`  意图分布：${JSON.stringify(p.intentDistribution)}`);
  console.log(`  节奏偏好：${JSON.stringify(p.rhythmPreference)}`);
  console.log(`  工具使用：${JSON.stringify(p.toolUsage)}`);
  console.log(`  分解使用率：${(p.decompositionRate * 100).toFixed(0)}%`);
  console.log(`  平均输入长度：${p.avgInputLength} 字`);

  engine.close();
  console.log(`\n${C.green}全部测试完成。${C.reset}`);
}

main().catch(console.error);

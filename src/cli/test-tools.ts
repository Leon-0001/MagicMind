/**
 * test-tools.ts — 验证工具系统
 */

import { ToolRegistry, ToolExecutor, routeTool, webSearchTool, createTaskTools } from "../core/tools/index.js";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[90m",
  green: "\x1b[32m",
  cyan: "\x1b[36m",
  yellow: "\x1b[33m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
};

async function main() {
  console.log(`${C.cyan}=== 工具系统测试 ===${C.reset}\n`);

  // ── 1. 工具注册 ──
  console.log(`${C.bold}[1/5] 工具注册${C.reset}`);
  const registry = new ToolRegistry();
  registry.register(webSearchTool);
  const { mkdtempSync } = await import("fs");
  const { tmpdir } = await import("os");
  const tmpDir = mkdtempSync(`${tmpdir()}\\mm-test-`);
  registry.registerAll(createTaskTools(tmpDir));
  console.log(`  ${C.green}✓${C.reset} 已注册 ${registry.size} 个工具：${registry.names.join(", ")}`);

  // ── 2. 工具描述（prompt 注入用） ──
  console.log(`\n${C.bold}[2/5] 工具描述${C.reset}`);
  const desc = registry.toPromptDescription();
  console.log(`  ${C.dim}${desc}${C.reset}`);

  // ── 3. 工具路由 ──
  console.log(`\n${C.bold}[3/5] 工具路由${C.reset}`);
  const routeTests = [
    { input: "查一下 DeepSeek 最近出了什么新模型", expectTool: "web_search" },
    { input: "帮我搜一下 AI agent 框架", expectTool: "web_search" },
    { input: "提醒我周五交报告", expectTool: "task_create" },
    { input: "加个任务：写周报", expectTool: "task_create" },
    { input: "看看任务列表", expectTool: "task_list" },
    { input: "周报做完了", expectTool: "task_complete" },
    { input: "你好", expectTool: null },
    { input: "帮我写个函数", expectTool: null },
  ];

  for (const t of routeTests) {
    const route = routeTool(t.input);
    const actual = route.toolCall?.tool || null;
    const ok = actual === t.expectTool ? `${C.green}✓${C.reset}` : `✗ (got ${actual})`;
    console.log(`  ${ok} 「${t.input}」→ ${actual || "无工具"}`);
  }

  // ── 4. 任务工具执行 ──
  console.log(`\n${C.bold}[4/5] 任务工具执行${C.reset}`);
  const executor = new ToolExecutor(registry);

  // 创建任务
  const r1 = await executor.execute({ tool: "task_create", params: { title: "写周报", due_date: "周五" } });
  console.log(`  ${r1.success ? C.green + "✓" : C.red + "✗"}${C.reset} ${r1.content}`);

  const r2 = await executor.execute({ tool: "task_create", params: { title: "回复客户邮件", priority: "high" } });
  console.log(`  ${r2.success ? C.green + "✓" : C.red + "✗"}${C.reset} ${r2.content}`);

  const r3 = await executor.execute({ tool: "task_create", params: { title: "整理文档" } });
  console.log(`  ${r3.success ? C.green + "✓" : C.red + "✗"}${C.reset} ${r3.content}`);

  // 列出任务
  const r4 = await executor.execute({ tool: "task_list", params: { status: "pending" } });
  console.log(`  ${r4.success ? C.green + "✓" : C.red + "✗"}${C.reset} ${r4.content}`);

  // 完成任务
  const r5 = await executor.execute({ tool: "task_complete", params: { query: "周报" } });
  console.log(`  ${r5.success ? C.green + "✓" : C.red + "✗"}${C.reset} ${r5.content}`);

  // 再次列出
  const r6 = await executor.execute({ tool: "task_list", params: { status: "pending" } });
  console.log(`  ${r6.success ? C.green + "✓" : C.red + "✗"}${C.reset} ${r6.content}`);

  // ── 5. 调用日志 ──
  console.log(`\n${C.bold}[5/5] 调用日志${C.reset}`);
  const logs = executor.getLogs(5);
  for (const log of logs) {
    console.log(`  ${C.dim}${log.tool} → ${log.duration}ms${C.reset}`);
  }

  console.log(`\n${C.green}全部测试完成。${C.reset}`);
}

main().catch(console.error);

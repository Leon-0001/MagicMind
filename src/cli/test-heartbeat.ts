/**
 * test-heartbeat.ts — 验证心跳系统
 */

import os from "os";
import path from "path";
import { HeartbeatEngine } from "../core/heartbeat/index.js";

const C = {
  reset: "\x1b[0m", green: "\x1b[32m", cyan: "\x1b[36m",
  yellow: "\x1b[33m", bold: "\x1b[1m", dim: "\x1b[90m",
};

async function main() {
  const dataDir = path.join(os.tmpdir(), "mm-heartbeat-test");

  console.log(`${C.cyan}=== 心跳系统测试 ===${C.reset}\n`);

  // [1/3] 手动触发心跳检查
  console.log(`${C.bold}[1/3] 手动触发心跳检查${C.reset}`);
  const engine = new HeartbeatEngine(dataDir, { tickMs: 5_000 });

  const msgs = await engine.runOnce();
  if (msgs.length === 0) {
    console.log(`  ${C.dim}无提醒（临时目录中没有待办任务）${C.reset}`);
  } else {
    for (const m of msgs) {
      console.log(`  ${C.cyan}[心跳]${C.reset} ${m}`);
    }
  }
  console.log("");

  // [2/3] 启动心跳引擎，监听事件
  console.log(`${C.bold}[2/3] 启动心跳引擎（1 秒后收到第一次事件）${C.reset}`);
  let alertReceived = false;

  engine.start({
    onAlert(message, taskName) {
      alertReceived = true;
      console.log(`  ${C.cyan}[${taskName}]${C.reset} ${message}`);
    },
    onTick() {
      // 静默
    },
  });

  console.log(`  运行中：${engine.isRunning}`);
  console.log(`  任务数：${engine.taskCount}`);

  // 等待 2 秒让心跳触发一次
  await new Promise(r => setTimeout(r, 2_000));

  engine.stop();
  console.log(`  已停止：${!engine.isRunning}`);
  console.log("");

  // [3/3] touch 机制
  console.log(`${C.bold}[3/3] touch 机制${C.reset}`);
  const engine2 = new HeartbeatEngine(dataDir);
  engine2.touch(); // 重置空闲计时器
  console.log(`  ${C.green}✓${C.reset} touch() 调用成功`);
  console.log("");

  console.log(`${C.green}全部测试完成。${C.reset}`);
}

main().catch(console.error);

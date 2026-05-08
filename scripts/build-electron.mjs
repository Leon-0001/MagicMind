/**
 * scripts/build-electron.mjs — 构建 Electron 主进程
 *
 * 使用 esbuild 将 TypeScript 主进程打包为单个 JS 文件
 */

import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "fs";

// 打包主进程
await build({
  entryPoints: ["electron/main.ts"],
  bundle: true,
  outfile: "dist-electron/main.js",
  format: "esm",
  platform: "node",
  target: "node20",
  external: ["electron", "better-sqlite3"],
  sourcemap: true,
  packages: "external", // 所有 node_modules 保持外部引用
});

// 复制 preload 脚本
mkdirSync("dist-electron", { recursive: true });
copyFileSync("electron/preload.cjs", "dist-electron/preload.cjs");

console.log("✓ Electron build complete → dist-electron/");

/**
 * core/tools/index.ts — 工具系统统一导出
 */

export { ToolRegistry } from "./registry.js";
export { ToolExecutor } from "./executor.js";
export { routeTool } from "./router.js";
export { webSearchTool } from "./web-search.js";
export { createTaskTools } from "./task-manager.js";

export type { ToolDefinition, ToolParam, ToolResult, ToolCall, ToolCallLog } from "./types.js";
export type { RouteResult } from "./router.js";

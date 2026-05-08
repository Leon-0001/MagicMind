/**
 * core/tools/executor.ts — 工具执行器
 *
 * 负责：调用工具、错误处理、结果格式化、调用日志。
 * 设计原则：执行器不知道工具的具体实现，只负责调度。
 */

import type { ToolDefinition, ToolResult, ToolCall, ToolCallLog } from "./types.js";
import type { ToolRegistry } from "./registry.js";
import { nowISO } from "../../shared/utils.js";

export class ToolExecutor {
  private _registry: ToolRegistry;
  private _logs: ToolCallLog[] = [];
  private _maxLogs: number;

  constructor(registry: ToolRegistry, opts?: { maxLogs?: number }) {
    this._registry = registry;
    this._maxLogs = opts?.maxLogs ?? 100;
  }

  /** 执行工具调用 */
  async execute(call: ToolCall): Promise<ToolResult> {
    const tool = this._registry.get(call.tool);
    if (!tool) {
      return {
        success: false,
        content: "",
        error: `未知工具：${call.tool}`,
      };
    }

    // 参数校验
    const validation = this._validateParams(tool, call.params);
    if (!validation.valid) {
      return {
        success: false,
        content: "",
        error: `参数错误：${validation.error}`,
      };
    }

    // 填充默认值
    const params = this._applyDefaults(tool, call.params);

    // 执行
    const start = Date.now();
    let result: ToolResult;
    try {
      result = await tool.handler(params);
    } catch (err: any) {
      result = {
        success: false,
        content: "",
        error: `工具执行异常：${err.message}`,
      };
    }
    const duration = Date.now() - start;

    // 记录日志
    this._logs.push({
      tool: call.tool,
      params,
      result,
      duration,
      timestamp: nowISO(),
    });
    if (this._logs.length > this._maxLogs) {
      this._logs.shift();
    }

    return result;
  }

  /** 获取最近的调用日志 */
  getLogs(count: number = 10): ToolCallLog[] {
    return this._logs.slice(-count);
  }

  /** 清空日志 */
  clearLogs(): void {
    this._logs = [];
  }

  /** 参数校验 */
  private _validateParams(
    tool: ToolDefinition,
    params: Record<string, any>
  ): { valid: boolean; error?: string } {
    for (const p of tool.params) {
      if (p.required && !(p.name in params)) {
        return { valid: false, error: `缺少必填参数：${p.name}` };
      }
      if (p.name in params) {
        const val = params[p.name];
        if (p.type === "number" && typeof val !== "number") {
          // 尝试转换
          const num = Number(val);
          if (isNaN(num)) {
            return { valid: false, error: `参数 ${p.name} 应为数字` };
          }
          params[p.name] = num;
        }
        if (p.type === "boolean" && typeof val !== "boolean") {
          params[p.name] = val === "true" || val === true;
        }
      }
    }
    return { valid: true };
  }

  /** 填充默认值 */
  private _applyDefaults(
    tool: ToolDefinition,
    params: Record<string, any>
  ): Record<string, any> {
    const result = { ...params };
    for (const p of tool.params) {
      if (!(p.name in result) && p.default !== undefined) {
        result[p.name] = p.default;
      }
    }
    return result;
  }
}

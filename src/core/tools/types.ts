/**
 * core/tools/types.ts — 工具系统类型定义
 *
 * 工具是 Agent 从「能想」到「能做」的桥梁。
 * 每个工具都声明自己需要什么参数、做什么事、返回什么结果。
 */

/** 工具参数定义 */
export interface ToolParam {
  name: string;
  type: "string" | "number" | "boolean";
  description: string;
  required: boolean;
  default?: string | number | boolean;
}

/** 工具定义 */
export interface ToolDefinition {
  /** 唯一标识 */
  name: string;
  /** 人类可读描述（也会注入给 LLM） */
  description: string;
  /** 参数列表 */
  params: ToolParam[];
  /** 执行函数 */
  handler: (params: Record<string, any>) => Promise<ToolResult>;
}

/** 工具执行结果 */
export interface ToolResult {
  /** 是否成功 */
  success: boolean;
  /** 结果内容（给 LLM 看的，要精简） */
  content: string;
  /** 原始数据（程序用的，不给 LLM） */
  data?: any;
  /** 错误信息 */
  error?: string;
}

/** 工具调用请求 */
export interface ToolCall {
  tool: string;
  params: Record<string, any>;
}

/** 工具调用日志 */
export interface ToolCallLog {
  tool: string;
  params: Record<string, any>;
  result: ToolResult;
  duration: number;
  timestamp: string;
}

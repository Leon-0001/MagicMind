/**
 * core/tools/registry.ts — 工具注册表
 *
 * 统一管理所有工具的注册、查找和描述生成。
 * 设计原则：注册表是静态的，不执行工具，只负责管理元信息。
 */

import type { ToolDefinition, ToolParam } from "./types.js";

export class ToolRegistry {
  private _tools = new Map<string, ToolDefinition>();

  /** 注册工具 */
  register(tool: ToolDefinition): void {
    if (this._tools.has(tool.name)) {
      throw new Error(`Tool "${tool.name}" already registered`);
    }
    this._tools.set(tool.name, tool);
  }

  /** 批量注册 */
  registerAll(tools: ToolDefinition[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  /** 按名称查找工具 */
  get(name: string): ToolDefinition | undefined {
    return this._tools.get(name);
  }

  /** 所有已注册工具名称 */
  get names(): string[] {
    return [...this._tools.keys()];
  }

  /** 工具数量 */
  get size(): number {
    return this._tools.size;
  }

  /**
   * 生成工具描述（用于注入 system prompt）
   *
   * 格式精简，节省 token：
   *   tool_name — 描述 (参数: name1, name2)
   */
  toPromptDescription(): string {
    const lines: string[] = [];
    for (const tool of this._tools.values()) {
      const params = tool.params
        .filter(p => p.required)
        .map(p => p.name)
        .join(", ");
      const paramHint = params ? ` (参数: ${params})` : "";
      lines.push(`${tool.name} — ${tool.description}${paramHint}`);
    }
    return lines.join("\n");
  }

  /**
   * 生成工具的详细 schema（用于 LLM function calling）
   */
  toSchema(): Array<{
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, any>;
      required: string[];
    };
  }> {
    return [...this._tools.values()].map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: {
        type: "object" as const,
        properties: Object.fromEntries(
          tool.params.map(p => [p.name, {
            type: p.type,
            description: p.description,
            ...(p.default !== undefined ? { default: p.default } : {}),
          }])
        ),
        required: tool.params.filter(p => p.required).map(p => p.name),
      },
    }));
  }
}

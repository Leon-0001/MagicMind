/**
 * core/tools/router.ts — 工具路由器
 *
 * 根据用户输入判断是否需要调用工具、调用哪个工具、传什么参数。
 * 设计原则：能用规则判断的不用 LLM，省 token。
 *
 * 路由策略：
 * 1. 规则匹配（快，零 token）
 * 2. 无法判断时返回 null（交给对话引擎处理）
 */

import type { ToolCall } from "./types.js";

// ═══════════════════════════════════════
//  Web 搜索触发规则
// ═══════════════════════════════════════

const SEARCH_PATTERNS = [
  // 明确的搜索请求
  /查一下(.{2,40})/,
  /搜索(.{2,40})/,
  /搜一下(.{2,40})/,
  /帮我查(.{2,40})/,
  /帮我搜(.{2,40})/,
  /search\s+(.+)/i,
  /look\s*up\s+(.+)/i,
  /google\s+(.+)/i,
  // 信息查询
  /(.{2,20})是什么[?？]?$/,
  /(.{2,20})最近(有什么|出了|更新了)/,
  /(.{2,20})怎么(用|玩|做|搞)/,
  /(.{2,20})哪里(有|能|可以)/,
  /(.{2,20})多少钱/,
  /(.{2,20})好不好/,
  /(.{2,20})怎么样[?？]?$/,
  // 新闻/资讯
  /最近有什么(新闻|消息|动态|更新)/,
  /今天有什么(新闻|大事)/,
  /(.{2,20})最新(消息|动态|进展)/,
];

// ═══════════════════════════════════════
//  任务管理触发规则
// ═══════════════════════════════════════

const TASK_CREATE_PATTERNS = [
  /提醒我(.{2,60})/,
  /记一下(.{2,60})/,
  /加个(任务|待办|todo)(.{0,60})/,
  /新建(任务|待办)(.{0,60})/,
  /我(要|需要)(.{2,30})(截止|deadline|到期)/,
  /(.{2,30})别忘了/,
  /别忘了(.{2,30})/,
  /remind\s+me\s+(.+)/i,
  /add\s+task\s+(.+)/i,
  /todo\s+(.+)/i,
];

const TASK_LIST_PATTERNS = [
  /我(有|还有)什么(任务|待办|事)/,
  /看看(任务|待办|todo)/,
  /(任务|待办)列表/,
  /list\s*(tasks?|todos?)/i,
  /my\s*tasks?/i,
  /what\s*(do\s+i|to)\s*do/i,
];

const TASK_COMPLETE_PATTERNS = [
  /(.{2,30})(做完了|完成了|搞定了|弄好了|done)/,
  /完成(.{2,30})/,
  /mark\s+(.+)\s+(as\s+)?done/i,
];

// ═══════════════════════════════════════
//  路由逻辑
// ═══════════════════════════════════════

export interface RouteResult {
  toolCall: ToolCall | null;
  /** 匹配到的模式描述（用于调试） */
  matchedPattern?: string;
}

/**
 * 根据用户输入判断是否需要调用工具
 *
 * 返回 null 表示不需要工具，走正常对话流程。
 */
export function routeTool(input: string): RouteResult {
  const text = input.trim();

  // ── 任务完成检测（优先，因为用户可能在对话中完成任务） ──
  for (const pattern of TASK_COMPLETE_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      const taskTitle = (match[1] || match[2] || "").trim();
      if (taskTitle.length >= 2) {
        return {
          toolCall: { tool: "task_complete", params: { query: taskTitle } },
          matchedPattern: pattern.source,
        };
      }
    }
  }

  // ── 任务创建检测 ──
  for (const pattern of TASK_CREATE_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      const content = (match[1] || match[2] || "").trim();
      if (content.length >= 2) {
        // 尝试提取时间
        const { title, due } = extractTaskTime(content);
        return {
          toolCall: {
            tool: "task_create",
            params: { title: title || content, due_date: due },
          },
          matchedPattern: pattern.source,
        };
      }
    }
  }

  // ── 任务列表检测 ──
  for (const pattern of TASK_LIST_PATTERNS) {
    if (pattern.test(text)) {
      return {
        toolCall: { tool: "task_list", params: { status: "pending" } },
        matchedPattern: pattern.source,
      };
    }
  }

  // ── Web 搜索检测 ──
  for (const pattern of SEARCH_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      const query = (match[1] || "").trim();
      if (query.length >= 2) {
        return {
          toolCall: { tool: "web_search", params: { query } },
          matchedPattern: pattern.source,
        };
      }
    }
  }

  return { toolCall: null };
}

// ═══════════════════════════════════════
//  辅助函数
// ═══════════════════════════════════════

/**
 * 从任务描述中提取时间信息
 * 例：「周五交报告」→ { title: "交报告", due: "周五" }
 */
function extractTaskTime(content: string): { title: string; due?: string } {
  const timePatterns = [
    { re: /(周[一二三四五六日天])/, format: "$1" },
    { re: /(明天|后天|大后天)/, format: "$1" },
    { re: /(\d{1,2}月\d{1,2}[日号])/, format: "$1" },
    { re: /(\d{4}[-/]\d{1,2}[-/]\d{1,2})/, format: "$1" },
    { re: /(下[个]?[周月])/, format: "$1" },
    { re: /(今晚|明晚|下午|上午)/, format: "$1" },
  ];

  for (const { re } of timePatterns) {
    const match = content.match(re);
    if (match) {
      // 从标题中移除时间部分
      const title = content.replace(re, "").trim();
      return { title: title || content, due: match[1] };
    }
  }

  return { title: content };
}

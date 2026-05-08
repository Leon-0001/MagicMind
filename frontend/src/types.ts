/**
 * frontend/src/types.ts — 前端类型定义
 */

export interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;
  meta?: {
    type?: "message" | "tool" | "decomposition" | "error";
    toolName?: string;
    toolResult?: string;
    decomposition?: Decomposition;
  };
}

export interface Decomposition {
  understanding: string;
  clarificationQuestions: string[];
  dimensions: Array<{
    name: string;
    description: string;
    options: string[];
    recommendation?: string;
  }>;
  constraints: string[];
  suggestedNextStep: string;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  status: string;
  priority: string;
  due_date: string | null;
  created_at: string;
}

export interface Stats {
  messageCount: number;
  contextTokens: number;
  memoryLoaded: boolean;
  tools: number;
  isReal: boolean;
  model: string;
}

// 暴露给渲染进程的 API 类型
export interface MagicMindAPI {
  sendMessage: (text: string) => Promise<{
    type: "message" | "tool" | "decomposition" | "error";
    content: string;
    toolName?: string;
    toolResult?: string;
    decomposition?: Decomposition;
  }>;
  getMemory: () => Promise<string>;
  remember: (fact: string) => Promise<{ success: boolean }>;
  getTasks: (status?: string) => Promise<{ success: boolean; content: string; data: Task[] }>;
  createTask: (task: { title: string; due_date?: string; priority?: string }) => Promise<{ success: boolean; content: string }>;
  completeTask: (query: string) => Promise<{ success: boolean; content: string }>;
  deleteTask: (query: string) => Promise<{ success: boolean; content: string }>;
  clearSession: () => Promise<{ success: boolean }>;
  getStats: () => Promise<Stats>;
}

declare global {
  interface Window {
    magicmind: MagicMindAPI;
  }
}

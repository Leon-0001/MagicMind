/**
 * frontend/src/store.ts — Zustand 全局状态
 */

import { create } from "zustand";
import type { Message, Task, Stats } from "./types";

interface AppState {
  // 消息
  messages: Message[];
  addMessage: (msg: Message) => void;
  clearMessages: () => void;

  // 任务
  tasks: Task[];
  setTasks: (tasks: Task[]) => void;

  // 状态
  isLoading: boolean;
  setLoading: (v: boolean) => void;

  // 统计
  stats: Stats | null;
  setStats: (s: Stats) => void;

  // 侧边栏
  sidebarOpen: boolean;
  sidebarTab: "tasks" | "memory";
  toggleSidebar: () => void;
  setSidebarTab: (tab: "tasks" | "memory") => void;

  // 记忆
  memory: string;
  setMemory: (m: string) => void;
}

export const useStore = create<AppState>((set) => ({
  messages: [],
  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),
  clearMessages: () => set({ messages: [] }),

  tasks: [],
  setTasks: (tasks) => set({ tasks }),

  isLoading: false,
  setLoading: (isLoading) => set({ isLoading }),

  stats: null,
  setStats: (stats) => set({ stats }),

  sidebarOpen: false,
  sidebarTab: "tasks",
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),

  memory: "",
  setMemory: (memory) => set({ memory }),
}));

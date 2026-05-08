/**
 * electron/preload.cjs — Electron 预加载脚本
 *
 * 通过 contextBridge 安全地暴露 IPC 接口给渲染进程
 */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("magicmind", {
  // 聊天
  sendMessage: (text) => ipcRenderer.invoke("chat:send", text),

  // 记忆
  getMemory: () => ipcRenderer.invoke("memory:get"),
  remember: (fact) => ipcRenderer.invoke("memory:remember", fact),

  // 任务
  getTasks: (status) => ipcRenderer.invoke("tasks:list", status || "pending"),
  createTask: (task) => ipcRenderer.invoke("tasks:create", task),
  completeTask: (query) => ipcRenderer.invoke("tasks:complete", query),
  deleteTask: (query) => ipcRenderer.invoke("tasks:delete", query),

  // 会话
  clearSession: () => ipcRenderer.invoke("session:clear"),
  getStats: () => ipcRenderer.invoke("session:stats"),
});

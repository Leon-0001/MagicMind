/**
 * frontend/src/components/Sidebar.tsx — 侧边栏（任务 + 记忆）
 */

import { useEffect } from "react";
import { useStore } from "../store";
import { api } from "../api";
import type { Task } from "../types";

export function Sidebar() {
  const {
    sidebarOpen, sidebarTab,
    setSidebarTab,
    tasks, setTasks,
    memory, setMemory,
  } = useStore();

  // 加载任务
  const loadTasks = async () => {
    try {
      const result = await api.getTasks("all");
      if (result.success && result.data) {
        setTasks(result.data);
      }
    } catch {}
  };

  // 加载记忆
  const loadMemory = async () => {
    try {
      const m = await api.getMemory();
      setMemory(m);
    } catch {}
  };

  useEffect(() => {
    if (sidebarOpen) {
      if (sidebarTab === "tasks") loadTasks();
      else loadMemory();
    }
  }, [sidebarOpen, sidebarTab]);

  // 完成任务
  const handleComplete = async (task: Task) => {
    if (task.status === "done") return;
    try {
      await api.completeTask(String(task.id));
      loadTasks();
    } catch {}
  };

  if (!sidebarOpen) return null;

  return (
    <div className="sidebar">
      {/* 标签页切换 */}
      <div className="sidebar-header">
        <button
          className={`sidebar-tab ${sidebarTab === "tasks" ? "active" : ""}`}
          onClick={() => setSidebarTab("tasks")}
        >
          ☐ 任务
        </button>
        <button
          className={`sidebar-tab ${sidebarTab === "memory" ? "active" : ""}`}
          onClick={() => setSidebarTab("memory")}
        >
          ◉ 记忆
        </button>
      </div>

      <div className="sidebar-content">
        {sidebarTab === "tasks" ? (
          <TaskList tasks={tasks} onComplete={handleComplete} />
        ) : (
          <MemoryPanel memory={memory} />
        )}
      </div>
    </div>
  );
}

// ── 任务列表 ──

function TaskList({ tasks, onComplete }: {
  tasks: Task[];
  onComplete: (t: Task) => void;
}) {
  if (tasks.length === 0) {
    return <div className="memory-empty">暂无任务</div>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {tasks.map((task) => (
        <div key={task.id} className="task-item" onClick={() => onComplete(task)}>
          <div className={`task-check ${task.status === "done" ? "done" : ""}`}>
            {task.status === "done" && "✓"}
          </div>
          <div className={`task-title ${task.status === "done" ? "done" : ""}`}>
            {task.title}
          </div>
          {task.due_date && <span className="task-due">{task.due_date}</span>}
          {task.priority !== "normal" && (
            <span className={`task-priority ${task.priority}`}>{task.priority}</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ── 记忆面板 ──

function MemoryPanel({ memory }: { memory: string }) {
  if (!memory) {
    return <div className="memory-empty">暂无记忆积累</div>;
  }

  return <div className="memory-text">{memory}</div>;
}

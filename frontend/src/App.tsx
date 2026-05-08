/**
 * frontend/src/App.tsx — 主布局
 */

import { useEffect } from "react";
import { useStore } from "./store";
import { ChatView } from "./components/ChatView";
import { Sidebar } from "./components/Sidebar";
import { api, isElectron } from "./api";

export default function App() {
  const { sidebarOpen, toggleSidebar, stats, setStats } = useStore();

  useEffect(() => {
    api.getStats().then(setStats).catch(() => {});
  }, []);

  return (
    <div className="app">
      {/* 侧边栏 */}
      <Sidebar />

      {/* 主区域 */}
      <div className="main-area">
        {/* 头部 */}
        <div className="header">
          <h1>✦ MagicMind</h1>
          <div className="header-actions">
            <button onClick={toggleSidebar}>
              {sidebarOpen ? "✕ 关闭" : "☰ 侧边栏"}
            </button>
          </div>
        </div>

        {/* 对话 */}
        <ChatView />

        {/* 状态栏 */}
        <div className="status-bar">
          <span className={`status-dot ${stats?.isReal ? "" : "offline"}`} />
          <span>{stats?.isReal ? "已连接" : "演示模式"}</span>
          <span>·</span>
          <span>{stats?.model || "—"}</span>
          <span>·</span>
          <span>消息 {stats?.messageCount || 0}</span>
          {stats?.contextTokens ? (
            <>
              <span>·</span>
              <span>~{stats.contextTokens} token</span>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

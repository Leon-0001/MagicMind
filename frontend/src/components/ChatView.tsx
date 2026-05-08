/**
 * frontend/src/components/ChatView.tsx — 对话界面
 */

import { useState, useRef, useEffect } from "react";
import { useStore } from "../store";
import { api } from "../api";
import { ThinkingCard } from "./ThinkingCard";
import type { Message } from "../types";

let msgId = 0;
function nextId() { return `msg-${++msgId}-${Date.now()}`; }

export function ChatView() {
  const { messages, addMessage, isLoading, setLoading, setStats } = useStore();
  const [input, setInput] = useState("");
  const chatRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // 自动滚动到底部
  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const send = async () => {
    const text = input.trim();
    if (!text || isLoading) return;
    setInput("");

    // 添加用户消息
    const userMsg: Message = {
      id: nextId(),
      role: "user",
      content: text,
      timestamp: Date.now(),
    };
    addMessage(userMsg);
    setLoading(true);

    try {
      const result = await api.sendMessage(text);

      if (result.type === "decomposition" && result.decomposition) {
        // 思维分解卡片
        const thinkingMsg: Message = {
          id: nextId(),
          role: "assistant",
          content: "",
          timestamp: Date.now(),
          meta: { type: "decomposition", decomposition: result.decomposition },
        };
        addMessage(thinkingMsg);
      } else if (result.type === "tool") {
        // 工具结果
        const toolMsg: Message = {
          id: nextId(),
          role: "assistant",
          content: result.content,
          timestamp: Date.now(),
          meta: { type: "tool", toolName: result.toolName, toolResult: result.toolResult },
        };
        addMessage(toolMsg);
      } else if (result.type === "error") {
        const errMsg: Message = {
          id: nextId(),
          role: "system",
          content: `错误：${result.content}`,
          timestamp: Date.now(),
          meta: { type: "error" },
        };
        addMessage(errMsg);
      } else {
        // 普通消息
        const assistantMsg: Message = {
          id: nextId(),
          role: "assistant",
          content: result.content,
          timestamp: Date.now(),
          meta: { type: "message" },
        };
        addMessage(assistantMsg);
      }

      // 刷新统计
      api.getStats().then(setStats).catch(() => {});
    } catch (err: any) {
      addMessage({
        id: nextId(),
        role: "system",
        content: `错误：${err.message}`,
        timestamp: Date.now(),
        meta: { type: "error" },
      });
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const suggestions = [
    "我想开一家咖啡店",
    "查一下 AI agent 框架",
    "提醒我明天写周报",
    "你好，介绍一下你自己",
  ];

  return (
    <>
      <div className="chat-area" ref={chatRef}>
        {messages.length === 0 ? (
          <div className="welcome">
            <div className="welcome-logo">✦</div>
            <h2>MagicMind</h2>
            <p>你的思维伙伴。不只是回答问题，帮你把模糊的想法变成清晰的框架。</p>
            <div className="suggestions">
              {suggestions.map((s) => (
                <div key={s} className="suggestion" onClick={() => { setInput(s); }}>
                  {s}
                </div>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.meta?.type === "decomposition" && msg.meta.decomposition) {
              return <ThinkingCard key={msg.id} decomposition={msg.meta.decomposition} />;
            }

            return (
              <div key={msg.id} className={`message ${msg.role}`}>
                <div className="message-bubble">{msg.content}</div>
                {msg.meta?.toolName && (
                  <div className="message-meta">
                    <span className="tool-badge">🔧 {msg.meta.toolName}</span>
                  </div>
                )}
              </div>
            );
          })
        )}

        {isLoading && (
          <div className="typing-indicator">
            <div className="typing-dot" />
            <div className="typing-dot" />
            <div className="typing-dot" />
          </div>
        )}
      </div>

      <div className="input-area">
        <div className="input-wrapper">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="说点什么...（Enter 发送，Shift+Enter 换行）"
            rows={1}
            disabled={isLoading}
          />
          <button className="send-btn" onClick={send} disabled={isLoading || !input.trim()}>
            ▶
          </button>
        </div>
      </div>
    </>
  );
}

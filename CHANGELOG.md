# Changelog

## v0.1.0 — 2026-05-07

首个可用版本。从设计文档到可运行的多端 AI 助手。

### 核心引擎
- **思维引擎**：问题分解器 + 选项评估器 + 反思引擎
  - 智能过滤器：正则识别简单问题（算术/事实/短问句/明确任务），零 Token 跳过分解
  - LLM 兜底：`llmNeedsDecomposition()` 处理正则无法判断的边界情况
- **Token 效率引擎**：三级 Prompt（minimal/standard/full）+ 模型路由（fast/default/strong）+ 上下文压缩
- **4 层记忆金字塔**：事实 → 今日 → 本周 → 长期，SQLite + FTS5 全文检索 + 指纹去重
- **会话管理**：上下文窗口管理 + SystemPromptBuilder
- **人格系统**：可配置的核心人格、价值观、边界

### 工具系统
- 零 Token 规则路由（正则匹配，不调 LLM）
- 网页搜索（DuckDuckGo Lite，HTML 解析）
- 任务管理（SQLite 持久化，优先级 + 到期日 + 完成/删除）

### 增长引擎
- 交互日志（SQLite 持久化）
- 纯规则行为模式检测（零 Token）
- 8 类里程碑事件（首次对话、深度探索、工具使用、情绪流露…）
- 亲密度递进（陌生人 → 点头之交 → 熟悉 → 信任 → 搭档）

### 心跳系统
- 定时调度器（支持静默时段，跨零点）
- 3 个内置任务：任务提醒、空闲检测、记忆维护

### CLI
- 完整 REPL：流式输出、斜杠命令、彩色提示
- 命令：/quit /memory /remember /reflect /growth /heartbeat /stats /save /clear /help

### LLM 抽象层
- OpenAI 兼容客户端（chat + chatStream）
- Mock 客户端（无 API Key 时的演示模式）

### 多平台桥接
- `BridgeAdapter` 统一接口
- Telegram Bot（Long Polling，纯 fetch，零额外依赖）
- QQ Bot（WebSocket 网关 + REST API，ws 依赖）
- `BridgeEngine`：per-chat 独立会话，工具→分解→对话统一流程

### Electron 桌面
- Electron 30 主进程 + IPC 通信
- React 19 + Zustand 前端
- 深色主题聊天界面 + 思维分解卡片 + 侧边栏
- Mock API（浏览器独立预览）

### 测试
- vitest 测试框架，54 个用例
- needsDecomposition：25 个用例（7 类场景）
- routeTool：14 个用例（5 种工具 + 误触发防护）
- efficiency：15 个用例（策略分析 + 上下文压缩 + Prompt 分级）

### 数据存储
- `~/.magicmind/` 统一数据目录
- SQLite 数据库：memory.db / growth.db / tasks.db
- JSON 会话文件 + 人格配置

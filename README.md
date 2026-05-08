# MagicMind

> AI 思维伙伴——不只是回答问题，更帮你理清思路。

## 核心理念

大多数 AI 助手是"问答机器"：你问，它答。MagicMind 的设计哲学不同——**思维伙伴**。

它不会在你还没想清楚的时候就甩出一堆方案，而是帮你把模糊的想法拆解成可执行的框架。该快的时候快（直接执行任务），该慢的时候慢（深度分析问题），该安静的时候安静（陪伴模式）。

## 特性

- **思维引擎** — 模糊想法 → 结构化分解（理解 → 澄清 → 维度 → 建议），自动识别简单问题并跳过
- **Token 效率引擎** — 三级 Prompt 分级（minimal / standard / full）+ 模型路由（fast / default / strong），上下文压缩节省 78%+ 系统 Token
- **4 层记忆金字塔** — 事实 → 今日摘要 → 本周摘要 → 长期记忆，SQLite + FTS5 全文检索
- **工具系统** — 零 Token 规则路由：网页搜索（DuckDuckGo）、任务管理（SQLite 持久化）
- **增长引擎** — 自动检测用户行为模式、里程碑事件、亲密度递进（陌生人 → 搭档），零 Token 消耗
- **心跳系统** — 定时任务提醒、空闲检测、记忆维护提醒，支持静默时段
- **流式输出** — SSE 流式 LLM 响应，逐字输出
- **多平台** — CLI / Electron 桌面 / Telegram Bot / QQ Bot，共享同一套引擎
- **人格系统** — 可配置的核心人格、价值观、边界

## 快速开始

```bash
# 安装依赖
npm install

# 配置 API Key
cp .env.example .env
# 编辑 .env，填入 MAGICMIND_API_KEY

# CLI 模式（推荐入门）
npm run dev

# Electron 桌面
npm run start

# Telegram Bot
MAGICMIND_TELEGRAM_TOKEN=xxx npx tsx src/cli/telegram.ts

# QQ Bot
MAGICMIND_QQ_APPID=xxx npx tsx src/cli/qq.ts
```

## .env 配置

```bash
# 必填：DeepSeek API Key
MAGICMIND_API_KEY=sk-xxx
MAGICMIND_BASE_URL=https://api.deepseek.com/v1
MAGICMIND_MODEL=deepseek-chat

# 可选：模型路由
MAGICMIND_FAST_MODEL=deepseek-chat
MAGICMIND_STRONG_MODEL=deepseek-chat

# 可选：Telegram Bot
MAGICMIND_TELEGRAM_TOKEN=xxx

# 可选：QQ Bot
MAGICMIND_QQ_APPID=xxx
MAGICMIND_QQ_TOKEN=xxx
MAGICMIND_QQ_SANDBOX=1   # 沙箱环境
```

## CLI 命令

| 命令 | 说明 |
|------|------|
| `/quit` | 退出 |
| `/memory` | 查看当前记忆 |
| `/remember <事实>` | 手动写入记忆 |
| `/reflect` | 引导反思 |
| `/growth` | 成长报告 |
| `/heartbeat` | 手动触发心跳检查 |
| `/stats` | 会话统计 |
| `/save` | 保存会话 |
| `/clear` | 清除屏幕 |
| `/help` | 帮助 |

## 架构

```
src/
├── core/
│   ├── engine.ts           ← 引擎主入口
│   ├── memory/             ← 4 层记忆金字塔（SQLite + FTS5）
│   ├── context/            ← 意图分类 + 动态上下文加权
│   ├── session/            ← 会话管理 + Prompt 构建
│   ├── thinking/           ← 思维分解（含智能过滤器 + LLM 兜底）
│   ├── efficiency/         ← Token 效率引擎（三级 Prompt + 模型路由）
│   ├── tools/              ← 工具系统（规则路由 + 执行器）
│   ├── growth/             ← 增长引擎（行为检测 + 里程碑 + 亲密度）
│   ├── heartbeat/          ← 心跳系统（定时任务 + 空闲检测）
│   └── bridge/             ← 多平台桥接（Telegram + QQ + 统一接口）
├── llm/                    ← LLM 抽象层（OpenAI 兼容 + 流式）
├── identity/               ← 人格系统
└── shared/                 ← 类型 + 配置 + 工具函数

electron/                   ← Electron 主进程（IPC + 托盘）
frontend/                   ← React 19 + Zustand 前端
tests/                      ← vitest 测试（54 用例）
scripts/                    ← 构建脚本
```

## 设计原则

**降本增效**：同等效果，更少 Token。
- 简单问题跳过思维分解（智能过滤器，零 Token）
- 三级 Prompt 注入，简单任务只用 300 字系统提示
- 模型路由：日常用 fast，分析用 strong
- 上下文压缩：长对话自动折叠旧消息
- 工具路由：零 Token 规则匹配，不调 LLM

**思考伙伴**：帮用户想清楚，不只是给答案。
- 模糊想法 → 拆解框架
- 探索性问题 → 引导澄清
- 简单事实 → 直接回答
- 情感表达 → 陪伴回应

**渐进关系**：从陌生人到搭档，自然建立信任。
- 自动检测行为模式（token 消费、话题偏好、活跃时段）
- 里程碑事件通知（首次对话、深度探索、工具使用...）
- 亲密度递进影响交互风格

## 技术栈

- TypeScript / Node.js ≥ 20
- SQLite + FTS5（better-sqlite3）
- Electron 30 / React 19 / Zustand
- Vitest（测试）
- ws（WebSocket，QQ Bot 用）

## 数据存储

所有数据存储在 `~/.magicmind/`：

```
~/.magicmind/
├── memory.db        ← 记忆数据库（事实 + FTS5 索引）
├── sessions/        ← 会话 JSON
├── identity/        ← 人格配置
├── growth.db        ← 增长数据（交互日志 + 里程碑）
├── tasks.db         ← 任务数据库
└── bridge-sessions/ ← 桥接会话
```

## 测试

```bash
# 运行全部测试
npx vitest run

# Watch 模式
npx vitest

# 类型检查
npx tsc --noEmit
```

## License

MIT

/**
 * frontend/src/mock-api.ts — 浏览器环境下的模拟 API
 *
 * 当 window.magicmind 不存在时（浏览器直接打开），使用此 mock API
 * 允许在不启动 Electron 的情况下开发和测试 UI
 */

import type { MagicMindAPI, Decomposition, Task } from "./types";

// 模拟延迟
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 模拟任务存储
let mockTasks: Task[] = [
  { id: 1, title: "写周报", description: "", status: "pending", priority: "normal", due_date: "周五", created_at: "2025-05-07" },
  { id: 2, title: "回复客户邮件", description: "", status: "pending", priority: "high", due_date: null, created_at: "2025-05-07" },
];
let nextTaskId = 3;

// 模拟思维分解
const mockDecompositions: Record<string, Decomposition> = {
  "咖啡": {
    understanding: "你想开一家咖啡店，但还没有明确的方向。这是一个需要从商业模式、选址、资金三个维度来思考的决策。",
    clarificationQuestions: [
      "你计划投入多少启动资金？",
      "目标选址在什么类型的区域？",
      "你有餐饮行业经验吗？",
    ],
    dimensions: [
      {
        name: "经营模式",
        description: "决定咖啡店的运营方式和规模",
        options: ["独立精品小店", "连锁加盟品牌", "移动咖啡车", "复合式空间（咖啡+书/花/简餐）"],
        recommendation: "新手建议从加盟或小店开始，降低试错成本",
      },
      {
        name: "目标客群",
        description: "明确服务对象，影响选址和定价",
        options: ["上班族（快节奏、外带为主）", "学生（性价比、社交空间）", "文艺青年（氛围、独特体验）"],
        recommendation: "先观察周边人群特征，选择最匹配的客群",
      },
      {
        name: "产品定位",
        description: "决定核心竞争力",
        options: ["精品咖啡（高单价）", "平价快咖啡（性价比）", "创意特调（差异化）"],
        recommendation: "竞争激烈时，创意特调更容易吸引顾客",
      },
    ],
    constraints: ["初始资金有限", "缺乏行业经验", "选址受租金限制"],
    suggestedNextStep: "先做一份市场调研，观察意向区域的咖啡店分布和价格水平",
  },
  "平台": {
    understanding: "你想做一个技能交换平台，连接有不同技能的人。这是一个双边市场的设计问题。",
    clarificationQuestions: [
      "面向什么人群？大学生还是职场人士？",
      "线上交换还是线下见面？",
      "技能类型有哪些限制？",
    ],
    dimensions: [
      {
        name: "匹配机制",
        description: "如何让用户找到合适的交换对象",
        options: ["算法推荐（基于技能标签）", "自由搜索（用户主动筛选）", "社交图谱（朋友推荐）"],
        recommendation: "初期用标签匹配，后期加入社交图谱",
      },
      {
        name: "信任体系",
        description: "如何保证交换质量",
        options: ["实名认证", "评价系统", "技能证书", "试课机制"],
        recommendation: "评价系统 + 试课机制组合使用",
      },
    ],
    constraints: ["冷启动问题", "技能质量难以标准化", "用户留存挑战"],
    suggestedNextStep: "先在一个小范围（如一个学校）做 MVP，验证匹配机制",
  },
};

function findDecomposition(text: string): Decomposition | null {
  for (const [key, decomp] of Object.entries(mockDecompositions)) {
    if (text.includes(key)) return decomp;
  }
  return null;
}

export const mockAPI: MagicMindAPI = {
  sendMessage: async (text: string) => {
    await delay(600 + Math.random() * 800);

    // 检查是否需要思维分解
    const decomposition = findDecomposition(text);
    if (decomposition) {
      return { type: "decomposition", content: "", decomposition };
    }

    // 检查是否是工具触发
    if (/提醒|任务|加个/.test(text)) {
      const title = text.replace(/提醒我|加个任务[：:]?|创建任务[：:]?/g, "").trim() || text;
      mockTasks.push({
        id: nextTaskId++,
        title,
        description: "",
        status: "pending",
        priority: "normal",
        due_date: null,
        created_at: new Date().toISOString().slice(0, 10),
      });
      return {
        type: "tool",
        content: `好的，已创建任务「${title}」。`,
        toolName: "task_create",
      };
    }

    if (/查一下|搜索|搜一下/.test(text)) {
      const query = text.replace(/查一下|搜索|搜一下/g, "").trim();
      return {
        type: "tool",
        content: `搜索「${query}」的结果：\n\n1. ${query} - 百度百科\n   ${query}的详细介绍和相关资讯。\n   https://baike.baidu.com\n\n2. ${query}最新动态 - 知乎\n   关于${query}的深度讨论。\n   https://zhihu.com\n\n3. ${query}入门指南 - CSDN\n   技术教程和实战案例。\n   https://csdn.net`,
        toolName: "web_search",
      };
    }

    if (/任务列表|待办|看看任务/.test(text)) {
      const pending = mockTasks.filter((t) => t.status === "pending");
      return {
        type: "tool",
        content: pending.length > 0
          ? `待办任务：\n${pending.map((t) => `${t.priority === "high" ? "🟡" : "⚪"} ${t.id}. ${t.title}${t.due_date ? ` [${t.due_date}]` : ""}`).join("\n")}`
          : "当前没有待办任务。",
        toolName: "task_list",
      };
    }

    if (/做完了|完成了|搞定了/.test(text)) {
      const query = text.replace(/做完了|完成了|搞定了/g, "").trim();
      const task = mockTasks.find((t) => t.title.includes(query) && t.status === "pending");
      if (task) {
        task.status = "done";
        return { type: "tool", content: `✓ 已完成「${task.title}」`, toolName: "task_complete" };
      }
    }

    // 普通对话
    const responses: Record<string, string> = {
      "你好": "你好！我是 MagicMind，你的思维伙伴。有什么我可以帮你的吗？",
      "你是谁": "我是 MagicMind，一个帮你思考问题的 AI 助手。我不只是回答问题，更擅长帮你把模糊的想法变成清晰的框架。",
    };

    if (responses[text]) {
      return { type: "message", content: responses[text] };
    }

    // 默认回复
    const defaults = [
      `这是一个很好的话题。让我想想...\n\n关于「${text.slice(0, 20)}」，我觉得可以从几个角度来看。你想深入讨论哪个方面？`,
      `有意思的问题。你提到的「${text.slice(0, 15)}」让我想到几个维度，要我帮你梳理一下吗？`,
      `我理解你的想法。对于这个问题，我建议先明确核心目标，然后再拆解具体步骤。你觉得呢？`,
    ];

    return {
      type: "message",
      content: defaults[Math.floor(Math.random() * defaults.length)],
    };
  },

  getMemory: async () => {
    return "用户对 AI Agent 开发感兴趣\n用户正在使用 MagicMind 测试功能\n用户偏好简洁直接的回答风格";
  },

  remember: async (fact: string) => {
    return { success: true };
  },

  getTasks: async (status = "pending") => {
    const filtered = status === "all"
      ? mockTasks
      : mockTasks.filter((t) => t.status === status);

    return {
      success: true,
      content: filtered.length > 0
        ? filtered.map((t) => `${t.id}. ${t.title}`).join("\n")
        : "暂无任务",
      data: filtered,
    };
  },

  createTask: async (task) => {
    const newTask: Task = {
      id: nextTaskId++,
      title: task.title,
      description: "",
      status: "pending",
      priority: task.priority || "normal",
      due_date: task.due_date || null,
      created_at: new Date().toISOString().slice(0, 10),
    };
    mockTasks.push(newTask);
    return { success: true, content: `✓ 已创建任务「${task.title}」` };
  },

  completeTask: async (query) => {
    const task = mockTasks.find((t) =>
      (t.title.includes(query) || String(t.id) === query) && t.status === "pending"
    );
    if (task) {
      task.status = "done";
      return { success: true, content: `✓ 已完成「${task.title}」` };
    }
    return { success: false, content: "未找到匹配的待办任务" };
  },

  deleteTask: async (query) => {
    const idx = mockTasks.findIndex((t) =>
      t.title.includes(query) || String(t.id) === query
    );
    if (idx >= 0) {
      const title = mockTasks[idx].title;
      mockTasks.splice(idx, 1);
      return { success: true, content: `✓ 已删除「${title}」` };
    }
    return { success: false, content: "未找到匹配的任务" };
  },

  clearSession: async () => ({ success: true }),

  getStats: async () => ({
    messageCount: 0,
    contextTokens: 0,
    memoryLoaded: true,
    tools: 5,
    isReal: false,
    model: "mock (浏览器模式)",
  }),
};

/**
 * core/tools/web-search.ts — Web 搜索工具
 *
 * 使用 DuckDuckGo Lite 搜索，无需 API Key。
 * 结果精简为摘要，节省 token。
 */

import type { ToolDefinition, ToolResult } from "./types.js";

/** 单条搜索结果 */
interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/**
 * 从 DuckDuckGo Lite HTML 中提取搜索结果
 *
 * DuckDuckGo Lite 的 HTML 结构非常简单：
 *   <a rel="nofollow" href="URL" class="result-link">Title</a>
 *   <td class="result-snippet">Snippet</td>
 */
function parseDuckDuckGoLite(html: string): SearchResult[] {
  const results: SearchResult[] = [];

  // 提取结果链接
  const linkRegex = /<a[^>]+rel="nofollow"[^>]+href="([^"]+)"[^>]*>([^<]+)<\/a>/gi;
  const snippetRegex = /<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/gi;

  const links: Array<{ url: string; title: string }> = [];
  let match;

  while ((match = linkRegex.exec(html)) !== null) {
    const url = match[1].trim();
    const title = match[2].trim();
    // 过滤掉 DuckDuckGo 自己的链接
    if (url && title && !url.includes("duckduckgo.com") && !url.startsWith("/")) {
      links.push({ url, title });
    }
  }

  const snippets: string[] = [];
  while ((match = snippetRegex.exec(html)) !== null) {
    const snippet = match[1]
      .replace(/<[^>]+>/g, "")
      .replace(/&[^;]+;/g, " ")
      .trim();
    if (snippet) {
      snippets.push(snippet);
    }
  }

  // 匹配链接和摘要
  const count = Math.min(links.length, snippets.length, 5);
  for (let i = 0; i < count; i++) {
    results.push({
      title: links[i].title,
      url: links[i].url,
      snippet: snippets[i].slice(0, 200),
    });
  }

  // 如果没有摘要但有链接，只返回链接
  if (results.length === 0 && links.length > 0) {
    for (let i = 0; i < Math.min(links.length, 3); i++) {
      results.push({
        title: links[i].title,
        url: links[i].url,
        snippet: "",
      });
    }
  }

  return results;
}

/**
 * 格式化搜索结果为精简文本（给 LLM 看）
 */
function formatResults(query: string, results: SearchResult[]): string {
  if (results.length === 0) {
    return `搜索「${query}」未找到结果。`;
  }

  const lines = [`搜索「${query}」的结果：\n`];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    lines.push(`${i + 1}. ${r.title}`);
    if (r.snippet) {
      lines.push(`   ${r.snippet}`);
    }
    lines.push(`   ${r.url}`);
    lines.push("");
  }

  return lines.join("\n").slice(0, 1500); // 限制总长度
}

/** 搜索引擎定义 */
export const webSearchTool: ToolDefinition = {
  name: "web_search",
  description: "搜索互联网，获取最新信息、新闻、知识。输入搜索关键词。",
  params: [
    {
      name: "query",
      type: "string",
      description: "搜索关键词",
      required: true,
    },
    {
      name: "maxResults",
      type: "number",
      description: "最大结果数",
      required: false,
      default: 5,
    },
  ],
  handler: async (params): Promise<ToolResult> => {
    const { query, maxResults = 5 } = params;

    try {
      const encodedQuery = encodeURIComponent(query);
      const url = `https://lite.duckduckgo.com/lite/?q=${encodedQuery}`;

      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        return {
          success: false,
          content: "",
          error: `搜索请求失败：${response.status}`,
        };
      }

      const html = await response.text();
      const results = parseDuckDuckGoLite(html).slice(0, maxResults);
      const content = formatResults(query, results);

      return {
        success: true,
        content,
        data: results,
      };
    } catch (err: any) {
      return {
        success: false,
        content: "",
        error: `搜索失败：${err.message}`,
      };
    }
  },
};

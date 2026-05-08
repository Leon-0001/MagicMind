/**
 * shared/utils.ts — 通用工具函数
 */

import crypto from "crypto";
import fs from "fs";

/** MD5 短指纹（12 位） */
export function fingerprint(keys: string[]): string {
  return crypto.createHash("md5").update(keys.join("\n")).digest("hex").slice(0, 12);
}

/** 原子写入：先写临时文件，再 rename，避免中途崩溃导致文件损坏 */
export function atomicWrite(filePath: string, content: string): void {
  const tmp = filePath + ".tmp";
  fs.writeFileSync(tmp, content, "utf-8");
  fs.renameSync(tmp, filePath);
}

/** 安全读取文件，不存在时返回默认值 */
export function safeReadFile(filePath: string, fallback: string = ""): string {
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return fallback;
  }
}

/** 逻辑日：凌晨 4 点为分界 */
export function getLogicalDay(hour: number = 4): { rangeStart: Date; rangeEnd: Date } {
  const now = new Date();
  const start = new Date(now);
  start.setHours(hour, 0, 0, 0);
  if (now.getHours() < hour) {
    start.setDate(start.getDate() - 1);
  }
  return { rangeStart: start, rangeEnd: now };
}

/** 获取 ISO 时间字符串 */
export function nowISO(): string {
  return new Date().toISOString();
}

/** 截断文本到指定字符数，保留完整行 */
export function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const truncated = text.slice(0, maxChars);
  const lastNewline = truncated.lastIndexOf("\n");
  return lastNewline > maxChars * 0.8 ? truncated.slice(0, lastNewline) : truncated;
}

/**
 * frontend/src/api.ts — 统一 API 层
 *
 * 如果在 Electron 环境中，使用 window.magicmind（IPC）
 * 如果在浏览器中，使用 mock API
 */

import type { MagicMindAPI } from "./types";
import { mockAPI } from "./mock-api";

export const api: MagicMindAPI = window.magicmind || mockAPI;

export function isElectron(): boolean {
  return !!window.magicmind;
}

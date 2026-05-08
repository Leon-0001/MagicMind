/**
 * core/memory/fact-store.ts — 事实存储（SQLite + FTS5）
 *
 * 每条记忆是一个「元事实」，附带标签和时间。
 * 通过标签匹配 + FTS5 全文搜索检索。
 * 写入前自动做 PII 脱敏。
 */

import { createRequire } from "module";
import type { Fact, FactEntry } from "../../shared/types.js";
import { scrubPII } from "../../shared/pii-guard.js";
import { SQLITE_CONFIG } from "../../shared/config.js";
import { nowISO } from "../../shared/utils.js";

const require = createRequire(import.meta.url);

const CJK_RUN_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu;

function normalizeSearchText(text: string): string {
  return String(text || "").normalize("NFKC").trim();
}

function cjkNgrams(text: string): string[] {
  const tokens: string[] = [];
  CJK_RUN_RE.lastIndex = 0;
  for (const match of normalizeSearchText(text).matchAll(CJK_RUN_RE)) {
    const chars = Array.from(match[0]);
    for (const size of [2, 3]) {
      if (chars.length < size) continue;
      for (let i = 0; i <= chars.length - size; i++) {
        tokens.push(chars.slice(i, i + size).join(""));
      }
    }
  }
  return tokens;
}

function uniqueTokens(tokens: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of tokens) {
    const normalized = normalizeSearchText(token);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

function buildFactSearchText(fact: string, tags: string[] = []): string {
  const base = [fact, ...tags].map(normalizeSearchText).filter(Boolean).join(" ");
  const grams = cjkNgrams(base);
  return uniqueTokens([base, ...grams]).join(" ");
}

function buildFtsQuery(query: string): string {
  const normalized = normalizeSearchText(query);
  if (!normalized) return "";
  const lexicalTokens = normalized.split(/\s+/);
  const grams = cjkNgrams(normalized);
  return uniqueTokens([...lexicalTokens, ...grams])
    .map((w) => `"${w.replace(/"/g, '""')}"`)
    .join(" OR ");
}

function hasCjk(text: string): boolean {
  CJK_RUN_RE.lastIndex = 0;
  return CJK_RUN_RE.test(normalizeSearchText(text));
}

export class FactStore {
  private db: any;
  private _stmts: Record<string, any> = {};
  private _tagSearchCache = new Map<string, any>();

  constructor(dbPath: string, Database?: any) {
    const Db = Database || require("better-sqlite3");
    this.db = new Db(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("synchronous = NORMAL");
    this.db.pragma(`cache_size = ${SQLITE_CONFIG.CACHE_SIZE}`);
    this.db.pragma("temp_store = MEMORY");
    this.db.pragma(`mmap_size = ${SQLITE_CONFIG.MMAP_SIZE}`);
    this._initSchema();
    this._createFtsTriggers();
    this._prepareStatements();
  }

  private _initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS facts (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        fact        TEXT NOT NULL,
        search_text TEXT NOT NULL DEFAULT '',
        tags        TEXT NOT NULL DEFAULT '[]',
        time        TEXT,
        session_id  TEXT,
        created_at  TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_facts_time ON facts(time);
      CREATE INDEX IF NOT EXISTS idx_facts_session ON facts(session_id);
    `);

    try {
      this.db.exec(`
        CREATE VIRTUAL TABLE facts_fts USING fts5(
          fact, search_text,
          content=facts, content_rowid=id,
          tokenize='unicode61'
        );
      `);
    } catch {
      // 表已存在
    }
  }

  private _createFtsTriggers() {
    this.db.exec(`
      CREATE TRIGGER IF NOT EXISTS facts_ai AFTER INSERT ON facts BEGIN
        INSERT INTO facts_fts(rowid, fact, search_text) VALUES (new.id, new.fact, new.search_text);
      END;
      CREATE TRIGGER IF NOT EXISTS facts_ad AFTER DELETE ON facts BEGIN
        INSERT INTO facts_fts(facts_fts, rowid, fact, search_text) VALUES ('delete', old.id, old.fact, old.search_text);
      END;
      CREATE TRIGGER IF NOT EXISTS facts_au AFTER UPDATE ON facts BEGIN
        INSERT INTO facts_fts(facts_fts, rowid, fact, search_text) VALUES ('delete', old.id, old.fact, old.search_text);
        INSERT INTO facts_fts(rowid, fact, search_text) VALUES (new.id, new.fact, new.search_text);
      END;
    `);
  }

  private _prepareStatements() {
    this._stmts = {
      insert: this.db.prepare(`
        INSERT INTO facts (fact, search_text, tags, time, session_id, created_at)
        VALUES (@fact, @searchText, @tags, @time, @sessionId, @createdAt)
      `),
      getAll: this.db.prepare("SELECT * FROM facts ORDER BY time DESC"),
      count: this.db.prepare("SELECT COUNT(*) as cnt FROM facts"),
      deleteById: this.db.prepare("DELETE FROM facts WHERE id = ?"),
      ftsSearch: this.db.prepare(`
        SELECT f.*, rank
        FROM facts_fts fts
        JOIN facts f ON f.id = fts.rowid
        WHERE facts_fts MATCH ?
        ORDER BY rank LIMIT ?
      `),
    };
  }

  /** 新增一条事实（自动 PII 脱敏） */
  add(entry: FactEntry): { id: number } {
    const { cleaned, detected } = scrubPII(entry.fact);
    if (detected.length > 0) {
      console.warn(`[FactStore] PII detected (${detected.join(", ")}), redacted`);
    }
    const result = this._stmts.insert.run({
      fact: cleaned,
      searchText: buildFactSearchText(cleaned, entry.tags || []),
      tags: JSON.stringify(entry.tags || []),
      time: entry.time || null,
      sessionId: entry.session_id || null,
      createdAt: nowISO(),
    });
    return { id: Number(result.lastInsertRowid) };
  }

  /** 批量新增 */
  addBatch(entries: FactEntry[]): number {
    const run = this.db.transaction(() => {
      for (const entry of entries) this.add(entry);
    });
    run();
    return entries.length;
  }

  /** 全文搜索 */
  search(query: string, limit: number = 20): Fact[] {
    if (!query?.trim()) return [];
    try {
      const ftsQuery = buildFtsQuery(query);
      if (!ftsQuery) return [];
      const rows = this._stmts.ftsSearch.all(ftsQuery, limit);
      if (rows.length === 0 && hasCjk(query)) return this._likeFallback(query, limit);
      return rows.map((r: any) => this._rowToFact(r));
    } catch {
      return this._likeFallback(query, limit);
    }
  }

  /** LIKE 降级搜索 */
  private _likeFallback(query: string, limit: number): Fact[] {
    const rows = this.db
      .prepare("SELECT * FROM facts WHERE fact LIKE '%' || ? || '%' ORDER BY time DESC LIMIT ?")
      .all(query, limit);
    return rows.map((r: any) => this._rowToFact(r));
  }

  /** 按标签搜索 */
  searchByTags(queryTags: string[], limit: number = 20): Fact[] {
    if (!queryTags?.length) return [];
    const placeholders = queryTags.map((_, i) => `@tag${i}`).join(", ");
    const sql = `
      SELECT f.*, COUNT(DISTINCT je.value) as matchCount
      FROM facts f, json_each(f.tags) je
      WHERE je.value IN (${placeholders})
      GROUP BY f.id ORDER BY matchCount DESC, f.time DESC LIMIT @limit
    `;
    const params: Record<string, any> = { limit };
    queryTags.forEach((t, i) => { params[`tag${i}`] = t; });
    return this.db.prepare(sql).all(params).map((r: any) => this._rowToFact(r));
  }

  getAll(): Fact[] { return this._stmts.getAll.all().map((r: any) => this._rowToFact(r)); }
  get size(): number { return this._stmts.count.get().cnt; }
  delete(id: number): boolean { return this._stmts.deleteById.run(id).changes > 0; }

  close() { if (this.db?.open) this.db.close(); }

  private _rowToFact(row: any): Fact {
    return {
      id: row.id,
      fact: row.fact,
      tags: (() => { try { return JSON.parse(row.tags); } catch { return []; } })(),
      time: row.time,
      sessionId: row.session_id,
      createdAt: row.created_at,
      matchCount: row.matchCount ?? undefined,
    };
  }
}

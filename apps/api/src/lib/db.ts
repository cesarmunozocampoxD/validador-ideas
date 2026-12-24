import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isAgentId, type Brief, type ChatMessage, type Lead } from '@validador/shared';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  client_hash TEXT NOT NULL,
  ready_for_brief INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  role TEXT NOT NULL CHECK (role IN ('user', 'agent')),
  agent TEXT,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, id);
CREATE TABLE IF NOT EXISTS briefs (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id),
  data TEXT NOT NULL,
  message_count INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  notified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS brief_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL,
  PRIMARY KEY (scope, key)
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);
`;

export interface Conversation {
  id: string;
  readyForBrief: boolean;
}

export interface StoredBrief {
  brief: Brief;
  messageCount: number;
}

export interface LeadRecord extends Lead {
  id: number;
  conversationId: string;
  notified: boolean;
  createdAt: string;
  brief: Brief | null;
}

type Row = Record<string, unknown>;

const now = () => new Date().toISOString();

const toMessage = (row: Row): ChatMessage => ({
  id: Number(row.id),
  role: row.role === 'user' ? 'user' : 'agent',
  agent: isAgentId(row.agent) ? row.agent : null,
  content: String(row.content),
  createdAt: String(row.created_at),
});

export const createRepository = (path: string) => {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);

  return {
    createConversation(clientHash: string): Conversation {
      const id = crypto.randomUUID();
      const ts = now();
      db.prepare('INSERT INTO conversations (id, client_hash, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, clientHash, ts, ts);
      return { id, readyForBrief: false };
    },

    getConversation(id: string): Conversation | null {
      const row = db.prepare('SELECT id, ready_for_brief FROM conversations WHERE id = ?').get(id) as Row | undefined;
      return row ? { id: String(row.id), readyForBrief: Boolean(row.ready_for_brief) } : null;
    },

    setReadyForBrief(id: string, ready: boolean) {
      db.prepare('UPDATE conversations SET ready_for_brief = ?, updated_at = ? WHERE id = ?').run(ready ? 1 : 0, now(), id);
    },

    addMessage(conversationId: string, message: Pick<ChatMessage, 'role' | 'agent' | 'content'>): ChatMessage {
      const ts = now();
      const result = db
        .prepare('INSERT INTO messages (conversation_id, role, agent, content, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(conversationId, message.role, message.agent, message.content, ts);
      db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(ts, conversationId);
      return { id: Number(result.lastInsertRowid), ...message, createdAt: ts };
    },

    /** User messages plus brief generations: every one of them triggers paid model calls. */
    countUsageSince(since: Date): number {
      const ts = since.toISOString();
      const row = db
        .prepare(
          `SELECT (SELECT COUNT(*) FROM messages WHERE role = 'user' AND created_at >= ?)
                + (SELECT COUNT(*) FROM brief_runs WHERE created_at >= ?) AS total`,
        )
        .get(ts, ts) as Row;
      return Number(row.total);
    },

    recordBriefRun() {
      db.prepare('INSERT INTO brief_runs (created_at) VALUES (?)').run(now());
    },

    /** Fixed-window limiter kept in SQLite so restarts and deploys don't reset it. */
    takeRateLimit(scope: string, key: string, limit: number, windowMs: number, time = Date.now()): boolean {
      db.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').run(time);
      const result = db
        .prepare(
          `INSERT INTO rate_limits (scope, key, count, reset_at) VALUES (?, ?, 1, ?)
           ON CONFLICT(scope, key) DO UPDATE SET count = count + 1 WHERE count < ?`,
        )
        .run(scope, key, time + windowMs, limit);
      return Number(result.changes) === 1;
    },

    getMessages(conversationId: string): ChatMessage[] {
      return (db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id').all(conversationId) as Row[]).map(toMessage);
    },

    saveBrief(conversationId: string, brief: Brief, messageCount: number) {
      db.prepare(
        `INSERT INTO briefs (conversation_id, data, message_count, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(conversation_id) DO UPDATE SET data = excluded.data, message_count = excluded.message_count, created_at = excluded.created_at`,
      ).run(conversationId, JSON.stringify(brief), messageCount, now());
    },

    getBrief(conversationId: string): StoredBrief | null {
      const row = db.prepare('SELECT data, message_count FROM briefs WHERE conversation_id = ?').get(conversationId) as Row | undefined;
      return row ? { brief: JSON.parse(String(row.data)) as Brief, messageCount: Number(row.message_count) } : null;
    },

    saveLead(conversationId: string, lead: Lead): number {
      const result = db
        .prepare('INSERT INTO leads (conversation_id, name, email, company, phone, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(conversationId, lead.name, lead.email, lead.company, lead.phone, now());
      return Number(result.lastInsertRowid);
    },

    markLeadNotified(id: number) {
      db.prepare('UPDATE leads SET notified = 1 WHERE id = ?').run(id);
    },

    hasLead(conversationId: string): boolean {
      return Boolean(db.prepare('SELECT 1 FROM leads WHERE conversation_id = ? LIMIT 1').get(conversationId));
    },

    listLeads(limit = 100): LeadRecord[] {
      const rows = db
        .prepare(
          `SELECT l.*, b.data AS brief FROM leads l LEFT JOIN briefs b ON b.conversation_id = l.conversation_id
           ORDER BY l.id DESC LIMIT ?`,
        )
        .all(limit) as Row[];
      return rows.map((row) => ({
        id: Number(row.id),
        conversationId: String(row.conversation_id),
        name: String(row.name),
        email: String(row.email),
        company: String(row.company),
        phone: String(row.phone),
        consent: true,
        notified: Boolean(row.notified),
        createdAt: String(row.created_at),
        brief: row.brief ? (JSON.parse(String(row.brief)) as Brief) : null,
      }));
    },

    close() {
      db.close();
    },
  };
};

export type Repository = ReturnType<typeof createRepository>;

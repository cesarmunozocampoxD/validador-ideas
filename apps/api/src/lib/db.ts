import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isAgentId, type Brief, type ChatMessage, type Lead } from '@validador/shared';

// Each entry upgrades the schema by one version; PRAGMA user_version records how many have already run.
const MIGRATIONS = [
  // 1. Original schema. IF NOT EXISTS adopts databases created before migrations were tracked.
  `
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
`,
  // 2. Google accounts own their conversations. Conversations from before sign-in keep a NULL user_id.
  `
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL
);
ALTER TABLE conversations ADD COLUMN user_id INTEGER REFERENCES users(id);
CREATE INDEX idx_conversations_user ON conversations(user_id, created_at);
`,
];

const migrate = (db: DatabaseSync) => {
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (const [index, sql] of MIGRATIONS.entries()) {
    if (index < version) continue;
    db.exec('BEGIN');
    try {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${index + 1}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
};

export interface User {
  id: number;
  email: string;
  name: string;
}

export interface Conversation {
  id: string;
  /** Null for conversations created before sign-in was required. */
  userId: number | null;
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

const toUser = (row: Row): User => ({ id: Number(row.id), email: String(row.email), name: String(row.name) });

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
  migrate(db);

  return {
    /** Creates the account on its first sign-in and refreshes its email and name on later ones. */
    upsertUser(profile: { sub: string; email: string; name: string }): User {
      const ts = now();
      const row = db
        .prepare(
          `INSERT INTO users (google_sub, email, name, created_at, last_login_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, last_login_at = excluded.last_login_at
           RETURNING id, email, name`,
        )
        .get(profile.sub, profile.email, profile.name, ts, ts) as Row;
      return toUser(row);
    },

    getUser(id: number): User | null {
      const row = db.prepare('SELECT id, email, name FROM users WHERE id = ?').get(id) as Row | undefined;
      return row ? toUser(row) : null;
    },

    createConversation(clientHash: string, userId: number): Conversation {
      const id = crypto.randomUUID();
      const ts = now();
      db.prepare('INSERT INTO conversations (id, client_hash, user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, clientHash, userId, ts, ts);
      return { id, userId, readyForBrief: false };
    },

    getConversation(id: string): Conversation | null {
      const row = db.prepare('SELECT id, user_id, ready_for_brief FROM conversations WHERE id = ?').get(id) as Row | undefined;
      if (!row) return null;
      return { id: String(row.id), userId: row.user_id == null ? null : Number(row.user_id), readyForBrief: Boolean(row.ready_for_brief) };
    },

    /** When the account started each of its conversations since `since`, oldest first. */
    conversationStartsSince(userId: number, since: Date): Date[] {
      const rows = db
        .prepare('SELECT created_at FROM conversations WHERE user_id = ? AND created_at >= ? ORDER BY created_at')
        .all(userId, since.toISOString()) as Row[];
      return rows.map((row) => new Date(String(row.created_at)));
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

    countUserMessagesSince(since: Date): number {
      const row = db
        .prepare("SELECT COUNT(*) AS total FROM messages WHERE role = 'user' AND created_at >= ?")
        .get(since.toISOString()) as Row;
      return Number(row.total);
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

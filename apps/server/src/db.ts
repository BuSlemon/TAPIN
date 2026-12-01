/* SQLite 数据层：使用 Node 内置 node:sqlite，避免原生编译依赖。
 * 只存协作与身份数据；个人笔记、学习进度仍留在客户端 Dexie。
 */

import { DatabaseSync } from 'node:sqlite';
import { config } from './config.ts';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  local_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  max_members INTEGER NOT NULL DEFAULT 50
);

CREATE TABLE IF NOT EXISTS room_members (
  room_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  last_read_seq INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS room_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  author_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  cards_json TEXT NOT NULL DEFAULT '[]',
  client_id TEXT NOT NULL,
  reply_to TEXT,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER,
  UNIQUE (room_id, seq),
  UNIQUE (room_id, client_id)
);

CREATE TABLE IF NOT EXISTS room_ai_jobs (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  prompt TEXT NOT NULL,
  client_id TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  UNIQUE (room_id, client_id)
);

CREATE TABLE IF NOT EXISTS room_invites (
  token TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS room_ai_context (
  room_id TEXT PRIMARY KEY,
  summary TEXT NOT NULL DEFAULT '',
  last_seq INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_room_messages_room_seq ON room_messages (room_id, seq);
CREATE INDEX IF NOT EXISTS idx_room_jobs_room_status ON room_ai_jobs (room_id, status, created_at);
`;

export type Db = DatabaseSync;

let instance: Db | null = null;

export function getDb(): Db {
  if (instance) return instance;
  const db = new DatabaseSync(config.dbFile);
  db.exec(SCHEMA);
  instance = db;
  return db;
}

export function closeDb(): void {
  if (!instance) return;
  instance.close();
  instance = null;
}

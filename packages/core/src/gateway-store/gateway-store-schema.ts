/**
 * Tables of the Gateway store. `events` keeps dispatched events in the order
 * they arrived; `messages` keeps the latest state of each message, edits and
 * deletions applied; `session` holds key-value facts about the daemon's
 * connection, such as the session ID interactions must name.
 */
export const GATEWAY_STORE_SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  received_at TEXT NOT NULL,
  guild_id TEXT,
  channel_id TEXT,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_by_type ON events (type, id);
CREATE INDEX IF NOT EXISTS events_by_received_at ON events (received_at);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  guild_id TEXT,
  author_id TEXT,
  to_me INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  received_at TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_by_channel ON messages (channel_id);
CREATE INDEX IF NOT EXISTS messages_by_received_at ON messages (received_at);
CREATE TABLE IF NOT EXISTS session (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`

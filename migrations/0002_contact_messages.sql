-- Contact form messages. Each one is saved first, then sent to the inbox.
-- forwarded = 1 once the inbox accepted it; 0 means it is still waiting in this table.
CREATE TABLE IF NOT EXISTS contact_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL,
  services   TEXT    NOT NULL DEFAULT '',
  message    TEXT    NOT NULL,
  ip_hash    TEXT    NOT NULL,
  forwarded  INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_contact_ip ON contact_messages (ip_hash, created_at);

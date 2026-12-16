-- Consultation bookings. A row with status 'confirmed' holds its date and time.
-- Cancelling would set status to something else, which frees the slot without deleting the row.
CREATE TABLE IF NOT EXISTS bookings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL,
  phone      TEXT    NOT NULL DEFAULT '',
  company    TEXT    NOT NULL DEFAULT '',
  service    TEXT    NOT NULL,
  slot_date  TEXT    NOT NULL,
  slot_time  TEXT    NOT NULL,
  notes      TEXT    NOT NULL DEFAULT '',
  ip_hash    TEXT    NOT NULL,
  status     TEXT    NOT NULL DEFAULT 'confirmed',
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Two confirmed bookings can never take the same date and time. This is what stops double-booking.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_slot ON bookings (slot_date, slot_time) WHERE status = 'confirmed';
-- Serves the per-visitor daily limit.
CREATE INDEX IF NOT EXISTS idx_bookings_ip ON bookings (ip_hash, created_at);

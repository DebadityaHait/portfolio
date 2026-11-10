CREATE TABLE IF NOT EXISTS resume_request_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at INTEGER NOT NULL,
  slug TEXT NOT NULL,
  ip TEXT, method TEXT NOT NULL, status INTEGER NOT NULL,
  range_header TEXT, user_agent TEXT, country TEXT, city TEXT,
  asn INTEGER, organization TEXT, browser TEXT,
  classification TEXT NOT NULL, reasons TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS resume_request_events_time ON resume_request_events(occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS resume_request_events_link ON resume_request_events(slug, occurred_at DESC, id DESC);

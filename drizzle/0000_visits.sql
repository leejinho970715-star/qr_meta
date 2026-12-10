CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  slot INTEGER NOT NULL,
  arrived INTEGER NOT NULL,
  seen INTEGER NOT NULL,
  departed INTEGER,
  reason TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  synced INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS active_slot ON visits(slot) WHERE departed IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS visit_departure ON visits(departed);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS visit_arrival ON visits(arrived DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sheet_sync (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  next_attempt INTEGER NOT NULL DEFAULT 0,
  last_success INTEGER,
  last_error INTEGER
);
--> statement-breakpoint
INSERT OR IGNORE INTO sheet_sync (id) VALUES (1);

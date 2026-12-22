CREATE TABLE agent_connections (
  agent_id TEXT PRIMARY KEY,
  acknowledged_at TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  checked_at TEXT,
  signed_in INTEGER CHECK (signed_in IN (0, 1))
);
ALTER TABLE runs ADD COLUMN agent_id TEXT;
ALTER TABLE runs ADD COLUMN access TEXT;
ALTER TABLE runs ADD COLUMN parent_run_id TEXT REFERENCES runs(id) ON DELETE SET NULL;
ALTER TABLE runs ADD COLUMN summary TEXT;
ALTER TABLE runs ADD COLUMN failure TEXT;
ALTER TABLE runs ADD COLUMN input_tokens INTEGER;
ALTER TABLE runs ADD COLUMN output_tokens INTEGER;
ALTER TABLE runs ADD COLUMN may_delegate INTEGER NOT NULL DEFAULT 0 CHECK (may_delegate IN (0, 1));

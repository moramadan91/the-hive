CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  goal TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PLANNING','WAITING_APPROVAL','RUNNING','PAUSED','READY','APPLIED','COMPLETED','FAILED','CANCELLED')),
  lead_agent TEXT NOT NULL,
  lead_model TEXT,
  lead_effort TEXT,
  review INTEGER NOT NULL CHECK (review IN (0, 1)),
  fallback INTEGER NOT NULL CHECK (fallback IN (0, 1)),
  check_command TEXT,
  check_exit INTEGER,
  summary TEXT,
  error TEXT,
  lead_run_id TEXT NOT NULL,
  worktree_id TEXT REFERENCES worktrees(id) ON DELETE SET NULL,
  base_commit TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ended_at TEXT
);
CREATE INDEX plans_project ON plans(project_id);
CREATE TABLE plan_tasks (
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  criteria TEXT NOT NULL,
  files TEXT NOT NULL,
  depends_on TEXT NOT NULL,
  access TEXT NOT NULL CHECK (access IN ('read', 'edit')),
  agent_id TEXT NOT NULL,
  model TEXT,
  effort TEXT,
  status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','RUNNING','REVIEWING','DONE','FAILED','SKIPPED')),
  attempt INTEGER NOT NULL DEFAULT 0,
  rounds INTEGER NOT NULL DEFAULT 0,
  tried TEXT NOT NULL DEFAULT '[]',
  run_id TEXT,
  worktree_id TEXT REFERENCES worktrees(id) ON DELETE SET NULL,
  note TEXT,
  summary TEXT,
  PRIMARY KEY (plan_id, key)
);
CREATE TABLE agent_limits (
  agent_id TEXT PRIMARY KEY,
  limits_json TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
ALTER TABLE runs ADD COLUMN plan_id TEXT;
ALTER TABLE runs ADD COLUMN plan_role TEXT;

CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  worktree_id TEXT REFERENCES worktrees(id) ON DELETE SET NULL,
  command TEXT NOT NULL,
  cwd TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('QUEUED','PREPARING_WORKSPACE','RUNNING','COMPLETED','FAILED','CANCELLED','BLOCKED')),
  reason TEXT CHECK(reason IS NULL OR reason IN ('user_cancelled','time_limit','silence_limit','spawn_failed','workspace_failed','device_restarted')),
  exit_code INTEGER,
  pid INTEGER,
  pid_started TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  started_at TEXT,
  ended_at TEXT,
  log_size INTEGER NOT NULL DEFAULT 0,
  log_truncated INTEGER NOT NULL DEFAULT 0 CHECK(log_truncated IN (0,1))
);
CREATE TABLE worktrees (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL UNIQUE REFERENCES runs(id) ON DELETE CASCADE,
  path TEXT NOT NULL UNIQUE,
  branch TEXT NOT NULL,
  base_commit TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX runs_queue_idx ON runs(status, created_at);
CREATE INDEX runs_project_idx ON runs(project_id, created_at DESC);
CREATE INDEX runs_retention_idx ON runs(status, ended_at);
CREATE INDEX worktrees_project_idx ON worktrees(project_id, created_at DESC);

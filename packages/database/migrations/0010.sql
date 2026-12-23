-- The SEO area: checks of a site, and skills the person added from GitHub.
ALTER TABLE runs ADD COLUMN skill_name TEXT;
CREATE TABLE site_checks (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED')),
  error TEXT,
  created_at TEXT NOT NULL,
  ended_at TEXT,
  pages_seen INTEGER NOT NULL DEFAULT 0,
  report_json TEXT CHECK (report_json IS NULL OR json_valid(report_json))
);
CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  what TEXT NOT NULL,
  body TEXT NOT NULL,
  repo TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  path TEXT NOT NULL,
  license TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (repo, path)
);

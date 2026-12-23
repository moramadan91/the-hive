CREATE TABLE renders (
  run_id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('remotion', 'blender', 'convert', 'command')),
  options_json TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  problem TEXT CHECK (problem IN ('missing_program', 'no_output', 'bad_output')),
  output_path TEXT,
  bytes INTEGER,
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  checked INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1))
);

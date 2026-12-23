CREATE TABLE renders_new (
  run_id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('remotion', 'blender', 'convert', 'command', 'image')),
  options_json TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  problem TEXT CHECK (problem IN ('missing_program', 'no_output', 'bad_output', 'signed_out', 'limit')),
  output_path TEXT,
  bytes INTEGER,
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  checked INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1))
);
INSERT INTO renders_new SELECT * FROM renders;
DROP TABLE renders;
ALTER TABLE renders_new RENAME TO renders;

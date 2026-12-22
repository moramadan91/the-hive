import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  chmodSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

export type Database = DatabaseSync;
export type OutboxItem = {
  id: string;
  event_type: string;
  payload_json: string;
  created_at: string;
};

export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function enqueue(
  db: DatabaseSync,
  eventType: string,
  payload: unknown,
  id: string = randomUUID(),
): string {
  db.prepare(
    "INSERT INTO outbox(id,event_type,payload_json) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
  ).run(id, eventType, JSON.stringify(payload));
  return id;
}
export function listPending(db: DatabaseSync, limit = 100): OutboxItem[] {
  return db
    .prepare(
      "SELECT id,event_type,payload_json,created_at FROM outbox WHERE sent_at IS NULL ORDER BY created_at,id LIMIT ?",
    )
    .all(limit) as OutboxItem[];
}
export function markSent(db: DatabaseSync, id: string): boolean {
  return (
    db
      .prepare(
        "UPDATE outbox SET sent_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND sent_at IS NULL",
      )
      .run(id).changes === 1
  );
}

const migrationDir = fileURLToPath(new URL("../migrations/", import.meta.url));
function migrations(): Array<{
  version: number;
  name: string;
  sql: string;
  checksum: string;
}> {
  return readdirSync(migrationDir)
    .filter((name) => /^\d{4}\.sql$/.test(name))
    .sort()
    .map((name) => {
      const sql = readFileSync(join(migrationDir, name), "utf8");
      return {
        version: Number(name.slice(0, 4)),
        name,
        sql,
        checksum: createHash("sha256").update(sql).digest("hex"),
      };
    });
}

export function openDatabase(path: string): DatabaseSync {
  const fullPath = path === ":memory:" ? path : resolve(path);
  const existed = fullPath !== ":memory:" && existsSync(fullPath);
  if (fullPath !== ":memory:")
    mkdirSync(dirname(fullPath), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(fullPath);
  try {
    db.exec(
      "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;",
    );
    db.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))",
    );
    const known = migrations();
    const applied = db
      .prepare(
        "SELECT version,name,checksum FROM schema_migrations ORDER BY version",
      )
      .all() as Array<{ version: number; name: string; checksum: string }>;
    const current = applied.at(-1)?.version ?? 0;
    if (current > (known.at(-1)?.version ?? 0))
      throw new Error(`Database schema ${current} is newer than this code`);
    for (const row of applied) {
      const file = known.find((m) => m.version === row.version);
      if (!file || file.name !== row.name || file.checksum !== row.checksum)
        throw new Error(
          `Applied migration ${row.version} is missing or changed`,
        );
    }
    const pending = known.filter((m) => m.version > current);
    if (pending.length && existed) {
      const base = `${fullPath}.backup-${current}`;
      let backup = base;
      if (existsSync(backup))
        backup = `${base}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
      const temp = `${backup}.tmp`;
      rmSync(temp, { force: true });
      db.exec(`VACUUM INTO '${temp.replace(/'/g, "''")}'`);
      chmodSync(temp, 0o600);
      if (existsSync(backup)) backup = `${base}-${Date.now()}`;
      renameSync(temp, backup);
    }
    for (const migration of pending)
      transaction(db, () => {
        db.exec(migration.sql);
        db.prepare(
          "INSERT INTO schema_migrations(version,name,checksum) VALUES(?,?,?)",
        ).run(migration.version, migration.name, migration.checksum);
      });
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

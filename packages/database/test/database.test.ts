import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openDatabase,
  transaction,
  enqueue,
  listPending,
  markSent,
} from "../src/index.ts";

test("migrations create the current tables and validate checksums", () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-db-"));
  const path = join(dir, "db.sqlite");
  try {
    const db = openDatabase(path);
    assert.deepEqual(
      (
        db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
          )
          .all() as Array<{ name: string }>
      ).map((x) => x.name),
      [
        "agent_connections",
        "agent_limits",
        "audit_events",
        "outbox",
        "paired_devices",
        "plan_tasks",
        "plans",
        "projects",
        "renders",
        "runs",
        "schema_migrations",
        "seen_requests",
        "settings",
        "site_checks",
        "skills",
        "worktrees",
      ],
    );
    transaction(db, () => {
      enqueue(db, "test", { ok: true }, "same");
      enqueue(db, "test", { ok: false }, "same");
    });
    assert.equal(listPending(db).length, 1);
    assert.equal(markSent(db, "same"), true);
    assert.equal(markSent(db, "same"), false);
    db.close();
    const tamper = openDatabase(path);
    tamper
      .prepare(
        "UPDATE schema_migrations SET checksum='changed' WHERE version=1",
      )
      .run();
    tamper.close();
    assert.throws(() => openDatabase(path), /changed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("existing databases are backed up before the first migration", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-db-"));
  const path = join(dir, "db.sqlite");
  try {
    const { DatabaseSync } = await import("node:sqlite");
    const empty = new DatabaseSync(path);
    empty.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE wal_only(value TEXT); INSERT INTO wal_only VALUES ('present');",
    );
    const db = openDatabase(path);
    db.close();
    assert.equal(existsSync(join(dir, "db.sqlite.backup-0")), true);
    const backup = new DatabaseSync(join(dir, "db.sqlite.backup-0"));
    assert.equal(
      (backup.prepare("SELECT value FROM wal_only").get() as { value: string })
        .value,
      "present",
    );
    backup.close();
    empty.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

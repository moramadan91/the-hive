import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { openDatabase, transaction } from "../src/index.ts";

function tmpDb() {
  const dir = mkdtempSync(join(tmpdir(), "hive-db-"));
  return { dir, path: join(dir, "db.sqlite") };
}

test("changed migration checksum is refused", () => {
  const { dir, path } = tmpDb();
  try {
    const db = openDatabase(path);
    db.prepare(
      "UPDATE schema_migrations SET checksum='changed' WHERE version=1",
    ).run();
    db.close();
    assert.throws(() => openDatabase(path), /missing or changed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("missing migration file is refused", () => {
  const { dir, path } = tmpDb();
  try {
    const db = openDatabase(path);
    db.prepare(
      "UPDATE schema_migrations SET name='9999.sql' WHERE version=1",
    ).run();
    db.close();
    assert.throws(() => openDatabase(path), /missing or changed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("newer database is refused", () => {
  const { dir, path } = tmpDb();
  try {
    const db = openDatabase(path);
    db.prepare(
      "INSERT INTO schema_migrations(version,name,checksum) VALUES(99,'0099.sql','x')",
    ).run();
    db.close();
    assert.throws(() => openDatabase(path), /newer than this code/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("backup is created before migrating an existing database", () => {
  const { dir, path } = tmpDb();
  try {
    const empty = new DatabaseSync(path);
    empty.close();
    const db = openDatabase(path);
    db.close();
    assert.equal(existsSync(join(dir, "db.sqlite.backup-0")), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("version 1 projects are preserved through the latest migration", () => {
  const { dir, path } = tmpDb();
  try {
    const db = new DatabaseSync(path);
    db.exec(
      readFileSync(new URL("../migrations/0001.sql", import.meta.url), "utf8"),
    );
    db.exec(
      "CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,checksum TEXT NOT NULL,applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))",
    );
    const sql = readFileSync(
      new URL("../migrations/0001.sql", import.meta.url),
      "utf8",
    );
    const checksum = createHash("sha256").update(sql).digest("hex");
    db.prepare(
      "INSERT INTO schema_migrations(version,name,checksum) VALUES(1,'0001.sql',?)",
    ).run(checksum);
    db.prepare("INSERT INTO projects(id,name,root_path) VALUES(?,?,?)").run(
      "project-1",
      "Existing",
      "/existing",
    );
    db.close();
    const upgraded = openDatabase(path);
    assert.equal(
      (
        upgraded
          .prepare("SELECT name FROM projects WHERE id='project-1'")
          .get() as { name: string }
      ).name,
      "Existing",
    );
    assert.equal(
      (
        upgraded
          .prepare("SELECT max(version) version FROM schema_migrations")
          .get() as { version: number }
      ).version,
      4,
    );
    upgraded.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("failed migration work rolls back", () => {
  const { dir, path } = tmpDb();
  try {
    const db = openDatabase(path);
    try {
      // Simulate a migration body that writes then fails: nothing persists.
      assert.throws(
        () =>
          transaction(db, () => {
            db.prepare(
              "INSERT INTO projects(id,name,root_path) VALUES('x','x','/x')",
            ).run();
            db.exec(
              "INSERT INTO schema_migrations(version,name,checksum) VALUES(5,'0005.sql','y')",
            );
            throw new Error("migration failed");
          }),
        /migration failed/,
      );
      assert.equal(
        (db.prepare("SELECT count(*) c FROM projects").get() as { c: number })
          .c,
        0,
      );
      assert.equal(
        (
          db
            .prepare("SELECT count(*) c FROM schema_migrations WHERE version=5")
            .get() as { c: number }
        ).c,
        0,
      );
      // Database is still usable and passes integrity.
      const row = db.prepare("PRAGMA integrity_check").get() as Record<
        string,
        unknown
      >;
      assert.equal(Object.values(row)[0], "ok");
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

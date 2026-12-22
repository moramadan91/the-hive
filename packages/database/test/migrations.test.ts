import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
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
              "INSERT INTO schema_migrations(version,name,checksum) VALUES(2,'0002.sql','y')",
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
            .prepare("SELECT count(*) c FROM schema_migrations WHERE version=2")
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

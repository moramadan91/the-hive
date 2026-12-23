import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { createGit } from "../src/index.ts";

const name = process.platform === "win32" ? "git.exe" : "git";
const executable = (process.env.PATH ?? "")
  .split(delimiter)
  .map((dir) => join(dir, name))
  .find(existsSync)!;
const git = createGit({
  executable,
  env: process.env as Record<string, string>,
});
const raw = (cwd: string, ...args: string[]) =>
  execFileSync(
    executable,
    ["-c", "user.name=T", "-c", "user.email=t@example.invalid", ...args],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
const porcelain = (repo: string) => raw(repo, "status", "--porcelain");
const mergeHead = (repo: string) =>
  execFileSync(executable, ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"], {
    cwd: repo,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

async function repository(run: (repo: string, temp: string) => Promise<void>) {
  const temp = await mkdtemp(join(tmpdir(), "hive-merge-"));
  try {
    const repo = join(temp, "repo");
    await mkdir(join(repo, "app"), { recursive: true });
    raw(temp, "init", "-b", "main", repo);
    raw(repo, "config", "core.autocrlf", "false");
    await writeFile(join(repo, "app", "a.txt"), "base a\n");
    await writeFile(join(repo, "app", "b.txt"), "base b\n");
    await writeFile(join(repo, "gone.txt"), "gone\n");
    raw(repo, "add", ".");
    raw(repo, "commit", "-m", "first");
    await run(repo, temp);
  } finally {
    // Windows keeps a folder busy until a stopped git has fully exited.
    await rm(temp, { recursive: true, force: true, maxRetries: 10 });
  }
}

test("commitAll returns null with no changes", () =>
  repository(async (repo) => {
    const before = (await git.head(repo))!;
    assert.equal(await git.commitAll(repo, "nothing"), null);
    assert.equal(await git.head(repo), before);
  }));

test("commitAll commits new, changed and deleted files", () =>
  repository(async (repo) => {
    const before = (await git.head(repo))!;
    await writeFile(join(repo, "app", "a.txt"), "changed a\n");
    await writeFile(join(repo, "app", "new.txt"), "new\n");
    await rm(join(repo, "gone.txt"));
    // Called from a subfolder, it still commits the whole tree.
    const created = (await git.commitAll(
      join(repo, "app"),
      "commit everything",
    ))!;
    assert.match(created, /^[0-9a-f]{40}$/);
    assert.notEqual(created, before);
    assert.equal(await git.head(repo), created);
    assert.equal(
      raw(repo, "log", "-1", "--format=%s").trim(),
      "commit everything",
    );
    assert.equal(porcelain(repo), "");
    assert.equal(
      raw(repo, "ls-files").trim(),
      ["app/a.txt", "app/b.txt", "app/new.txt"].join("\n"),
    );
    assert.equal(
      await readFile(join(repo, "app", "a.txt"), "utf8"),
      "changed a\n",
    );
  }));

test("a clean merge of two branches that changed different files", () =>
  repository(async (repo) => {
    raw(repo, "checkout", "-b", "feature");
    await writeFile(join(repo, "app", "a.txt"), "feature a\n");
    raw(repo, "add", ".");
    raw(repo, "commit", "-m", "feature a");
    raw(repo, "checkout", "main");
    await writeFile(join(repo, "app", "b.txt"), "main b\n");
    raw(repo, "add", ".");
    raw(repo, "commit", "-m", "main b");
    const before = (await git.head(repo))!;
    const merged = await git.merge(repo, "feature", "merge feature");
    assert.notEqual(merged, before);
    assert.equal(await git.head(repo), merged);
    assert.equal(
      await readFile(join(repo, "app", "a.txt"), "utf8"),
      "feature a\n",
    );
    assert.equal(
      await readFile(join(repo, "app", "b.txt"), "utf8"),
      "main b\n",
    );
    assert.equal(porcelain(repo), "");
    assert.throws(() => mergeHead(repo));
  }));

test("a conflict leaves HEAD, status and MERGE_HEAD exactly as before", () =>
  repository(async (repo) => {
    raw(repo, "checkout", "-b", "feature");
    await writeFile(join(repo, "app", "a.txt"), "feature a\n");
    raw(repo, "add", ".");
    raw(repo, "commit", "-m", "feature a");
    raw(repo, "checkout", "main");
    await writeFile(join(repo, "app", "a.txt"), "main a\n");
    raw(repo, "add", ".");
    raw(repo, "commit", "-m", "main a");
    const headBefore = (await git.head(repo))!;
    const statusBefore = porcelain(repo);
    assert.throws(() => mergeHead(repo));
    await assert.rejects(git.merge(repo, "feature", "merge feature"), {
      code: "MERGE_CONFLICT",
      message: "The changes do not fit together. Nothing was merged.",
    });
    assert.equal(await git.head(repo), headBefore);
    assert.equal(porcelain(repo), statusBefore);
    assert.throws(() => mergeHead(repo));
  }));

test("a dirty file that would be overwritten is refused and kept", () =>
  repository(async (repo) => {
    raw(repo, "checkout", "-b", "feature");
    await writeFile(join(repo, "app", "a.txt"), "feature a\n");
    raw(repo, "add", ".");
    raw(repo, "commit", "-m", "feature a");
    raw(repo, "checkout", "main");
    await writeFile(join(repo, "app", "a.txt"), "dirty a\n");
    const headBefore = (await git.head(repo))!;
    await assert.rejects(git.merge(repo, "feature", "merge feature"), {
      code: "MERGE_CONFLICT",
      message:
        "Git refused the merge, for example because files there have changes that are not committed. Nothing was merged.",
    });
    assert.equal(await git.head(repo), headBefore);
    assert.equal(
      await readFile(join(repo, "app", "a.txt"), "utf8"),
      "dirty a\n",
    );
    assert.throws(() => mergeHead(repo));
  }));

test("a dirty unrelated file does not block the merge", () =>
  repository(async (repo) => {
    raw(repo, "checkout", "-b", "feature");
    await writeFile(join(repo, "app", "a.txt"), "feature a\n");
    raw(repo, "add", ".");
    raw(repo, "commit", "-m", "feature a");
    raw(repo, "checkout", "main");
    await writeFile(join(repo, "app", "b.txt"), "dirty b\n");
    const before = (await git.head(repo))!;
    const merged = await git.merge(repo, "feature", "merge feature");
    assert.notEqual(merged, before);
    assert.equal(await git.head(repo), merged);
    assert.equal(
      await readFile(join(repo, "app", "a.txt"), "utf8"),
      "feature a\n",
    );
    assert.equal(
      await readFile(join(repo, "app", "b.txt"), "utf8"),
      "dirty b\n",
    );
    assert.equal(porcelain(repo), " M app/b.txt\n");
  }));

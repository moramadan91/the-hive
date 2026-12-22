import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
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

async function repository(run: (repo: string, temp: string) => Promise<void>) {
  const temp = await mkdtemp(join(tmpdir(), "hive-work-"));
  try {
    const repo = join(temp, "repo");
    await mkdir(join(repo, "app"), { recursive: true });
    raw(temp, "init", "-b", "main", repo);
    raw(repo, "config", "core.autocrlf", "false");
    const lines = Array.from({ length: 30 }, (_, i) => `line ${i}\n`).join("");
    await writeFile(join(repo, "app", "a b.txt"), lines);
    await writeFile(join(repo, "app", "gone.txt"), "gone\n");
    await writeFile(join(repo, "top.txt"), "top\n");
    raw(repo, "add", ".");
    raw(repo, "commit", "-m", "first");
    await run(repo, temp);
  } finally {
    // Windows keeps a folder busy until a stopped git has fully exited.
    await rm(temp, { recursive: true, force: true, maxRetries: 10 });
  }
}
const short = (r: Awaited<ReturnType<typeof git.status>>) =>
  r.files.map(
    (f) => `${f.change} ${f.path}${f.old_path ? ` < ${f.old_path}` : ""}`,
  );

test("a project in a subfolder sees only its own paths, with and without a base", () =>
  repository(async (repo) => {
    const app = join(repo, "app");
    const base = (await git.head(app))!;
    await rename(join(app, "a b.txt"), join(app, "c d.txt"));
    raw(repo, "add", "-A");
    await rm(join(app, "gone.txt"));
    await writeFile(join(app, "new.txt"), "new\n");
    await writeFile(join(repo, "top.txt"), "changed\n");
    const expected = [
      "renamed c d.txt < a b.txt",
      "deleted gone.txt",
      "untracked new.txt",
    ];
    assert.deepEqual(short(await git.status(app)), expected);
    assert.deepEqual(short(await git.status(app, base)), expected);
    assert.match((await git.diff(app, "gone.txt")).text, /^-gone$/m);
    assert.match((await git.diff(app, "new.txt")).text, /^\+new$/m);
    raw(repo, "add", "-A");
    raw(repo, "commit", "-m", "second");
    assert.deepEqual(short(await git.status(app)), []);
    assert.deepEqual(short(await git.status(app, base)), [
      "renamed c d.txt < a b.txt",
      "deleted gone.txt",
      "added new.txt",
    ]);
  }));

test("a file in a deleted folder has a diff, and paths outside are refused", () =>
  repository(async (repo, temp) => {
    await rm(join(repo, "app"), { recursive: true });
    assert.match((await git.diff(repo, "app/gone.txt")).text, /^-gone$/m);
    for (const path of ["../x", "/etc/hosts", "", "app/../../x"])
      await assert.rejects(git.diff(repo, path), { code: "INVALID_PATH" });
    if (process.platform === "win32") return;
    await writeFile(join(temp, "private.txt"), "private words\n");
    await symlink(join(temp, "private.txt"), join(repo, "link"));
    assert.doesNotMatch((await git.diff(repo, "link")).text, /private words/);
  }));

test("a huge diff is cut, not an error", () =>
  repository(async (repo) => {
    await writeFile(join(repo, "top.txt"), "0123456789\n".repeat(1_200_000));
    const diff = await git.diff(repo, "top.txt");
    assert.equal(diff.truncated, true);
    assert.ok(diff.text.length <= 128 * 1024);
  }));

test("a copy with work is kept until it is discarded", () =>
  repository(async (repo, temp) => {
    const base = (await git.head(repo))!;
    const copy = join(temp, "copies", "one");
    const remove = (discard: boolean) =>
      git.removeWorktree(repo, copy, "the-hive/one", base, discard);
    const branches = () => raw(repo, "branch", "--list", "the-hive/*").trim();

    await git.addWorktree(repo, copy, "the-hive/one", base);
    await writeFile(join(copy, "work.txt"), "work\n");
    await assert.rejects(remove(false), { code: "WORKTREE_HAS_WORK" });
    raw(copy, "add", ".");
    raw(copy, "commit", "-m", "work");
    assert.deepEqual(await git.worktreeState(copy, base, repo), {
      dirty: false,
      unmerged: 1,
    });
    await assert.rejects(remove(false), { code: "WORKTREE_HAS_WORK" });
    assert.ok(existsSync(copy));

    // Deleted by hand: the commit on its branch still counts as work.
    await rm(copy, { recursive: true });
    await assert.rejects(remove(false), { code: "WORKTREE_HAS_WORK" });
    raw(repo, "merge", "the-hive/one");
    await remove(false);
    assert.equal(branches(), "");

    await git.addWorktree(repo, copy, "the-hive/one", base);
    await writeFile(join(copy, "work.txt"), "work\n");
    await remove(true);
    assert.equal(existsSync(copy), false);
    assert.equal(branches(), "");
    await remove(false); // Already gone: nothing to do.
  }));

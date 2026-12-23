import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  rm,
  writeFile,
  mkdir,
  realpath,
  access,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createGit } from "../src/index.ts";

const gitPath =
  process.platform === "win32"
    ? execFileSync("where", ["git"], { encoding: "utf8" }).split(/\r?\n/)[0]!
    : execFileSync("which", ["git"], { encoding: "utf8" }).trim();
const git = createGit({
  executable: gitPath,
  env: {
    ...process.env,
    GIT_DIR: "bad",
    GIT_WORK_TREE: "bad",
    GIT_INDEX_FILE: "bad",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "alias.status",
    GIT_CONFIG_VALUE_0: "!echo bad",
  },
});
function raw(cwd: string, args: string[]) {
  return execFileSync(
    gitPath,
    [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "init.defaultBranch=main",
      ...args,
    ],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  );
}

test("status, diff, and worktrees stay within the requested folder and neutralize repo tools", async () => {
  const temp = await mkdtemp(join(tmpdir(), "hive-git-"));
  try {
    const repo = join(temp, "repo");
    await mkdir(join(repo, "sub"), { recursive: true });
    raw(temp, ["init", repo]);
    await writeFile(join(repo, "sub", "base.txt"), "base\n");
    raw(repo, ["add", "."]);
    raw(repo, ["commit", "-m", "initial"]);
    const base = (await git.head(join(repo, "sub")))!;
    await writeFile(join(repo, "sub", "new file.txt"), "hello\n");
    assert.equal(
      await realpath((await git.root(join(repo, "sub")))!),
      await realpath(repo),
    );
    assert.equal(
      (await git.status(join(repo, "sub"))).files[0]?.path,
      "new file.txt",
    );
    assert.match(
      (await git.diff(join(repo, "sub"), "new file.txt")).text,
      /\+hello/,
    );
    const wt = join(temp, "nested", "worktree");
    await git.addWorktree(repo, wt, "hive/test", base);
    assert.equal(
      await realpath(wt),
      await realpath(join(temp, "nested", "worktree")),
    );
    assert.equal((await git.worktreeState(wt, base, repo)).dirty, false);
    await git.removeWorktree(repo, wt, "hive/test", base, false);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test("repository hooks, fsmonitor, diff external and textconv never execute", async () => {
  const temp = await mkdtemp(join(tmpdir(), "hive-git-safe-"));
  try {
    const repo = join(temp, "repo"),
      marker = join(temp, "marker");
    await mkdir(repo);
    raw(temp, ["init", repo]);
    await writeFile(join(repo, "a.txt"), "one\n");
    raw(repo, ["add", "."]);
    raw(repo, ["commit", "-m", "init"]);
    const script =
      process.platform === "win32"
        ? `@echo off\r\necho x>${marker}\r\n`
        : `#!/bin/sh\nprintf x > '${marker}'\n`;
    const hook = join(
      temp,
      process.platform === "win32" ? "evil.cmd" : "evil.sh",
    );
    await writeFile(hook, script, { mode: 0o755 });
    raw(repo, ["config", "core.fsmonitor", hook]);
    raw(repo, ["config", "diff.external", hook]);
    raw(repo, ["config", "diff.foo.textconv", hook]);
    raw(repo, ["config", "core.hooksPath", temp]);
    const base = (await git.head(repo))!;
    await git.status(repo);
    await git.diff(repo, "a.txt");
    await git.addWorktree(repo, join(temp, "wt"), "hive/safe", base);
    await assert.rejects(access(marker));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test("a folder without Git gets a clear answer, not a failure", async () => {
  const temp = await mkdtemp(join(tmpdir(), "hive-no-git-"));
  try {
    assert.equal(await git.root(temp), null);
    await assert.rejects(git.status(temp), { code: "NOT_GIT" });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

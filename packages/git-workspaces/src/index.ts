import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { realpath, lstat, mkdir, rm } from "node:fs/promises";

const execFile = promisify(execFileCallback);
const READ_TIMEOUT = 15_000;
const ADD_TIMEOUT = 10 * 60_000;
const MAX_BUFFER = 8 * 1024 * 1024;
const MAX_DIFF = 128 * 1024;
const MAX_FILES = 2000;

export type Change = {
  path: string;
  old_path: string | null;
  change:
    "added" | "modified" | "deleted" | "renamed" | "untracked" | "conflicted";
};
type GitError = Error & {
  code:
    | "GIT_FAILED"
    | "GIT_TIMEOUT"
    | "INVALID_PATH"
    | "MERGE_CONFLICT"
    | "NOT_GIT"
    | "WORKTREE_HAS_WORK";
};
function error(code: GitError["code"], message: string): GitError {
  return Object.assign(new Error(message), { code });
}

export function createGit(options: {
  executable: string;
  env: Record<string, string>;
}) {
  const cleanEnv: Record<string, string> = {};
  for (const [key, value] of Object.entries(options.env))
    if (!/^GIT_/i.test(key)) cleanEnv[key] = value;
  Object.assign(cleanEnv, {
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_NO_LAZY_FETCH: "1",
    LC_ALL: "C",
  });
  const run = async (
    cwd: string,
    args: string[],
    timeout = READ_TIMEOUT,
    allowOne = false,
  ) => {
    try {
      const result = await execFile(
        options.executable,
        [
          "--literal-pathspecs",
          "-c",
          "core.fsmonitor=false",
          "-c",
          "core.hooksPath=/dev/null",
          "-c",
          "diff.external=",
          "-c",
          "core.pager=cat",
          "-c",
          "pager.diff=false",
          "-c",
          "pager.status=false",
          ...args,
        ],
        {
          cwd,
          env: cleanEnv,
          timeout,
          maxBuffer: MAX_BUFFER,
          windowsHide: true,
          encoding: "utf8",
        },
      );
      return result.stdout;
    } catch (e) {
      const x = e as NodeJS.ErrnoException & {
        killed?: boolean;
        signal?: string;
        code?: string | number;
        stdout?: string;
        stderr?: string;
      };
      if (x.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return x.stdout ?? "";
      if (x.killed) throw error("GIT_TIMEOUT", "Git took too long");
      if (allowOne && String(x.code) === "1") return x.stdout ?? "";
      if (x.stderr?.includes("not a git repository"))
        throw error(
          "NOT_GIT",
          "This folder does not use Git, so there are no changes to show.",
        );
      throw error("GIT_FAILED", "Git command failed");
    }
  };
  const checkBase = (base: string) => {
    if (!/^(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/.test(base))
      throw error("GIT_FAILED", "Invalid commit");
  };
  const root = async (cwd: string) => {
    try {
      return (await run(cwd, ["rev-parse", "--show-toplevel"])).trim();
    } catch {
      return null;
    }
  };
  const branch = async (cwd: string) => {
    try {
      return (
        await run(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"])
      ).trim();
    } catch {
      return null;
    }
  };
  const head = async (cwd: string) => {
    try {
      return (
        (
          await run(cwd, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"])
        ).trim() || null
      );
    } catch {
      return null;
    }
  };
  /** Files that differ from the index and the last commit, with git's own words. */
  const working = async (cwd: string) => {
    // Always "/", on Windows too.
    const prefix = await run(cwd, ["rev-parse", "--show-prefix"])
      .then((text) => text.replace(/\r?\n$/, ""))
      .catch(() => "");
    const local = (value: string) =>
      value.startsWith(prefix) ? value.slice(prefix.length) : value;
    const parts = (
      await run(cwd, [
        "status",
        "--porcelain=v2",
        "-z",
        "--ignore-submodules=dirty",
        "--untracked-files=all",
        "--",
        ".",
      ])
    ).split("\0");
    parts.pop(); // Empty, or cut off by the output limit.
    const files: Change[] = [];
    for (let i = 0; i < parts.length; i++) {
      const record = parts[i]!;
      const kind = record[0];
      if (kind === "?") {
        const path = local(record.slice(2));
        files.push({ path, old_path: null, change: "untracked" });
        continue;
      }
      if (kind !== "1" && kind !== "2" && kind !== "u") continue;
      const fields = record.split(" ");
      const path = local(
        fields.slice(kind === "u" ? 10 : kind === "2" ? 9 : 8).join(" "),
      );
      const old_path = kind === "2" ? local(parts[++i] ?? "") : null;
      const xy = fields[1] ?? "";
      const change =
        kind === "u"
          ? "conflicted"
          : kind === "2"
            ? "renamed"
            : xy.includes("D")
              ? "deleted"
              : xy.includes("A")
                ? "added"
                : "modified";
      files.push({ path, old_path, change });
    }
    return files;
  };
  const changedSince = async (cwd: string, base: string) => {
    checkBase(base);
    const names = (
      await run(cwd, [
        "diff",
        "--relative",
        "--ignore-submodules=dirty",
        "--no-ext-diff",
        "--no-textconv",
        "--name-status",
        "-z",
        "-M",
        base,
        "--",
        ".",
      ])
    ).split("\0");
    names.pop();
    const files: Change[] = [];
    for (let i = 0; i < names.length;) {
      const code = names[i++]!;
      const first = names[i++] ?? "";
      if (code.startsWith("R"))
        files.push({
          path: names[i++] ?? "",
          old_path: first,
          change: "renamed",
        });
      else
        files.push({
          path: first,
          old_path: null,
          change:
            code === "A" ? "added" : code === "D" ? "deleted" : "modified",
        });
    }
    return files;
  };
  const status = async (cwd: string, base?: string) => {
    const now = await working(cwd);
    const map = new Map<string, Change>();
    if (base === undefined) for (const file of now) map.set(file.path, file);
    else {
      for (const file of await changedSince(cwd, base))
        map.set(file.path, file);
      for (const file of now)
        if (file.change === "untracked" || file.change === "conflicted")
          map.set(file.path, file);
    }
    const files = [...map.values()].sort((a, b) =>
      a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
    );
    return {
      files: files.slice(0, MAX_FILES),
      truncated: files.length > MAX_FILES,
    };
  };
  const validatePath = async (cwd: string, path: string) => {
    if (!path || isAbsolute(path) || path.split(/[\\/]/).includes(".."))
      throw error("INVALID_PATH", "Invalid path");
    const base = await realpath(cwd);
    const full = resolve(base, path);
    let parentPath = resolve(full, "..");
    while (true) {
      try {
        parentPath = await realpath(parentPath);
        break;
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code !== "ENOENT")
          throw error("INVALID_PATH", "Invalid path");
        const next = dirname(parentPath);
        if (next === parentPath) throw error("INVALID_PATH", "Invalid path");
        parentPath = next;
      }
    }
    const parent = parentPath;
    const rel = relative(base, parent);
    if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
      throw error("INVALID_PATH", "Invalid path");
    return full;
  };
  const diff = async (cwd: string, path: string, base?: string) => {
    const full = await validatePath(cwd, path);
    const item = (await working(cwd)).find((f) => f.path === path);
    if (item?.change === "untracked") {
      const info = await lstat(full).catch(() => {
        throw error("INVALID_PATH", "The file is gone");
      });
      if (!info.isSymbolicLink() && info.size > 5 * 1024 * 1024)
        return { text: "", truncated: true, binary: false };
      const out = await run(
        cwd,
        [
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          "--no-color",
          "--no-index",
          "/dev/null",
          path,
        ],
        READ_TIMEOUT,
        true,
      );
      const limited = limitDiff(out);
      return { ...limited, binary: out.includes("Binary files ") };
    }
    if (base !== undefined) checkBase(base);
    const args = [
      "diff",
      "--relative",
      "--ignore-submodules=dirty",
      "--no-ext-diff",
      "--no-textconv",
      "--no-color",
      ...(base ? [base] : []),
      "--",
      path,
    ];
    const out = await run(cwd, args);
    return { ...limitDiff(out), binary: out.includes("Binary files ") };
  };
  const addWorktree = async (
    repo: string,
    path: string,
    branchName: string,
    commit: string,
  ) => {
    if (!/^(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/.test(commit))
      throw error("GIT_FAILED", "Invalid commit");
    const valid = (
      await run(repo, ["check-ref-format", "--branch", branchName])
    ).trim();
    if (!valid || valid !== branchName)
      throw error("GIT_FAILED", "Invalid branch");
    const abs = resolve(path);
    let existed = false;
    let branchExisted = false;
    try {
      await lstat(abs);
      existed = true;
    } catch {
      /* absent */
    }
    try {
      await run(repo, [
        "show-ref",
        "--verify",
        "--quiet",
        `refs/heads/${branchName}`,
      ]);
      branchExisted = true;
    } catch {
      /* absent */
    }
    if (existed || branchExisted)
      throw error("GIT_FAILED", "Worktree path or branch already exists");
    await mkdir(resolve(abs, ".."), { recursive: true });
    try {
      await run(
        repo,
        ["worktree", "add", "-b", branchName, abs, commit],
        ADD_TIMEOUT,
      );
    } catch (cause) {
      try {
        await run(repo, ["worktree", "remove", "--force", abs]);
      } catch {
        /* no entry */
      }
      if (!existed) await rm(abs, { recursive: true, force: true });
      if (!branchExisted)
        try {
          await run(repo, ["branch", "-D", branchName]);
        } catch {
          /* no branch */
        }
      throw cause;
    }
  };
  /** Commits on `tip` that only the branch `own` holds. */
  const unmergedCommits = async (
    cwd: string,
    tip: string,
    own: string | null,
    base: string,
  ) =>
    Number(
      await run(cwd, [
        "rev-list",
        "--count",
        tip,
        "--not",
        base,
        ...(own ? [`--exclude=${own}`] : []),
        "--branches",
        "--remotes",
      ]),
    );
  const worktreeState = async (path: string, base: string, _repo: string) => {
    checkBase(base);
    return {
      dirty: (await working(path)).length > 0,
      unmerged: await unmergedCommits(path, "HEAD", await branch(path), base),
    };
  };
  const removeWorktree = async (
    repo: string,
    path: string,
    branchName: string,
    base: string,
    discard: boolean,
  ) => {
    checkBase(base);
    const abs = resolve(path);
    const missing = await lstat(abs).then(
      () => false,
      () => true,
    );
    // git prints real paths, and macOS puts /var behind a link.
    const real = async (at: string): Promise<string> =>
      realpath(at).catch(async () =>
        dirname(at) === at ? at : join(await real(dirname(at)), basename(at)),
      );
    const canonical = await real(abs);
    const entries = (await run(repo, ["worktree", "list", "--porcelain"]))
      // No -z: Git before 2.36 does not have it.
      .split(/\r?\n\r?\n/)
      .map((entry) => entry.split(/\r?\n/).filter(Boolean))
      .filter((entry) => entry.length);
    let listed: string[] | undefined;
    for (const entry of entries.slice(1))
      // The first is the main worktree.
      if ((await real(resolve(entry[0]!.slice(9)))) === canonical)
        listed = entry;
    if (missing && !listed) {
      // Someone removed the copy with git itself; only the branch may be left.
      const kept = await run(repo, [
        "for-each-ref",
        "--format=%(refname)",
        `refs/heads/${branchName}`,
      ]);
      if (!kept.trim()) return;
    } else if (!listed?.includes(`branch refs/heads/${branchName}`))
      throw error(
        "GIT_FAILED",
        "This copy does not match its repository and branch",
      );
    if (!discard) {
      const { dirty, unmerged } = missing
        ? {
            dirty: false,
            unmerged: await unmergedCommits(
              repo,
              `refs/heads/${branchName}`,
              branchName,
              base,
            ),
          }
        : await worktreeState(abs, base, repo);
      if (dirty || unmerged)
        throw error(
          "WORKTREE_HAS_WORK",
          "This copy has changes or commits that are nowhere else",
        );
    }
    if (missing) await run(repo, ["worktree", "prune"]);
    else
      await run(
        repo,
        ["worktree", "remove", ...(discard ? ["--force"] : []), "--", abs],
        ADD_TIMEOUT,
      );
    await run(repo, ["branch", "-D", "--", branchName]);
  };
  const commitAll = async (
    cwd: string,
    message: string,
  ): Promise<string | null> => {
    const top = (await root(cwd)) ?? cwd;
    await run(top, ["add", "-A"], ADD_TIMEOUT);
    try {
      await run(top, ["diff", "--cached", "--quiet"]);
      return null;
    } catch (cause) {
      if ((cause as GitError).code !== "GIT_FAILED") throw cause;
    }
    await run(
      top,
      [
        "-c",
        "user.name=The Hive",
        "-c",
        "user.email=the-hive@localhost",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "-m",
        message,
      ],
      ADD_TIMEOUT,
    );
    return head(top);
  };
  const merge = async (
    cwd: string,
    branchName: string,
    message: string,
  ): Promise<string> => {
    const mergeOpen = async () => {
      try {
        await run(cwd, ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"]);
        return true;
      } catch {
        return false;
      }
    };
    if (await mergeOpen())
      throw error("GIT_FAILED", "A merge is already open in this folder");
    const configValue = async (key: string) => {
      try {
        return (await run(cwd, ["config", key])).trim();
      } catch {
        return "";
      }
    };
    const identity =
      (await configValue("user.email")) && (await configValue("user.name"))
        ? []
        : ["-c", "user.name=The Hive", "-c", "user.email=the-hive@localhost"];
    try {
      await run(
        cwd,
        [
          "-c",
          "commit.gpgsign=false",
          ...identity,
          "merge",
          "--no-edit",
          "-m",
          message,
          `refs/heads/${branchName}`,
        ],
        ADD_TIMEOUT,
      );
    } catch (cause) {
      const open = await mergeOpen();
      if (open)
        try {
          await run(cwd, ["merge", "--abort"]);
        } catch {
          /* nothing to abort */
        }
      if ((cause as GitError).code === "GIT_TIMEOUT") throw cause;
      if (open)
        throw error(
          "MERGE_CONFLICT",
          "The changes do not fit together. Nothing was merged.",
        );
      throw error(
        "MERGE_CONFLICT",
        "Git refused the merge, for example because files there have changes that are not committed. Nothing was merged.",
      );
    }
    const current = await head(cwd);
    if (!current) throw error("GIT_FAILED", "Git command failed");
    return current;
  };
  return {
    root,
    branch,
    head,
    status,
    diff,
    addWorktree,
    worktreeState,
    removeWorktree,
    commitAll,
    merge,
  };
}
function limitDiff(text: string) {
  if (text.length <= MAX_DIFF) return { text, truncated: false };
  const end = text.lastIndexOf("\n", MAX_DIFF);
  return { text: text.slice(0, end < 0 ? 0 : end + 1), truncated: true };
}

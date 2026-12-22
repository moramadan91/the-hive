# Phase 3 plan: desktop local execution

Approved to start on 2026-12-22. Covers the blueprint list: project registration, agent detection, integrated terminal, process manager, local SQLite, local logs and artifacts, Git and worktree isolation.

No AI agent runs in this phase. The process manager gets its first user from **commands**: the person types a command, such as `npm test`, and The Hive runs it in the project or in its own Git worktree. Phase 4 puts agent adapters on the same process manager.

## Rules for this phase

1. A terminal and a run are different things. A terminal belongs to the person: a real shell, kept in memory only, never saved. A run is managed: logged, limited in time, redacted, listed in the Task Queue.
2. Nothing here is reachable from the cloud, the phone or the website. The methods exist only on the local socket.
3. The command text of a run goes through the person's own shell because the person typed it on this computer. Agents and remote commands must never use this path. They use argument arrays (decision 9).
4. Repository content is untrusted. Git runs without hooks, external diff tools, text converters or file system monitors.
5. The user's own working copy is never changed. The Hive adds a branch and a worktree and says that uncommitted changes are not included.
6. A worktree with changes or unmerged commits is never deleted without a second, explicit confirmation.
7. Agent detection only looks for a program and asks for its version. It never opens a provider's login files and does not claim that somebody is signed in.

## Packages

### `packages/security`

```ts
/** Stateful, line based. push returns finished redacted text, end flushes. */
export function createRedactor(): {
  push(chunk: string): string;
  end(): string;
};
export function redact(text: string): string;
```

### `packages/terminal`

```ts
export type Terminal = {
  read(after: number, waitMs: number): Promise<TerminalChunk>;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  close(): Promise<void>;
  readonly exited: boolean;
  readonly exitCode: number | null;
};
/** next is a character offset since the start. truncated: older output than `after` was dropped. */
export type TerminalChunk = {
  data: string;
  next: number;
  truncated: boolean;
  exited: boolean;
  exit_code: number | null;
};
export function openTerminal(options: {
  shell: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  cols: number;
  rows: number;
}): Terminal;

export type ProcessOutcome = {
  exit_code: number | null;
  signal: string | null;
  reason:
    "exited" | "cancelled" | "time_limit" | "silence_limit" | "spawn_failed";
};
export type ManagedProcess = {
  pid: number | null;
  started: Promise<string | null>; // process start time as the OS reports it
  cancel(): void;
  done: Promise<ProcessOutcome>;
};
export function startProcess(options: {
  executable: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  windowsVerbatimArguments?: boolean;
  timeLimitMs: number;
  silenceLimitMs: number;
  onOutput(text: string): void; // stdout and stderr in arrival order, valid UTF-8
}): ManagedProcess;
/** Kill a leftover process tree only when the pid still has the same start time. */
export function killIfSame(pid: number, started: string): Promise<boolean>;
export function buildEnv(
  source: NodeJS.ProcessEnv,
  path: string,
): Record<string, string>;
```

### `packages/git-workspaces`

```ts
export type Change = {
  path: string;
  old_path: string | null;
  change:
    "added" | "modified" | "deleted" | "renamed" | "untracked" | "conflicted";
};
export function createGit(options: {
  executable: string;
  env: Record<string, string>;
}): {
  root(cwd: string): Promise<string | null>;
  branch(cwd: string): Promise<string | null>; // null when detached
  head(cwd: string): Promise<string | null>; // null before the first commit
  status(
    cwd: string,
    base?: string,
  ): Promise<{ files: Change[]; truncated: boolean }>;
  diff(
    cwd: string,
    path: string,
    base?: string,
  ): Promise<{ text: string; truncated: boolean; binary: boolean }>;
  addWorktree(
    repo: string,
    path: string,
    branch: string,
    commit: string,
  ): Promise<void>;
  worktreeState(
    path: string,
    base: string,
    repo: string,
  ): Promise<{ dirty: boolean; unmerged: number }>;
  removeWorktree(
    repo: string,
    path: string,
    branch: string,
    base: string,
    discard: boolean,
  ): Promise<void>;
};
```

With `base`, status and diff show everything that changed since that commit: committed, uncommitted and untracked.

## Runner methods

| Method             | Input                                       | Result                                                                 |
| ------------------ | ------------------------------------------- | ---------------------------------------------------------------------- |
| `projects.list`    |                                             | adds `git: boolean` to every project                                   |
| `terminal.open`    | `projectId, worktreeId \| null, cols, rows` | a terminal entry                                                       |
| `terminal.list`    |                                             | `[{ id, project_id, worktree_id, title, cwd, exited, exit_code }]`     |
| `terminal.read`    | `terminalId, after, waitMs` (at most 2000)  | `TerminalChunk`                                                        |
| `terminal.write`   | `terminalId, data` (at most 64 KB)          | `{ ok: true }`                                                         |
| `terminal.resize`  | `terminalId, cols, rows`                    | `{ ok: true }`                                                         |
| `terminal.close`   | `terminalId`                                | `{ ok: true }`                                                         |
| `runs.start`       | `projectId, command, isolated`              | a run                                                                  |
| `runs.list`        |                                             | the newest 200 runs, newest first                                      |
| `runs.log`         | `runId, after` (byte offset)                | `{ data, next, size }`                                                 |
| `runs.cancel`      | `runId`                                     | a run                                                                  |
| `runs.remove`      | `runId`                                     | `{ removed: boolean }`, finished runs only, deletes the log            |
| `git.status`       | `projectId, worktreeId \| null`             | `{ branch, head, base, files, truncated }`                             |
| `git.diff`         | `projectId, worktreeId \| null, path`       | `{ text, truncated, binary }`                                          |
| `worktrees.list`   |                                             | `[{ id, project_id, run_id, path, branch, base_commit, created_at }]`  |
| `worktrees.remove` | `worktreeId, discard`                       | `{ removed: true }` or error `WORKTREE_HAS_WORK`                       |
| `agents.list`      | `rescan`                                    | `[{ id, name, installed, path, version, problem }]`                    |
| `settings.get`     |                                             | `{ retention_days, parallel_runs, time_limit_min, silence_limit_min }` |
| `settings.set`     | any of those keys                           | the same object                                                        |

A run: `{ id, project_id, worktree_id, command, command_redacted, cwd, status, reason, exit_code, created_at, started_at, ended_at, log_size, log_truncated }`.
`status` uses the task words: `QUEUED`, `PREPARING_WORKSPACE`, `RUNNING`, `COMPLETED`, `FAILED`, `CANCELLED`, `BLOCKED`. `BLOCKED` only with reason `device_restarted`.
`reason`: `null`, `user_cancelled`, `time_limit`, `silence_limit`, `spawn_failed`, `workspace_failed`, `device_restarted`.

`command_redacted` is true when a secret was cut out of the saved command.

Error codes the pages react to: `WORKTREE_HAS_WORK`, `WORKTREE_IN_USE`, `PROJECT_IN_USE`, `RUN_ACTIVE` (stop it first), `RUN_HAS_COPY` (delete its copy first), `TERMINAL_FAILED`, `REPLY_TOO_LARGE`, `NOT_FOUND`, `LIMIT_REACHED`, `GIT_FAILED`, `GIT_TIMEOUT`, `GIT_NOT_FOUND`.

Defaults: 2 runs at once (1 to 8), 60 minutes per run, 10 minutes without output, logs kept 30 days (7, 30, 90 or `null` for always), 10 MB per log, 16 terminals.

A reply must stay under the 1 MiB frame even when every character is escaped, so one read returns at most 128 K characters.

## Files on disk

- Logs: `<data folder>/logs/<run id>.log`, owner only, already redacted.
- Worktrees: `~/.the-hive/worktrees/<project id, 8>/<run id, 8>`. Not in Application Support, because many build tools fail on paths with spaces. With `--data-dir` they go to `<data folder>/worktrees`.
- Branch: `the-hive/<run id, 8>`.

## After a restart

Runs that were active become `BLOCKED` with `device_restarted`. Leftover processes are stopped only when pid and start time both match. Nothing resumes by itself.

## Done when

- A project is added with a folder picker, and its Git branch is shown.
- Installed agent programs are found when the app is opened from Finder, where `PATH` is short.
- Two terminals work side by side, survive changing the page and closing the window, and leave no process after quitting.
- A command runs in its own worktree, its log and result are saved, and the project folder is unchanged.
- Cancel stops the whole process tree. Time limits work.
- A secret printed by a command is not in the log file.
- A worktree with changes is not removed without the second confirmation.
- All of it passes on macOS here and on Windows in CI.

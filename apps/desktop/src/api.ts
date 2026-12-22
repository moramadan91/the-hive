import { invoke } from "@tauri-apps/api/core";

export type RunStatus =
  | "QUEUED"
  | "PREPARING_WORKSPACE"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "BLOCKED";
export type Run = {
  id: string;
  project_id: string;
  worktree_id: string | null;
  command: string;
  command_redacted: boolean;
  cwd: string;
  status: RunStatus;
  reason: string | null;
  exit_code: number | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  log_size: number;
  log_truncated: boolean;
};
export type Worktree = {
  id: string;
  project_id: string;
  run_id: string;
  path: string;
  branch: string;
  base_commit: string;
  created_at: string;
};
export type Change = {
  path: string;
  old_path: string | null;
  change:
    "added" | "modified" | "deleted" | "renamed" | "untracked" | "conflicted";
};
export type TerminalInfo = {
  id: string;
  project_id: string;
  worktree_id: string | null;
  title: string;
  cwd: string;
  exited: boolean;
  exit_code: number | null;
};
export type Agent = {
  id: string;
  name: string;
  installed: boolean;
  path: string | null;
  version: string | null;
  problem: string | null;
};
export type Settings = {
  retention_days: number | null;
  parallel_runs: number;
  time_limit_min: number;
  silence_limit_min: number;
};
export type RunnerError = { code: string; message: string };
export async function call<T>(
  method: string,
  fields: Record<string, unknown> = {},
): Promise<T> {
  try {
    return await invoke<T>("runner_request", { method, fields });
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && "message" in e)
      throw e as RunnerError;
    throw { code: "REQUEST_FAILED", message: String(e) } satisfies RunnerError;
  }
}
export function errorMessage(e: unknown): string {
  return e && typeof e === "object" && "message" in e
    ? String((e as RunnerError).message)
    : String(e);
}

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
  agent_id: string | null;
  access: "read" | "edit" | null;
  parent_run_id: string | null;
  summary: string | null;
  failure: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  may_delegate: boolean;
  model: string | null;
  effort: string | null;
  remote_device_id: string | null;
};
export type RemoteStatus = {
  signed_in: boolean;
  device: string | null;
  connected: boolean;
  policy: "read_only" | "standard";
  phones: {
    id: string;
    name: string;
    platform: "ios" | "android";
    paired_at: string;
  }[];
  projects: { id: string; name: string; enabled: boolean }[];
  pairing: null | {
    state: "waiting" | "confirm" | "failed";
    offer: string | null;
    expires_at: string;
    phone: { name: string; platform: "ios" | "android" } | null;
    error: "expired" | "wrong_proof" | "offline" | null;
  };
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
  supported: boolean;
  state:
    | "not_installed"
    | "not_supported"
    | "not_connected"
    | "connected"
    | "signed_out";
  install_command: string | null;
  connected_at: string | null;
  models: { id: string; name: string; efforts?: string[] }[];
  efforts: string[];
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

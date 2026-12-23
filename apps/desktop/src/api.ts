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
  /** The SEO skill it worked with. */
  skill_name: string | null;
};
export type Level = "high" | "medium" | "low";
export type SiteCheck = {
  id: string;
  url: string;
  status: "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  error: string | null;
  created_at: string;
  ended_at: string | null;
  pages_seen: number;
  /** Only when one check is asked for. */
  report: {
    pages: { url: string; status: number }[];
    problems: {
      id: string;
      level: Level;
      title: string;
      why: string;
      fix: string;
      pages: { url: string; detail: string }[];
      count: number;
    }[];
    more: boolean;
  } | null;
};
export type SearchStatus = {
  state: "unavailable" | "signed_out" | "waiting" | "working" | "connected";
  error: string | null;
};
export type Numbers = {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
};
export type SearchRow = Numbers & { key: string; before: Numbers | null };
export type SearchReport = {
  site: string;
  from: string;
  to: string;
  days: number;
  now: Numbers;
  before: Numbers;
  by_day: { date: string; clicks: number; impressions: number }[];
  queries: SearchRow[];
  pages: SearchRow[];
};
/** Asks the runner for Google's sign-in page and opens it in the browser. */
export async function connectSearch(): Promise<SearchStatus> {
  return invoke<SearchStatus>("search_connect");
}
export type AdsAccount = {
  id: string;
  name: string;
  currency: string;
  zone: string;
  manager: string | null;
};
export type AdsNumbers = {
  cost: number;
  clicks: number;
  impressions: number;
  conversions: number;
  value: number;
};
export type AdsCampaign = AdsNumbers & {
  id: string;
  name: string;
  status: string;
  kind: string;
  before: AdsNumbers | null;
};
export type AdsSearch = AdsNumbers & { key: string };
export type AdsReport = {
  account: AdsAccount;
  from: string;
  to: string;
  days: number;
  now: AdsNumbers;
  before: AdsNumbers;
  by_day: { date: string; cost: number; clicks: number; conversions: number }[];
  campaigns: AdsCampaign[];
  searches: AdsSearch[];
};
/** Asks the runner for Google's sign-in page and opens it in the browser. */
export async function connectAds(): Promise<SearchStatus> {
  return invoke<SearchStatus>("ads_connect");
}
export type SkillSource = {
  repo: string;
  commit: string;
  path: string;
  author: string;
  license: string | null;
};
export type Skill = {
  id: string;
  name: string;
  category: string;
  what: string;
  ask: string;
  url: boolean;
  check: boolean;
  search: boolean;
  ads?: boolean;
  /** Null: written by The Hive. */
  source: SkillSource | null;
  added: boolean;
};
export type FoundSkills = {
  repo: string;
  commit: string;
  license: string | null;
  skills: { path: string; name: string }[];
  more: boolean;
};
export type SkillPreview = {
  token: string;
  name: string;
  what: string;
  text: string;
  source: SkillSource;
  notes: string[];
};
export type RenderJob =
  | {
      kind: "remotion";
      composition: string;
      format: "mp4" | "mov" | "gif" | "png";
    }
  | { kind: "blender"; file: string; frame: number | null }
  | { kind: "convert"; file: string; to: "share" | "small" | "gif" | "sound" }
  | { kind: "command"; command: string; output: string }
  | {
      kind: "image";
      prompt: string;
      model: string | null;
      pictures: string[];
      /** An earlier result, which comes before the pictures. */
      of: string | null;
      /** Change the first picture and keep the rest of it. */
      change: boolean;
    };
export type Render = Pick<
  Run,
  | "id"
  | "project_id"
  | "status"
  | "reason"
  | "exit_code"
  | "created_at"
  | "started_at"
  | "ended_at"
> & {
  title: string;
  job: RenderJob;
  progress: number;
  problem:
    | "missing_program"
    | "no_output"
    | "bad_output"
    | "signed_out"
    | "limit"
    | null;
  summary: string | null;
  file: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  checked: boolean;
  /** Pictures only: a copy is in Downloads. */
  saved: boolean;
  /** Pictures only: when it goes away, unless it is downloaded. */
  expires_at: string | null;
};
export type RenderTools = {
  ffmpeg: boolean;
  blender: boolean;
  remotion: boolean;
};
export type Compositions = {
  state: "loading" | "ready" | "failed";
  list: {
    id: string;
    width: number;
    height: number;
    fps: number | null;
    frames: number | null;
    still: boolean;
  }[];
  error: string | null;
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
export type PlanTask = {
  key: string;
  title: string;
  instructions: string;
  criteria: string[];
  files: string[];
  depends_on: string[];
  access: "read" | "edit";
  agent_id: string;
  model: string | null;
  effort: string | null;
  status: "WAITING" | "RUNNING" | "REVIEWING" | "DONE" | "FAILED" | "SKIPPED";
  note: string | null;
  summary: string | null;
};
export type Plan = {
  id: string;
  project_id: string;
  goal: string;
  status:
    | "PLANNING"
    | "WAITING_APPROVAL"
    | "RUNNING"
    | "PAUSED"
    | "READY"
    | "APPLIED"
    | "COMPLETED"
    | "FAILED"
    | "CANCELLED";
  lead_agent: string;
  lead_model: string | null;
  lead_effort: string | null;
  review: boolean;
  fallback: boolean;
  check_command: string | null;
  check_exit: number | null;
  summary: string | null;
  error: string | null;
  worktree_id: string | null;
  tasks: PlanTask[];
};
export type Count = {
  tasks: number;
  input_tokens: number;
  output_tokens: number;
};
export type UsageCard = {
  agent_id: string;
  name: string;
  limits: {
    plan: string | null;
    windows: {
      minutes: number | null;
      label: string | null;
      used_percent: number;
      resets_at: string | null;
    }[];
  } | null;
  source: string | null;
  checked_at: string | null;
  can_read: boolean;
  error: boolean;
  counted: { today: Count; week: Count; month: Count };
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

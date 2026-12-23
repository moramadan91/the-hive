import { z } from "zod";
import { TaskRun, Checkpoint as CheckpointSchema, Task } from "./task.ts";
import { PolicyLevel } from "./policy.ts";
import { ApprovalRequest } from "./policy.ts";
import type { ModelCatalogEntry } from "./connection.ts";
import { Connection } from "./connection.ts";
import { ProviderError } from "./errors.ts";
import {
  Id,
  RelativePath,
  Timestamp,
  TEXT_LIMITS,
  ModelIdentifier,
} from "./common.ts";

const AgentEventBase = {
  run_id: Id,
  seq: z.number().int().nonnegative(),
  at: Timestamp,
};
const LogExcerpt = z.string().max(TEXT_LIMITS.logExcerpt);
export const AgentEvent = z.discriminatedUnion("type", [
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("started"),
    data: z.strictObject({ model_id: z.string() }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("message"),
    data: z.strictObject({ text: LogExcerpt }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("tool_call"),
    data: z.strictObject({ tool_name: z.string(), input: LogExcerpt }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("output"),
    data: z.strictObject({ text: LogExcerpt }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("file_changed"),
    data: z.strictObject({
      path: RelativePath,
      change: z.enum(["created", "modified", "deleted"]),
    }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("usage"),
    data: z.strictObject({
      input_tokens: z.number().int().nonnegative().nullable(),
      output_tokens: z.number().int().nonnegative().nullable(),
      amount_micros: z.number().int().nonnegative().nullable(),
    }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("approval_requested"),
    data: z.strictObject({ approval: ApprovalRequest }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("needs_input"),
    data: z.strictObject({
      prompt: LogExcerpt,
      pending_approval_id: Id.nullable(),
    }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("error"),
    data: z.strictObject({ error: ProviderError }),
  }),
  z.strictObject({
    ...AgentEventBase,
    type: z.literal("finished"),
    data: z.strictObject({
      outcome: TaskRun.shape.outcome.unwrap(),
      exit_code: z.number().int().nullable(),
    }),
  }),
]);
export type AgentEvent = z.infer<typeof AgentEvent>;

export interface RuntimeDetection {
  installed: boolean;
  executable: string | null;
  version: string | null;
}
export interface AuthCheck {
  auth_state: (typeof Connection.shape.auth_state)["_output"];
  account_label: string | null;
}
export type AgentRunRequest = {
  prompt: string;
  /** read: no changes. edit: may change files in cwd. */
  access: "read" | "edit";
  cwd: string;
  /** Path of a file with the Hive MCP server, or null. */
  mcp_config: string | null;
  /** One of the adapter's models and efforts, or null for the agent's own. */
  model?: string | null;
  effort?: string | null;
  /** Path of a file that holds the prompt, when the adapter asks for one. */
  prompt_file?: string | null;
};
export type CliInvocation = { args: string[]; stdin: string };
export type AgentFailure =
  "signed_out" | "limit_reached" | "overloaded" | "network" | "other";
/** What a provider's own program says about the plan. Nothing here is estimated. */
export type AgentLimits = {
  plan: string | null;
  windows: {
    minutes: number | null;
    label: string | null;
    used_percent: number;
    resets_at: string | null;
  }[];
};
export type AgentLine =
  | { type: "message"; text: string }
  | { type: "command"; text: string; exit_code: number | null }
  | { type: "tool"; name: string; detail: string }
  | { type: "file"; path: string }
  | { type: "denied"; name: string }
  | { type: "usage"; input_tokens: number; output_tokens: number }
  | { type: "failed"; reason: AgentFailure; text: string }
  | { type: "limits"; limits: AgentLimits }
  | { type: "result"; text: string };
/** efforts: only when they differ from the adapter's own list. */
export type AgentModel = { id: string; name: string; efforts?: string[] };
export type CliAdapter = {
  id: string;
  /** The provider's official install command. */
  install: { macos: string; windows: string };
  /** What a person can choose from. Empty when there is no choice. */
  models: AgentModel[];
  efforts: string[];
  /** Asks the program itself for its models. `models` is the fallback. */
  modelList?: { args: string[]; parse(stdout: string): AgentModel[] };
  /** Asks the program for the plan's limits, without using any of them. stdin stays open until parse finds the answer. */
  limits?: {
    args: string[];
    stdin: string;
    source: string;
    parse(line: string): AgentLimits | null;
  };
  /** The program reads the prompt from a file, not from stdin. */
  promptFile?: true;
  signInArgs: string[];
  statusArgs: string[];
  signedIn(result: { exit_code: number | null; stdout: string }): boolean;
  buildInvocation(request: AgentRunRequest): CliInvocation;
  /** One line of stdout. An unknown or broken line gives []. */
  parseLine(line: string): AgentLine[];
};
export interface ApiAdapter {
  id: string;
  provider_id: string;
  validateConnection(
    getSecret: () => Promise<string>,
  ): Promise<
    AuthCheck & { entitlement: "verified" | "unverified" | "action_required" }
  >;
  listModels(getSecret: () => Promise<string>): Promise<ModelCatalogEntry[]>;
  run(
    request: AgentRunRequest,
    context: { signal: AbortSignal; getSecret: () => Promise<string> },
  ): AsyncIterable<AgentEvent>;
}

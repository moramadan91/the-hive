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

export const AgentRunRequest = z.strictObject({
  run_id: Id,
  task: Task,
  model_id: ModelIdentifier,
  role: z.enum(["lead", "worker", "reviewer"]),
  worktree_path: z.string().min(1),
  policy_level: PolicyLevel,
  instructions: z.string(),
  checkpoint: CheckpointSchema.nullable(),
});
export type AgentRunRequest = z.infer<typeof AgentRunRequest>;
export const CliInvocation = z.strictObject({
  executable: z
    .string()
    .min(1)
    .refine(
      (p) =>
        p.startsWith("/") ||
        /^[A-Za-z]:[\\/]/.test(p) ||
        /^\\\\[^\\]+\\[^\\]+/.test(p),
      { message: "Executable must be an absolute POSIX or Windows path" },
    ),
  args: z.array(z.string()),
  cwd: z.string().min(1),
  env_allowlist: z.array(z.string().min(1)),
  stdin: z.string().nullable(),
  timeout_ms: z.number().int().positive(),
});
export type CliInvocation = z.infer<typeof CliInvocation>;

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
export interface ProcessResult {
  exit_code: number | null;
  signal: string | null;
  timed_out: boolean;
  cancelled: boolean;
  stderr_tail: string;
}
export interface CliAdapter {
  id: string;
  provider_id: string;
  detect(): Promise<RuntimeDetection>;
  checkAuth(): Promise<AuthCheck>;
  listModels(): Promise<ModelCatalogEntry[]>;
  buildInvocation(request: AgentRunRequest): CliInvocation;
  parseLine(line: string, stream: "stdout" | "stderr"): AgentEvent[];
  classifyExit(result: ProcessResult): ProviderError | null;
}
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

import { z } from "zod";
import {
  Id,
  Timestamp,
  RelativePath,
  TEXT_LIMITS,
  CommitIdentifier,
  BranchIdentifier,
} from "./common.ts";
import { ProviderError } from "./errors.ts";
import { PolicyLevel } from "./policy.ts";
import { AgentRole } from "./connection.ts";
export const TaskStatus = z.enum([
  "DRAFT",
  "PLANNED",
  "WAITING_APPROVAL",
  "QUEUED",
  "PREPARING_WORKSPACE",
  "RUNNING",
  "NEEDS_INPUT",
  "BLOCKED",
  "VERIFYING",
  "REVIEW_REQUIRED",
  "FAILED",
  "COMPLETED",
  "CANCELLED",
]);
export type TaskStatus = z.infer<typeof TaskStatus>;
export const TASK_TRANSITIONS = {
  DRAFT: ["PLANNED", "CANCELLED"],
  PLANNED: ["WAITING_APPROVAL", "QUEUED", "CANCELLED"],
  WAITING_APPROVAL: ["QUEUED", "PLANNED", "CANCELLED"],
  QUEUED: ["PREPARING_WORKSPACE", "BLOCKED", "CANCELLED"],
  PREPARING_WORKSPACE: ["RUNNING", "FAILED", "CANCELLED"],
  RUNNING: [
    "VERIFYING",
    "NEEDS_INPUT",
    "BLOCKED",
    "QUEUED",
    "FAILED",
    "CANCELLED",
  ],
  NEEDS_INPUT: ["RUNNING", "QUEUED", "FAILED", "CANCELLED"],
  BLOCKED: ["QUEUED", "FAILED", "CANCELLED"],
  VERIFYING: ["REVIEW_REQUIRED", "QUEUED", "FAILED", "CANCELLED"],
  REVIEW_REQUIRED: ["COMPLETED", "QUEUED", "FAILED", "CANCELLED"],
  FAILED: ["QUEUED"],
  COMPLETED: [],
  CANCELLED: [],
} as const satisfies Record<TaskStatus, readonly TaskStatus[]>;
export function canTransitionTask(from: TaskStatus, to: TaskStatus): boolean {
  return (TASK_TRANSITIONS[from] as readonly TaskStatus[]).includes(to);
}
export const Task = z
  .strictObject({
    id: Id,
    project_id: Id,
    title: z.string().min(1).max(TEXT_LIMITS.title),
    description: z.string().max(TEXT_LIMITS.description),
    acceptance_criteria: z
      .array(z.string().min(1).max(TEXT_LIMITS.summary))
      .min(1)
      .max(50),
    status: TaskStatus,
    blocked_reason: z
      .enum([
        "user_paused",
        "dependency",
        "quota",
        "no_eligible_worker",
        "consent_required",
        "device_restarted",
      ])
      .nullable(),
    pending_approval_id: Id.nullable(),
    depends_on: z.array(Id),
    policy_level: PolicyLevel,
    created_by_device_id: Id,
    created_at: Timestamp,
    updated_at: Timestamp,
  })
  .refine(
    (value) => (value.status === "BLOCKED") === (value.blocked_reason !== null),
    {
      message: "blocked_reason is required exactly for BLOCKED",
      path: ["blocked_reason"],
    },
  );
export type Task = z.infer<typeof Task>;
export const TaskRun = z.strictObject({
  id: Id,
  task_id: Id,
  attempt: z.number().int().min(1),
  model_entry_id: Id,
  role: z.enum(["lead", "worker", "reviewer"]),
  started_at: Timestamp,
  ended_at: Timestamp.nullable(),
  exit_code: z.number().int().nullable(),
  outcome: z
    .enum(["succeeded", "failed", "cancelled", "handed_off"])
    .nullable(),
  error: ProviderError.nullable(),
});
export type TaskRun = z.infer<typeof TaskRun>;
export const CheckpointCriterion = z.strictObject({
  text: z.string().max(TEXT_LIMITS.summary),
  state: z.enum(["met", "unmet", "unverified"]),
});
export type CheckpointCriterion = z.infer<typeof CheckpointCriterion>;
export const CheckpointTest = z.strictObject({
  command: z.string(),
  exit_code: z.number().int(),
  summary: z.string().max(TEXT_LIMITS.summary),
});
export type CheckpointTest = z.infer<typeof CheckpointTest>;
export const Checkpoint = z.strictObject({
  id: Id,
  task_id: Id,
  from_run_id: Id,
  base_commit: CommitIdentifier,
  head_commit: CommitIdentifier,
  branch: BranchIdentifier,
  files_changed: z.array(RelativePath),
  criteria: z.array(CheckpointCriterion),
  tests: z.array(CheckpointTest),
  work_done: z.string().max(TEXT_LIMITS.description),
  remaining_work: z.string().max(TEXT_LIMITS.description),
  reason: ProviderError.nullable(),
  created_at: Timestamp,
});
export type Checkpoint = z.infer<typeof Checkpoint>;

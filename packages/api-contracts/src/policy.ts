import { z } from "zod";
import { Id, Timestamp, TEXT_LIMITS, Sha256Hex } from "./common.ts";
export const PolicyLevel = z.enum([
  "read_only",
  "standard",
  "elevated",
  "critical",
]);
export type PolicyLevel = z.infer<typeof PolicyLevel>;
export const ACTION_LEVELS = {
  read_project: "read_only",
  read_status: "read_only",
  run_agent: "standard",
  write_workspace: "standard",
  run_tests: "standard",
  install_dependency: "elevated",
  modify_environment: "elevated",
  network_command: "elevated",
  write_outside_worktree: "elevated",
  enable_paid_billing: "elevated",
  merge_protected_branch: "critical",
  push: "critical",
  deploy: "critical",
  delete_data: "critical",
  access_production: "critical",
} as const;
export const ActionKind = z.enum([
  "read_project",
  "read_status",
  "run_agent",
  "write_workspace",
  "run_tests",
  "install_dependency",
  "modify_environment",
  "network_command",
  "write_outside_worktree",
  "enable_paid_billing",
  "merge_protected_branch",
  "push",
  "deploy",
  "delete_data",
  "access_production",
]);
export type ActionKind = z.infer<typeof ActionKind>;
export function requiresApproval(
  action: ActionKind,
  granted_level: PolicyLevel,
): boolean {
  const levels: PolicyLevel[] = [
    "read_only",
    "standard",
    "elevated",
    "critical",
  ];
  const needed = ACTION_LEVELS[action];
  return (
    needed === "critical" ||
    levels.indexOf(needed) > levels.indexOf(granted_level)
  );
}
export const ApprovalRequest = z
  .strictObject({
    id: Id,
    task_id: Id,
    run_id: Id.nullable(),
    action: ActionKind,
    level: PolicyLevel,
    summary: z.string().min(1).max(TEXT_LIMITS.summary),
    project_id: Id,
    device_id: Id,
    action_digest: Sha256Hex,
    created_at: Timestamp,
    expires_at: Timestamp,
  })
  .refine((value) => value.level === ACTION_LEVELS[value.action], {
    message: "Approval level must match action",
    path: ["level"],
  })
  .refine(
    (value) => Date.parse(value.expires_at) > Date.parse(value.created_at),
    {
      message: "Expiry must be after creation",
      path: ["expires_at"],
    },
  );
export type ApprovalRequest = z.infer<typeof ApprovalRequest>;
export const ApprovalDecision = z.strictObject({
  approval_id: Id,
  action_digest: Sha256Hex,
  decision: z.enum(["approve", "reject"]),
  decided_at: Timestamp,
});
export type ApprovalDecision = z.infer<typeof ApprovalDecision>;

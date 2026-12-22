import { z } from "zod";
import { Id, Timestamp, Money, TEXT_LIMITS } from "./common.ts";
import { ActionKind } from "./policy.ts";
import { BillingSource, TaskType, CapabilityName } from "./connection.ts";
export const Tier = z.enum(["economy", "standard", "strong", "frontier"]);
export type Tier = z.infer<typeof Tier>;
export const TaskClassification = z
  .strictObject({
    task_type: TaskType,
    complexity: z.enum(["low", "medium", "high"]),
    uncertainty: z.enum(["low", "medium", "high"]),
    context_tokens: z.number().int().positive(),
    required_capabilities: z.array(CapabilityName),
    action_kinds: z.array(ActionKind),
    risk: z.enum(["low", "medium", "high"]),
    reversible: z.boolean(),
    latency: z.enum(["interactive", "background"]),
    verification: z.strictObject({
      run_tests: z.boolean(),
      independent_review: z.boolean(),
    }),
    minimum_tier: Tier,
  })
  .refine(
    (value) =>
      (value.risk !== "high" && value.reversible) ||
      value.verification.independent_review,
    {
      message: "High risk or irreversible tasks require independent review",
      path: ["verification", "independent_review"],
    },
  );
export type TaskClassification = z.infer<typeof TaskClassification>;
export const RoutingRule = z.strictObject({
  task_types: z.array(TaskType),
  minimum_tier: Tier.optional(),
  preferred_entry_ids: z.array(Id).optional(),
});
export type RoutingRule = z.infer<typeof RoutingRule>;
export const RoutingPolicy = z.strictObject({
  mode: z.enum(["automatic", "manual"]),
  strategy: z.enum(["cost_first", "quality_first"]),
  rules: z.array(RoutingRule),
  fallback_entry_ids: z.array(Id),
  allow_provider_switch: z.boolean(),
  paid_connection_ids: z.array(Id),
  max_task_cost: Money.nullable(),
  max_session_cost: Money.nullable(),
  max_parallel_workers: z.number().int().min(1).max(8).default(2),
  per_connection_limit: z.number().int().min(1).default(1),
});
export type RoutingPolicy = z.infer<typeof RoutingPolicy>;
export const Rejection = z.enum([
  "disabled",
  "role_not_enabled",
  "role_not_eligible",
  "auth",
  "entitlement",
  "terms",
  "unavailable",
  "missing_capability",
  "capability_unknown",
  "context_too_small",
  "tier_too_low",
  "paid_not_allowed",
  "over_budget",
  "concurrency",
  "provider_switch_disabled",
]);
export type Rejection = z.infer<typeof Rejection>;
export const RoutingCandidate = z.strictObject({
  entry_id: Id,
  eligible: z.boolean(),
  rejections: z.array(Rejection),
});
export type RoutingCandidate = z.infer<typeof RoutingCandidate>;
export const RoutingOverride = z.strictObject({
  by: z.enum(["user", "lead"]),
  reason: z.string().min(1).max(TEXT_LIMITS.summary),
});
export type RoutingOverride = z.infer<typeof RoutingOverride>;
export const RoutingDecision = z
  .strictObject({
    id: Id,
    task_id: Id,
    dry_run: z.boolean(),
    selected_entry_id: Id.nullable(),
    candidates: z.array(RoutingCandidate),
    fallback_entry_ids: z.array(Id),
    reason: z.string().max(TEXT_LIMITS.summary),
    billing_source: BillingSource.nullable(),
    estimated_cost: Money.nullable(),
    override: RoutingOverride.nullable(),
    created_at: Timestamp,
  })
  .refine(
    (value) =>
      value.candidates.every((candidate) =>
        candidate.eligible
          ? candidate.rejections.length === 0
          : candidate.rejections.length > 0,
      ),
    {
      message: "Candidate eligibility must match its rejections",
      path: ["candidates"],
    },
  )
  .refine(
    (value) =>
      value.selected_entry_id === null ||
      value.candidates.some(
        (candidate) =>
          candidate.entry_id === value.selected_entry_id && candidate.eligible,
      ),
    { message: "Selected entry must be eligible", path: ["selected_entry_id"] },
  );
export type RoutingDecision = z.infer<typeof RoutingDecision>;
export const LeadConfig = z.strictObject({
  primary_entry_id: Id,
  backup_entry_ids: z.array(Id),
  automatic_failover: z.boolean(),
  delegable_task_types: z.array(TaskType),
  may_use_paid: z.boolean(),
  may_run_parallel: z.boolean(),
  max_task_cost: Money.nullable(),
  max_session_cost: Money.nullable(),
});
export type LeadConfig = z.infer<typeof LeadConfig>;
export const FallbackState = z.enum([
  "RUNNING",
  "RETRY_WAIT",
  "CHECKPOINTING",
  "REROUTING",
  "AWAITING_CONSENT",
  "HANDED_OFF",
  "STOPPED",
]);
export type FallbackState = z.infer<typeof FallbackState>;
export const FALLBACK_TRANSITIONS = {
  RUNNING: ["RETRY_WAIT", "CHECKPOINTING", "STOPPED"],
  RETRY_WAIT: ["RUNNING", "CHECKPOINTING", "STOPPED"],
  CHECKPOINTING: ["REROUTING", "STOPPED"],
  REROUTING: ["AWAITING_CONSENT", "HANDED_OFF", "STOPPED"],
  AWAITING_CONSENT: ["HANDED_OFF", "STOPPED"],
  HANDED_OFF: [],
  STOPPED: [],
} as const satisfies Record<FallbackState, readonly FallbackState[]>;
export function canTransitionFallback(
  from: FallbackState,
  to: FallbackState,
): boolean {
  return (FALLBACK_TRANSITIONS[from] as readonly FallbackState[]).includes(to);
}

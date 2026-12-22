import { z } from "zod";
import {
  Id,
  Slug,
  Timestamp,
  Money,
  TEXT_LIMITS,
  ModelIdentifier,
  Identifier,
} from "./common.ts";

export const ConnectionMethod = z.enum([
  "cli_login",
  "subscription_oauth",
  "coding_plan_key",
  "api_key",
  "cloud_project",
  "local_endpoint",
]);
export type ConnectionMethod = z.infer<typeof ConnectionMethod>;
export const RuntimeKind = z.enum([
  "first_party_cli",
  "third_party_agent",
  "direct_api",
  "local_model",
]);
export type RuntimeKind = z.infer<typeof RuntimeKind>;
export const ProviderMethodDefinition = z.strictObject({
  method: ConnectionMethod,
  billing_sources: z.array(
    z.enum([
      "subscription",
      "free_tier",
      "coding_plan",
      "api_usage",
      "cloud_project",
      "local",
      "unknown",
    ]),
  ),
  terms: z.strictObject({
    verdict: z.enum(["allowed", "conditional", "prohibited", "unclear"]),
    evidence_url: z.url().nullable(),
    verified_at: Timestamp.nullable(),
    acknowledged_at: Timestamp.nullable(),
  }),
  login_check: z.enum(["documented_command", "none"]),
  quota_readable: z.enum(["yes", "no", "unknown"]),
  platforms: z.array(z.enum(["macos", "windows"])),
});
export const ProviderDefinition = z
  .strictObject({
    id: Slug,
    display_name: z.string().min(1).max(200),
    runtime_kind: RuntimeKind,
    docs_url: z.url(),
    usage_url: z.url().nullable(),
    methods: z.array(ProviderMethodDefinition).min(1),
  })
  .refine(
    (v) => new Set(v.methods.map((m) => m.method)).size === v.methods.length,
    {
      message: "Provider methods must be unique",
      path: ["methods"],
    },
  );
export type ProviderDefinition = z.infer<typeof ProviderDefinition>;
export const BillingSource = z.enum([
  "subscription",
  "free_tier",
  "coding_plan",
  "api_usage",
  "cloud_project",
  "local",
  "unknown",
]);
export type BillingSource = z.infer<typeof BillingSource>;
export const AgentRole = z.enum(["lead", "worker", "reviewer", "fallback"]);
export type AgentRole = z.infer<typeof AgentRole>;
export const CapabilityName = z.enum([
  "coding",
  "tool_use",
  "reasoning",
  "vision",
  "structured_output",
  "mcp",
  "session_resume",
]);
export type CapabilityName = z.infer<typeof CapabilityName>;
export const TaskType = z.enum([
  "explanation",
  "documentation",
  "small_edit",
  "bug_fix",
  "test_writing",
  "refactor",
  "feature",
  "architecture",
  "security",
  "performance",
  "deployment",
  "other",
]);
export type TaskType = z.infer<typeof TaskType>;
export const ConnectionFacts = z.strictObject({
  auth_state: z.enum([
    "not_connected",
    "connected",
    "expired",
    "revoked",
    "disconnected",
    "unknown",
  ]),
  entitlement: z.enum(["verified", "unverified", "action_required"]),
  availability: z
    .strictObject({
      state: z.enum([
        "available",
        "rate_limited",
        "quota_exhausted",
        "provider_unavailable",
        "restricted",
      ]),
      until: Timestamp.optional(),
      until_source: z.enum(["provider", "user"]).optional(),
    })
    .refine(
      (value) =>
        (value.until === undefined) === (value.until_source === undefined),
      {
        message: "until and until_source must both be present or absent",
        path: ["until_source"],
      },
    ),
  usage_visibility: z.enum([
    "official_api",
    "official_cli",
    "user_entered",
    "unavailable",
  ]),
});
export type ConnectionFacts = z.infer<typeof ConnectionFacts>;
export function connectionDisplayState(
  c: ConnectionFacts & { billing: { source: BillingSource } },
) {
  if (c.auth_state === "not_connected") return "not_connected";
  if (c.auth_state === "disconnected") return "disconnected";
  if (c.auth_state === "expired" || c.auth_state === "revoked")
    return "auth_expired";
  if (c.availability.state === "restricted") return "restricted";
  if (c.entitlement === "action_required") return "action_required";
  if (c.availability.state === "provider_unavailable")
    return "provider_unavailable";
  if (c.availability.state === "quota_exhausted") return "quota_exhausted";
  if (c.availability.state === "rate_limited") return "rate_limited";
  if (c.entitlement === "unverified" || c.auth_state === "unknown")
    return "entitlement_unknown";
  if (
    c.usage_visibility === "official_api" ||
    c.usage_visibility === "official_cli"
  )
    return "usage_available";
  if (["subscription", "free_tier", "coding_plan"].includes(c.billing.source))
    return "connected_quota_not_exposed";
  return "connected";
}
export function isPaidPerUse(source: BillingSource): boolean {
  return (
    source === "api_usage" || source === "cloud_project" || source === "unknown"
  );
}
export const Terms = z.strictObject({
  verdict: z.enum(["allowed", "conditional", "prohibited", "unclear"]),
  evidence_url: z.url().nullable(),
  verified_at: Timestamp.nullable(),
  acknowledged_at: Timestamp.nullable(),
});
export type Terms = z.infer<typeof Terms>;
export function termsAllowAutomation(terms: Terms): boolean {
  return (
    terms.verdict === "allowed" ||
    ((terms.verdict === "conditional" || terms.verdict === "unclear") &&
      terms.acknowledged_at !== null)
  );
}
const Billing = z.strictObject({ source: BillingSource });
const Credential = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("provider_cli_session") }),
  z.strictObject({ kind: z.literal("os_keychain"), ref: z.string().min(1) }),
]);
export const Connection = z
  .strictObject({
    id: Id,
    provider_id: Slug,
    device_id: Id,
    account_label: Identifier,
    method: ConnectionMethod,
    runtime_kind: RuntimeKind,
    runtime_version: z.string().nullable(),
    enabled: z.boolean(),
    enabled_roles: z.array(AgentRole),
    billing: Billing,
    terms: Terms,
    credential: Credential,
    last_checked_at: Timestamp.nullable(),
  })
  .extend(ConnectionFacts.shape);
export type Connection = z.infer<typeof Connection>;
export const CloudConnection = Connection.omit({ credential: true });
export type CloudConnection = z.infer<typeof CloudConnection>;
export const ModelCapabilities = z.strictObject({
  coding: z.enum(["yes", "no", "unknown"]),
  tool_use: z.enum(["yes", "no", "unknown"]),
  reasoning: z.enum(["yes", "no", "unknown"]),
  vision: z.enum(["yes", "no", "unknown"]),
  structured_output: z.enum(["yes", "no", "unknown"]),
  mcp: z.enum(["yes", "no", "unknown"]),
  session_resume: z.enum(["yes", "no", "unknown"]),
  context_tokens: z.number().int().positive().nullable(),
});
export type ModelCapabilities = z.infer<typeof ModelCapabilities>;
export const ModelCatalogEntry = z.strictObject({
  id: Id,
  connection_id: Id,
  model_id: ModelIdentifier,
  display_name: Identifier,
  quality_tier: z.enum(["economy", "standard", "strong", "frontier"]),
  tier_source: z.enum(["hive_default", "user"]),
  eligible_roles: z.array(z.enum(["lead", "worker", "reviewer"])),
  capabilities: ModelCapabilities,
  estimated_price: z
    .strictObject({
      input_micros_per_million: z.number().int().nonnegative(),
      output_micros_per_million: z.number().int().nonnegative(),
      currency: z.string().regex(/^[A-Z]{3}$/),
    })
    .nullable(),
  verified_at: Timestamp,
  source_url: z.url().nullable(),
});
export type ModelCatalogEntry = z.infer<typeof ModelCatalogEntry>;
export const UsageSnapshot = z
  .strictObject({
    connection_id: Id,
    kind: z.enum([
      "subscription_quota",
      "api_billing",
      "rate_limit",
      "hive_observed",
    ]),
    source: z.enum([
      "provider_api",
      "provider_cli",
      "user_entered",
      "hive_observed",
      "unavailable",
    ]),
    confidence: z.enum(["verified", "reported", "estimated", "unavailable"]),
    used_percent: z.number().min(0).max(100).nullable(),
    resets_at: Timestamp.nullable(),
    amount: Money.nullable(),
    captured_at: Timestamp,
  })
  .refine(
    (value) =>
      value.source !== "unavailable" ||
      (value.used_percent === null &&
        value.resets_at === null &&
        value.amount === null),
    { message: "Unavailable usage cannot include numbers", path: ["amount"] },
  )
  .refine(
    (value) =>
      value.source !== "hive_observed" || value.confidence === "estimated",
    {
      message: "The Hive observed usage must be estimated",
      path: ["confidence"],
    },
  );
export type UsageSnapshot = z.infer<typeof UsageSnapshot>;

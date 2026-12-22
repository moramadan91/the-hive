import { z } from "zod";
import {
  Id,
  Slug,
  Timestamp,
  PROTOCOL_VERSION,
  TEXT_LIMITS,
  RelativePath,
  Base64Key32,
  Base64Signature64,
  Base64Mac32,
} from "./common.ts";
import { ApprovalDecision, ApprovalRequest } from "./policy.ts";
import { TaskStatus } from "./task.ts";
import { BillingSource } from "./connection.ts";
const RequestTask = z.strictObject({
  title: z.string().min(1).max(TEXT_LIMITS.title),
  description: z.string().max(TEXT_LIMITS.description),
  acceptance_criteria: z
    .array(z.string().min(1).max(TEXT_LIMITS.summary))
    .min(1)
    .max(50),
});
export type RequestTask = z.infer<typeof RequestTask>;
export const Command = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("agent_task_request"),
    project_id: Id,
    agent_id: Slug.nullable(),
    task: RequestTask,
    requested_policy: z.enum(["read_only", "standard", "elevated"]),
  }),
  z.strictObject({
    type: z.literal("task_message"),
    task_id: Id,
    text: z.string().min(1).max(TEXT_LIMITS.command),
  }),
  z.strictObject({
    type: z.literal("task_control"),
    task_id: Id,
    action: z.enum(["pause", "resume", "cancel", "retry"]),
  }),
  z.strictObject({
    type: z.literal("approval_decision"),
    decision: ApprovalDecision,
  }),
]);
export type Command = z.infer<typeof Command>;
export const CommandPayload = z
  .strictObject({
    protocol_version: z.literal(PROTOCOL_VERSION),
    request_id: Id,
    sender_device_id: Id,
    target_device_id: Id,
    issued_at: Timestamp,
    expires_at: Timestamp,
    command: Command,
  })
  .refine(
    (value) =>
      Date.parse(value.expires_at) > Date.parse(value.issued_at) &&
      Date.parse(value.expires_at) - Date.parse(value.issued_at) <= 86_400_000,
    {
      message: "Expiry must follow issue by at most 24 hours",
      path: ["expires_at"],
    },
  );
export type CommandPayload = z.infer<typeof CommandPayload>;
// Verify the signature over this exact string before calling this parser.
export function parseCommandPayload(payload: string): CommandPayload {
  assertPayloadSize(payload);
  return CommandPayload.parse(JSON.parse(payload));
}
function payloadWithinLimit(payload: string): boolean {
  return new TextEncoder().encode(payload).length <= 64 * 1024;
}
function assertPayloadSize(payload: string): void {
  if (!payloadWithinLimit(payload)) throw new Error("Payload exceeds 64 KB");
}
export const SignedCommand = z.strictObject({
  payload: z
    .string()
    .refine(payloadWithinLimit, { message: "Payload exceeds 64 KB" }),
  signature: Base64Signature64,
  key_id: Id,
});
export type SignedCommand = z.infer<typeof SignedCommand>;
export const CommandAck = z
  .strictObject({
    request_id: Id,
    status: z.enum(["accepted", "rejected", "duplicate", "expired"]),
    reason: z
      .enum([
        "bad_signature",
        "unknown_device",
        "revoked_device",
        "wrong_target",
        "unsupported_version",
        "invalid_payload",
        "project_not_allowed",
        "policy_denied",
        "stale",
      ])
      .nullable(),
    task_id: Id.nullable(),
    at: Timestamp,
  })
  .refine(
    (value) => (value.status === "rejected") === (value.reason !== null),
    {
      message: "Only rejected acknowledgements have a reason",
      path: ["reason"],
    },
  );
export type CommandAck = z.infer<typeof CommandAck>;
export const RemoteEventData = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("task_status"), status: TaskStatus }),
  z.strictObject({
    type: z.literal("progress"),
    summary: z.string().max(TEXT_LIMITS.summary),
  }),
  z.strictObject({
    type: z.literal("log_excerpt"),
    text: z.string().max(TEXT_LIMITS.logExcerpt),
  }),
  z.strictObject({
    type: z.literal("changes"),
    files_changed: z.array(RelativePath),
    insertions: z.number().int().nonnegative(),
    deletions: z.number().int().nonnegative(),
    summary: z.string().max(TEXT_LIMITS.summary),
  }),
  z.strictObject({
    type: z.literal("verification"),
    passed: z.boolean(),
    summary: z.string().max(TEXT_LIMITS.summary),
  }),
  z.strictObject({
    type: z.literal("approval_requested"),
    approval: ApprovalRequest,
  }),
  z.strictObject({
    type: z.literal("run_assigned"),
    provider_id: Slug,
    model_id: z.string().min(1).max(TEXT_LIMITS.modelId),
    billing_source: BillingSource,
    fallback_reason: z.string().max(TEXT_LIMITS.summary).nullable(),
  }),
]);
export type RemoteEventData = z.infer<typeof RemoteEventData>;
const Envelope = z.strictObject({
  event_id: Id,
  device_id: Id,
  project_id: Id,
  task_id: Id,
  seq: z.number().int().nonnegative(),
  at: Timestamp,
  protocol_version: z.number().int().positive(),
});
export const RemoteEvent = z.strictObject({
  ...Envelope.shape,
  event: RemoteEventData,
});
export type RemoteEvent = z.infer<typeof RemoteEvent>;
const UnknownEnvelope = z.strictObject({
  ...Envelope.shape,
  event: z
    .record(z.string(), z.unknown())
    .refine((value) => typeof value.type === "string", {
      message: "Event type must be a string",
      path: ["type"],
    }),
});
const knownRemoteEventTypes = new Set(
  RemoteEventData.options.map((schema) => schema.shape.type.value),
);
export function parseRemoteEvent(
  input: unknown,
):
  | { known: true; event: RemoteEvent }
  | { known: false; envelope: z.infer<typeof UnknownEnvelope> } {
  const envelope = UnknownEnvelope.parse(input);
  if (
    envelope.protocol_version < PROTOCOL_VERSION - 1 ||
    envelope.protocol_version > PROTOCOL_VERSION
  )
    return { known: false, envelope };
  if (!knownRemoteEventTypes.has(envelope.event.type as never))
    return { known: false, envelope };
  return { known: true, event: RemoteEvent.parse(input) };
}
export const PairingOffer = z.strictObject({
  version: z.literal(1),
  pairing_id: Id,
  secret: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  desktop_device_id: Id,
  desktop_public_key: Base64Key32,
  expires_at: Timestamp,
});
export type PairingOffer = z.infer<typeof PairingOffer>;
export const PairingClaim = z.strictObject({
  pairing_id: Id,
  mobile_device_id: Id,
  mobile_public_key: Base64Key32,
  device_name: z.string().min(1).max(200),
  platform: z.enum(["ios", "android"]),
  proof: Base64Mac32,
});
export type PairingClaim = z.infer<typeof PairingClaim>;
export const VersionHello = z
  .strictObject({
    surface: z.enum(["desktop", "mobile", "website"]),
    app_version: z.string(),
    min_protocol: z.number().int().positive(),
    max_protocol: z.number().int().positive(),
  })
  .refine((value) => value.min_protocol <= value.max_protocol, {
    message: "Minimum protocol cannot exceed maximum",
    path: ["min_protocol"],
  });
export type VersionHello = z.infer<typeof VersionHello>;
export function negotiateProtocol(
  a: VersionHello,
  b: VersionHello,
): number | null {
  const highest = Math.min(a.max_protocol, b.max_protocol);
  return highest >= Math.max(a.min_protocol, b.min_protocol) ? highest : null;
}

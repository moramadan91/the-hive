import { z } from "zod";
import { Timestamp, TEXT_LIMITS } from "./common.ts";
export const ErrorCategory = z.enum([
  "rate_limit",
  "service_overloaded",
  "network",
  "quota_window_exhausted",
  "quota_hard_exhausted",
  "invalid_model",
  "unsupported_capability",
  "auth_failed",
  "permission_denied",
  "billing_required",
  "runtime_failure",
  "code_failure",
  "provider_refusal",
  "cancelled",
  "unknown",
]);
export type ErrorCategory = z.infer<typeof ErrorCategory>;
export const ERROR_DISPOSITIONS = {
  rate_limit: "retry_same",
  service_overloaded: "retry_same",
  network: "retry_same",
  quota_window_exhausted: "fallback",
  quota_hard_exhausted: "fallback",
  invalid_model: "fallback",
  unsupported_capability: "fallback",
  auth_failed: "user_action",
  permission_denied: "user_action",
  billing_required: "user_action",
  runtime_failure: "return_to_lead",
  code_failure: "return_to_lead",
  provider_refusal: "return_to_lead",
  cancelled: "stop",
  unknown: "return_to_lead",
} as const satisfies Record<
  ErrorCategory,
  "retry_same" | "fallback" | "user_action" | "return_to_lead" | "stop"
>;
export function errorDisposition(
  category: ErrorCategory,
  attempt: number,
): (typeof ERROR_DISPOSITIONS)[ErrorCategory] {
  const result = ERROR_DISPOSITIONS[category];
  return result === "retry_same" && attempt >= 3 ? "fallback" : result;
}
export const ProviderError = z.strictObject({
  category: ErrorCategory,
  message: z.string().max(TEXT_LIMITS.providerError),
  retry_after_ms: z.number().int().nonnegative().nullable(),
  resets_at: Timestamp.nullable(),
  provider_code: z.string().nullable(),
  occurred_at: Timestamp,
});
export type ProviderError = z.infer<typeof ProviderError>;

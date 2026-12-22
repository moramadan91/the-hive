import { z } from "zod";
import {
  Id,
  Timestamp,
  RelativePath,
  Money,
  Sha256Hex,
  TEXT_LIMITS,
} from "./common.ts";
import { ProviderError } from "./errors.ts";
import { BillingSource } from "./connection.ts";
import type { AuthCheck } from "./adapters.ts";
import type { ModelCatalogEntry, UsageSnapshot } from "./connection.ts";
export const ImageModelCapabilities = z.strictObject({
  model_id: z.string(),
  text_to_image: z.boolean().nullable(),
  edit: z.boolean().nullable(),
  max_reference_images: z.number().int().nonnegative().nullable(),
  aspect_ratios: z.array(z.string()).nullable(),
  sizes: z.array(z.string()).nullable(),
  formats: z.array(z.string()).nullable(),
  transparency: z.boolean().nullable(),
  async_jobs: z.boolean().nullable(),
  verified_at: Timestamp,
  source_url: z.url().nullable(),
});
export type ImageModelCapabilities = z.infer<typeof ImageModelCapabilities>;
export const TransferConsent = z.strictObject({
  provider_id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  sends_prompt: z.literal(true),
  asset_ids: z.array(Id),
  billing_source: BillingSource,
  estimated_cost: Money.nullable(),
  confirmed_at: Timestamp,
});
export type TransferConsent = z.infer<typeof TransferConsent>;
export const ProviderOptions = z.discriminatedUnion("provider", [
  z.strictObject({
    provider: z.literal("openai"),
    options: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    provider: z.literal("google"),
    options: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    provider: z.literal("meta"),
    options: z.record(z.string(), z.unknown()),
  }),
]);
export type ProviderOptions = z.infer<typeof ProviderOptions>;
export const ImageRequest = z
  .strictObject({
    id: Id,
    connection_id: Id,
    model_id: z.string(),
    operation: z.enum(["generate", "edit"]),
    prompt: z.string().min(1).max(TEXT_LIMITS.description),
    reference_asset_ids: z.array(Id),
    output: z.strictObject({
      aspect_ratio: z.string(),
      size: z.string(),
      format: z.string(),
      count: z.number().int().min(1).max(10),
    }),
    project_id: Id.nullable(),
    consent: TransferConsent,
    provider_options: ProviderOptions,
  })
  .refine(
    (value) =>
      value.operation !== "edit" || value.reference_asset_ids.length > 0,
    {
      message: "Edit requires a reference asset",
      path: ["reference_asset_ids"],
    },
  )
  .refine(
    (value) => value.consent.provider_id === value.provider_options.provider,
    {
      message: "Consent provider must match provider options",
      path: ["consent", "provider_id"],
    },
  )
  .refine(
    (value) =>
      value.consent.asset_ids.length === value.reference_asset_ids.length &&
      value.consent.asset_ids.every(
        (id, index) => id === value.reference_asset_ids[index],
      ),
    {
      message: "Consent assets must match reference assets",
      path: ["consent", "asset_ids"],
    },
  );
export type ImageRequest = z.infer<typeof ImageRequest>;
export const MediaJob = z
  .strictObject({
    id: Id,
    request_id: Id,
    status: z.enum([
      "queued",
      "submitting",
      "running",
      "downloading",
      "succeeded",
      "failed",
      "cancelled",
    ]),
    progress_percent: z.number().min(0).max(100).nullable(),
    asset_ids: z.array(Id),
    error: ProviderError.nullable(),
    created_at: Timestamp,
    updated_at: Timestamp,
  })
  .refine(
    (value) => value.status !== "succeeded" || value.asset_ids.length > 0,
    { message: "Succeeded jobs need an asset", path: ["asset_ids"] },
  );
export type MediaJob = z.infer<typeof MediaJob>;
export const Asset = z.strictObject({
  id: Id,
  project_id: Id.nullable(),
  relative_path: RelativePath,
  mime_type: z.string(),
  bytes: z.number().int().nonnegative(),
  sha256: Sha256Hex,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  origin: z.enum(["generated", "imported"]),
  request_id: Id.nullable(),
  cloud_synced: z.boolean().default(false),
  created_at: Timestamp,
});
export type Asset = z.infer<typeof Asset>;
export interface ImageProviderAdapter {
  validateConnection(
    getSecret: () => Promise<string>,
  ): Promise<
    AuthCheck & { entitlement: "verified" | "unverified" | "action_required" }
  >;
  listModels(getSecret: () => Promise<string>): Promise<ModelCatalogEntry[]>;
  getCapabilities(
    modelId: string,
    getSecret: () => Promise<string>,
  ): Promise<ImageModelCapabilities>;
  generateImage(
    request: ImageRequest,
    getSecret: () => Promise<string>,
  ): Promise<MediaJob>;
  editImage(
    request: ImageRequest,
    getSecret: () => Promise<string>,
  ): Promise<MediaJob>;
  getJobStatus?(
    jobId: string,
    getSecret: () => Promise<string>,
  ): Promise<MediaJob>;
  getUsage?(getSecret: () => Promise<string>): Promise<UsageSnapshot | null>;
}

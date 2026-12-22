import { z } from "zod";

export const Id = z.uuid();
export type Id = z.infer<typeof Id>;
export const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
export type Slug = z.infer<typeof Slug>;
export const Timestamp = z.iso.datetime({ offset: false });
export type Timestamp = z.infer<typeof Timestamp>;
export const Money = z.strictObject({
  micros: z.number().int().nonnegative(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
export type Money = z.infer<typeof Money>;
export const RelativePath = z
  .string()
  .min(1)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !/^[A-Za-z]:/.test(value) &&
      !value.includes("\\") &&
      !value.includes("\0") &&
      value
        .split("/")
        .every((part) => part !== "" && part !== "." && part !== ".."),
    { message: "Expected a safe relative path", path: [] },
  );
export type RelativePath = z.infer<typeof RelativePath>;
export const Base64Key32 = z.string().regex(/^(?:[A-Za-z0-9+/]{43}=)$/);
export type Base64Key32 = z.infer<typeof Base64Key32>;
export const Base64Signature64 = z.string().regex(/^(?:[A-Za-z0-9+/]{86}==)$/);
export type Base64Signature64 = z.infer<typeof Base64Signature64>;
export const Base64Mac32 = z.string().regex(/^(?:[A-Za-z0-9+/]{43}=)$/);
export type Base64Mac32 = z.infer<typeof Base64Mac32>;
export const Sha256Hex = z.string().regex(/^[a-fA-F0-9]{64}$/);
export type Sha256Hex = z.infer<typeof Sha256Hex>;
export const PROTOCOL_VERSION = 1 as const;
export const TEXT_LIMITS = {
  identifier: 200,
  modelId: 200,
  commit: 200,
  branch: 200,
  version: 200,
  command: 2_000,
  providerCode: 200,
  title: 200,
  description: 20_000,
  summary: 4_000,
  logExcerpt: 8_000,
  providerError: 2_000,
} as const;
export const Identifier = z.string().min(1).max(TEXT_LIMITS.identifier);
export const ModelIdentifier = z.string().min(1).max(TEXT_LIMITS.modelId);
export const CommitIdentifier = z.string().min(1).max(TEXT_LIMITS.commit);
export const BranchIdentifier = z.string().min(1).max(TEXT_LIMITS.branch);
export const VersionIdentifier = z.string().min(1).max(TEXT_LIMITS.version);

import { z } from "zod";
import { VersionHello } from "@the-hive/api-contracts";

export const RequestSchema = z.discriminatedUnion("method", [
  z.strictObject({
    method: z.literal("hello"),
    id: z.string().min(1).max(200),
    token: z.string().regex(/^[a-f0-9]{64}$/),
    hello: VersionHello,
  }),
  z.strictObject({ method: z.literal("ping"), id: z.string().min(1).max(200) }),
  z.strictObject({
    method: z.literal("status"),
    id: z.string().min(1).max(200),
  }),
  z.strictObject({
    method: z.literal("projects.list"),
    id: z.string().min(1).max(200),
  }),
  z.strictObject({
    method: z.literal("projects.add"),
    id: z.string().min(1).max(200),
    path: z.string().min(1).max(4096),
  }),
  z.strictObject({
    method: z.literal("projects.remove"),
    id: z.string().min(1).max(200),
    projectId: z.string().uuid(),
  }),
  z.strictObject({
    method: z.literal("shutdown"),
    id: z.string().min(1).max(200),
  }),
]);
export type Request = z.infer<typeof RequestSchema>;

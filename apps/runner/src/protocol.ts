import { z } from "zod";
import { VersionHello } from "@the-hive/api-contracts";
const id = z.string().min(1).max(200);
const uuid = z.string().uuid();
const skill = z.string().regex(/^[a-z0-9-]{1,60}$/);
const size = z.number().int().min(1).max(500);
const projectTree = { projectId: uuid, worktreeId: uuid.nullable() };
/** What Antigravity's own picture tool takes at once. */
export const MAX_PICTURES = 3;
/** Only files that a player or a picture viewer opens. */
export const MEDIA = /\.(mp4|mov|webm|mkv|gif|png|jpe?g|webp|m4a|mp3|wav)$/i;
const noNull = (x: string) => !x.includes("\0");
const file = z.string().min(1).max(4096).refine(noNull);
export const RenderJob = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("remotion"),
    composition: z.string().regex(/^[A-Za-z0-9][\w-]{0,199}$/),
    format: z.enum(["mp4", "mov", "gif", "png"]),
  }),
  z.strictObject({
    kind: z.literal("blender"),
    file: file.regex(/\.blend$/i),
    /** null: the whole animation. */
    frame: z.number().int().min(0).max(1_048_574).nullable(),
  }),
  z.strictObject({
    kind: z.literal("convert"),
    file,
    to: z.enum(["share", "small", "gif", "sound"]),
  }),
  z.strictObject({
    kind: z.literal("command"),
    command: z.string().trim().min(1).max(8000).refine(noNull),
    /** Inside the project. */
    output: file.regex(MEDIA),
  }),
  z.strictObject({
    kind: z.literal("image"),
    prompt: z.string().trim().min(1).max(4000).refine(noNull),
    /** The Antigravity model that reads the words. Null: its smallest one. */
    model: z
      .string()
      .regex(/^\w[\w.-]{0,79}$/)
      .nullable()
      .default(null),
    pictures: z
      .array(file.regex(/\.(png|jpe?g|webp)$/i))
      .max(MAX_PICTURES)
      .default([]),
    /** An earlier result, which comes before the pictures. */
    of: uuid.nullable().default(null),
    /** Change the first picture and keep the rest of it the same. */
    change: z.boolean().default(false),
  }),
]);
export type RenderJob = z.infer<typeof RenderJob>;
/** Results of one Google Ads account, for this many days. */
const adsResults = {
  account: z.string().regex(/^\d{1,20}$/),
  days: z.union([z.literal(7), z.literal(28), z.literal(90)]),
};
/** Results of one site in Search Console, for this many days. */
const results = {
  site: z
    .string()
    .max(2000)
    .regex(/^(https?:\/\/|sc-domain:)/),
  days: z.union([z.literal(7), z.literal(28), z.literal(90)]),
};
const choice = {
  model: z.string().max(80).nullable().default(null),
  effort: z.string().max(20).nullable().default(null),
};
const methods = [
  z.strictObject({
    method: z.literal("hello"),
    id,
    token: z.string().regex(/^[a-f0-9]{64}$/),
    hello: VersionHello,
  }),
  z.strictObject({ method: z.literal("ping"), id }),
  z.strictObject({ method: z.literal("mcp.agents"), id }),
  z.strictObject({
    method: z.literal("mcp.delegate"),
    id,
    agent: z.string().min(1),
    task: z.string().min(1).max(20000),
    access: z.enum(["read", "edit"]),
  }),
  z.strictObject({
    method: z.literal("mcp.result"),
    id,
    task_id: uuid,
    wait_seconds: z.number().int().min(0).max(50),
  }),
  z.strictObject({ method: z.literal("status"), id }),
  z.strictObject({ method: z.literal("projects.list"), id }),
  z.strictObject({
    method: z.literal("projects.add"),
    id,
    path: z.string().min(1).max(4096),
  }),
  z.strictObject({ method: z.literal("projects.remove"), id, projectId: uuid }),
  z.strictObject({
    method: z.literal("terminal.open"),
    id,
    ...projectTree,
    cols: size,
    rows: size,
  }),
  z.strictObject({ method: z.literal("terminal.list"), id }),
  z.strictObject({
    method: z.literal("terminal.read"),
    id,
    terminalId: uuid,
    after: z.number().int().min(0),
    waitMs: z.number().int().min(0).max(2000),
  }),
  z.strictObject({
    method: z.literal("terminal.write"),
    id,
    terminalId: uuid,
    data: z
      .string()
      .max(65536)
      .refine((x) => !x.includes("\0")),
  }),
  z.strictObject({
    method: z.literal("terminal.resize"),
    id,
    terminalId: uuid,
    cols: size,
    rows: size,
  }),
  z.strictObject({ method: z.literal("terminal.close"), id, terminalId: uuid }),
  z.strictObject({
    method: z.literal("runs.start"),
    id,
    projectId: uuid,
    command: z
      .string()
      .min(1)
      .max(8000)
      .refine((x) => !x.includes("\0")),
    isolated: z.boolean(),
  }),
  z.strictObject({ method: z.literal("runs.list"), id }),
  z.strictObject({
    method: z.literal("runs.log"),
    id,
    runId: uuid,
    after: z.number().int().min(0),
  }),
  z.strictObject({ method: z.literal("runs.cancel"), id, runId: uuid }),
  z.strictObject({ method: z.literal("runs.remove"), id, runId: uuid }),
  z.strictObject({ method: z.literal("git.status"), id, ...projectTree }),
  z.strictObject({
    method: z.literal("git.diff"),
    id,
    ...projectTree,
    path: z.string().min(1).max(4096),
  }),
  z.strictObject({ method: z.literal("worktrees.list"), id }),
  z.strictObject({
    method: z.literal("worktrees.remove"),
    id,
    worktreeId: uuid,
    discard: z.boolean(),
  }),
  z.strictObject({ method: z.literal("agents.list"), id, rescan: z.boolean() }),
  z.strictObject({ method: z.literal("agents.check"), id, agentId: id }),
  z.strictObject({
    method: z.literal("agents.sign_in"),
    id,
    agentId: id,
    cols: size,
    rows: size,
  }),
  z.strictObject({ method: z.literal("agents.test"), id, agentId: id }),
  z.strictObject({ method: z.literal("agents.test_result"), id, testId: uuid }),
  z.strictObject({
    method: z.literal("agents.connect"),
    id,
    agentId: id,
    acknowledged: z.boolean(),
  }),
  z.strictObject({ method: z.literal("agents.disconnect"), id, agentId: id }),
  z.strictObject({
    method: z.literal("tasks.start"),
    id,
    projectId: uuid,
    agentId: id,
    prompt: z.string().min(1).max(20000),
    access: z.enum(["read", "edit"]),
    mayDelegate: z.boolean(),
    ...choice,
  }),
  z.strictObject({ method: z.literal("checks.list"), id }),
  z.strictObject({
    method: z.literal("checks.start"),
    id,
    url: z.string().trim().min(1).max(2000),
  }),
  z.strictObject({
    method: z.enum(["checks.get", "checks.cancel", "checks.remove"]),
    id,
    checkId: uuid,
  }),
  z.strictObject({
    method: z.enum([
      "search.status",
      "search.connect",
      "search.cancel",
      "search.disconnect",
      "search.sites",
    ]),
    id,
  }),
  z.strictObject({ method: z.literal("search.report"), id, ...results }),
  z.strictObject({
    method: z.enum([
      "ads.status",
      "ads.connect",
      "ads.cancel",
      "ads.disconnect",
      "ads.accounts",
    ]),
    id,
  }),
  z.strictObject({ method: z.literal("ads.report"), id, ...adsResults }),
  z.strictObject({ method: z.literal("skills.list"), id }),
  z.strictObject({ method: z.literal("skills.read"), id, skillId: skill }),
  z.strictObject({
    method: z.literal("skills.find"),
    id,
    link: z.string().trim().min(1).max(500),
  }),
  z.strictObject({
    method: z.literal("skills.preview"),
    id,
    repo: z.string().regex(/^[\w-]{1,39}\/[\w.-]{1,100}$/),
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    path: z
      .string()
      .max(500)
      .regex(/(^|\/)SKILL\.md$/)
      .refine((x) => !x.split("/").includes("..")),
    license: z.string().max(80).nullable(),
  }),
  z.strictObject({ method: z.literal("skills.add"), id, token: uuid }),
  z.strictObject({ method: z.literal("skills.remove"), id, skillId: uuid }),
  z.strictObject({
    method: z.literal("skills.start"),
    id,
    skillId: skill,
    /** Null: no project. Then no files are read or changed. */
    projectId: uuid.nullable(),
    agentId: id,
    request: z.string().trim().min(1).max(20000),
    url: z.string().trim().min(1).max(2000).nullable(),
    checkId: uuid.nullable(),
    /** Search Console results that go to the agent. */
    search: z.strictObject(results).nullable(),
    /** Google Ads results that go to the agent. */
    ads: z.strictObject(adsResults).nullable().default(null),
    access: z.enum(["read", "edit"]),
    ...choice,
  }),
  /** One run with its whole answer. */
  z.strictObject({ method: z.literal("skills.result"), id, runId: uuid }),
  z.strictObject({ method: z.literal("plans.list"), id }),
  z.strictObject({
    method: z.literal("plans.create"),
    id,
    projectId: uuid,
    goal: z.string().trim().min(1).max(10000),
    agentId: id,
    ...choice,
    review: z.boolean(),
    fallback: z.boolean(),
    checkCommand: z
      .string()
      .trim()
      .min(1)
      .max(8000)
      .refine((x) => !x.includes("\0"))
      .nullable(),
  }),
  z.strictObject({
    method: z.literal("plans.approve"),
    id,
    planId: uuid,
    tasks: z
      .array(z.strictObject({ key: id, agentId: id, ...choice }))
      .min(1)
      .max(50),
  }),
  z.strictObject({
    method: z.enum(["plans.retry", "plans.skip"]),
    id,
    planId: uuid,
    key: id,
  }),
  z.strictObject({
    method: z.enum([
      "plans.resume",
      "plans.cancel",
      "plans.review",
      "plans.remove",
    ]),
    id,
    planId: uuid,
  }),
  z.strictObject({
    method: z.literal("plans.apply"),
    id,
    planId: uuid,
    branch: z.string().min(1).max(500),
    commit: z.string().regex(/^[0-9a-f]{40,64}$/),
  }),
  z.strictObject({ method: z.literal("usage.list"), id, refresh: z.boolean() }),
  z.strictObject({
    method: z.literal("renders.list"),
    id,
    images: z.boolean().default(false),
  }),
  z.strictObject({ method: z.literal("renders.tools"), id, projectId: uuid }),
  z.strictObject({
    method: z.literal("renders.compositions"),
    id,
    projectId: uuid,
    refresh: z.boolean(),
  }),
  z.strictObject({
    method: z.literal("renders.start"),
    id,
    /** Pictures belong to no project. */
    projectId: uuid.nullable(),
    job: RenderJob,
  }),
  z.strictObject({
    method: z.enum([
      "renders.again",
      "renders.cancel",
      "renders.remove",
      "renders.picture",
      "renders.file",
    ]),
    id,
    renderId: uuid,
  }),
  z.strictObject({
    method: z.literal("renders.download"),
    id,
    renderId: uuid,
    folder: file,
  }),
  z.strictObject({ method: z.literal("settings.get"), id }),
  z.strictObject({ method: z.literal("remote.status"), id }),
  z.strictObject({ method: z.literal("remote.pair_start"), id }),
  z.strictObject({
    method: z.literal("remote.pair_answer"),
    id,
    accept: z.boolean(),
  }),
  z.strictObject({ method: z.literal("remote.pair_cancel"), id }),
  z.strictObject({
    method: z.literal("remote.remove_phone"),
    id,
    phoneId: uuid,
  }),
  z.strictObject({
    method: z.literal("remote.set_policy"),
    id,
    policy: z.enum(["read_only", "standard"]),
  }),
  z.strictObject({
    method: z.literal("remote.set_project"),
    id,
    projectId: uuid,
    enabled: z.boolean(),
  }),
  z.strictObject({
    method: z.literal("settings.set"),
    id,
    retention_days: z
      .union([z.literal(7), z.literal(30), z.literal(90), z.null()])
      .optional(),
    parallel_runs: z.number().int().min(1).max(8).optional(),
    time_limit_min: z.number().int().min(1).max(1440).optional(),
    silence_limit_min: z.number().int().min(1).max(1440).optional(),
  }),
  z.strictObject({ method: z.literal("account.status"), id }),
  z.strictObject({
    method: z.literal("account.sign_in"),
    id,
    email: z.string().min(3).max(320),
    password: z.string().min(1).max(1024),
  }),
  z.strictObject({ method: z.literal("account.google"), id }),
  z.strictObject({ method: z.literal("account.cancel"), id }),
  z.strictObject({ method: z.literal("account.sign_out"), id }),
  z.strictObject({ method: z.literal("shutdown"), id }),
] as const;
export const RequestSchema = z.discriminatedUnion("method", methods);
export type Request = z.infer<typeof RequestSchema>;

import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

type QueryResult<T> = { rows: T[]; affectedRows?: number };
type PGliteLike = {
  exec: (query: string) => Promise<unknown>;
  query: <T>(text: string, params?: unknown[]) => Promise<QueryResult<T>>;
  close: () => Promise<void>;
};
// Loaded via createRequire so tsc does not pull in PGlite's Emscripten lib types.
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite") as {
  PGlite: new () => PGliteLike;
};

const marker = "\n-- SUPABASE ONLY";
const migrationsDir = fileURLToPath(
  new URL("../../supabase/migrations/", import.meta.url),
);
const migrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const migrationSql = migrations.map((name) => {
  const contents = readFileSync(
    new URL(`../../supabase/migrations/${name}`, import.meta.url),
    "utf8",
  );
  const markerAt = contents.indexOf(marker);
  return markerAt >= 0 ? contents.slice(0, markerAt) : contents;
});
const fullSql = migrationSql.join("\n");

const KEY = "A".repeat(43) + "=";
const SIG = "A".repeat(86) + "==";
const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const HASH_C = "c".repeat(64);
const HASH_D = "d".repeat(64);
const HASH_E = "e".repeat(64);
const HASH_F = "f".repeat(64);
const HASH_0 = "0".repeat(64);
const HASH_1 = "1".repeat(64);

let db: PGliteLike;
const seenSessions = new Set<string>();

const userA = randomUUID();
const userB = randomUUID();
const sessDeskA = randomUUID();
const sessPhoneA = randomUUID();
const sessDeskA2 = randomUUID();
const sessPhoneA2 = randomUUID();
const sessDeskB = randomUUID();
const sessPhoneB = randomUUID();
const sessWebA = randomUUID();
const sessWebB = randomUUID();

let deskA = "";
let phoneA = "";
let deskA2 = "";
let phoneA2 = "";
let deskB = "";
let phoneB = "";
let projA = "";
let projB = "";
let taskA = "";

type Row = Record<string, unknown>;

async function admin<T extends Row>(
  text: string,
  params?: unknown[],
): Promise<T[]> {
  await db.exec("RESET ROLE;");
  await db.query("select set_config('request.jwt.claims', '', false)");
  const res = await db.query<T>(text, params);
  return res.rows;
}

async function asUser<T extends Row>(
  userId: string,
  sessionId: string,
  text: string,
  params?: unknown[],
): Promise<T[]> {
  await ensureSession(userId, sessionId);
  await db.exec("RESET ROLE; SET ROLE authenticated;");
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: userId, session_id: sessionId }),
  ]);
  const res = await db.query<T>(text, params);
  return res.rows;
}

async function asUserQuery(
  userId: string,
  sessionId: string,
  text: string,
  params?: unknown[],
): Promise<QueryResult<Row>> {
  await ensureSession(userId, sessionId);
  await db.exec("RESET ROLE; SET ROLE authenticated;");
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: userId, session_id: sessionId }),
  ]);
  return db.query<Row>(text, params);
}

async function ensureSession(userId: string, sessionId: string): Promise<void> {
  if (seenSessions.has(sessionId)) return;
  seenSessions.add(sessionId);
  await admin("insert into auth.sessions (id, user_id) values ($1, $2)", [
    sessionId,
    userId,
  ]);
}

async function asAnon<T extends Row>(
  text: string,
  params?: unknown[],
): Promise<T[]> {
  await db.exec("RESET ROLE; SET ROLE anon;");
  await db.query("select set_config('request.jwt.claims', '', false)");
  const res = await db.query<T>(text, params);
  return res.rows;
}

async function scalar(
  userId: string,
  sessionId: string,
  text: string,
  params?: unknown[],
): Promise<unknown> {
  const rows = await asUser<Row>(userId, sessionId, text, params);
  const first = rows[0];
  assert.ok(first);
  return Object.values(first)[0];
}

async function adminScalar(text: string, params?: unknown[]): Promise<unknown> {
  const rows = await admin<Row>(text, params);
  const first = rows[0];
  assert.ok(first);
  return Object.values(first)[0];
}

function payload(
  requestId: string,
  sender: string,
  target: string,
  issued: Date,
  expires: Date,
): string {
  return JSON.stringify({
    protocol_version: 1,
    request_id: requestId,
    sender_device_id: sender,
    target_device_id: target,
    issued_at: issued.toISOString(),
    expires_at: expires.toISOString(),
    command: {
      type: "task_message",
      task_id: taskA || randomUUID(),
      text: "hello",
    },
  });
}

function validPayload(sender: string, target: string): string {
  const now = new Date();
  return payload(
    randomUUID(),
    sender,
    target,
    now,
    new Date(now.getTime() + 3_600_000),
  );
}

async function linkPhone(
  userId: string,
  sessDesk: string,
  sessPhone: string,
  hash: string,
): Promise<string> {
  const rows = await asUser<Row>(
    userId,
    sessDesk,
    "select public.create_pairing($1) as id",
    [hash],
  );
  const pairingId = String(Object.values(rows[0]!)[0]);
  const claimed = await scalar(
    userId,
    sessPhone,
    "select public.claim_pairing($1, $2, $3) as s",
    [pairingId, hash, KEY],
  );
  assert.equal(claimed, "claimed");
  const confirmed = await scalar(
    userId,
    sessDesk,
    "select public.confirm_pairing($1, true) as s",
    [pairingId],
  );
  assert.equal(confirmed, "confirmed");
  return pairingId;
}

before(async () => {
  assert.ok(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261222000000_init.sql",
        import.meta.url,
      ),
      "utf8",
    ).includes(marker),
    "base schema must contain the SUPABASE ONLY marker",
  );
  db = new PGlite();
  await db.exec(`
    do $$ begin
      if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
    end $$;
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key);
    create table if not exists auth.sessions (
      id uuid primary key, user_id uuid not null references auth.users (id) on delete cascade,
      created_at timestamptz not null default now(), updated_at timestamptz,
      refreshed_at timestamp, user_agent text, ip inet, not_after timestamptz
    );
    create or replace function auth.jwt() returns jsonb language sql stable as
      $fn$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $fn$;
    create or replace function auth.uid() returns uuid language plpgsql stable as
      $fn$ begin return (select auth.jwt() ->> 'sub')::uuid; exception when others then return null; end $fn$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.jwt() to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  for (const sql of migrationSql) await db.exec(sql);

  await admin("insert into auth.users (id) values ($1), ($2)", [userA, userB]);

  deskA = String(
    await scalar(
      userA,
      sessDeskA,
      "select public.register_device('Desk A', 'macos', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  phoneA = String(
    await scalar(
      userA,
      sessPhoneA,
      "select public.register_device('Phone A', 'ios', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  deskA2 = String(
    await scalar(
      userA,
      sessDeskA2,
      "select public.register_device('Desk A2', 'windows', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  phoneA2 = String(
    await scalar(
      userA,
      sessPhoneA2,
      "select public.register_device('Phone A2', 'android', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  deskB = String(
    await scalar(
      userB,
      sessDeskB,
      "select public.register_device('Desk B', 'macos', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  phoneB = String(
    await scalar(
      userB,
      sessPhoneB,
      "select public.register_device('Phone B', 'ios', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );

  // profiles and user_preferences are created by the auth.users trigger.
  await asUser(
    userA,
    sessWebA,
    "insert into public.notification_preferences (user_id, preferences) values ($1, '{}'::jsonb)",
    [userA],
  );
  await asUser(
    userB,
    sessWebB,
    "insert into public.notification_preferences (user_id, preferences) values ($1, '{}'::jsonb)",
    [userB],
  );

  projA = String(
    Object.values(
      (
        await asUser<Row>(
          userA,
          sessDeskA,
          "insert into public.projects (user_id, display_name) values ($1, 'Project A') returning id",
          [userA],
        )
      )[0]!,
    )[0],
  );
  await asUser(
    userA,
    sessDeskA,
    "insert into public.project_devices (project_id, device_id, user_id) values ($1, $2, $3)",
    [projA, deskA, userA],
  );
  projB = String(
    Object.values(
      (
        await asUser<Row>(
          userB,
          sessDeskB,
          "insert into public.projects (user_id, display_name) values ($1, 'Project B') returning id",
          [userB],
        )
      )[0]!,
    )[0],
  );
  await asUser(
    userB,
    sessDeskB,
    "insert into public.project_devices (project_id, device_id, user_id) values ($1, $2, $3)",
    [projB, deskB, userB],
  );

  const connA = String(
    Object.values(
      (
        await asUser<Row>(
          userA,
          sessDeskA,
          "insert into public.provider_connections (user_id, device_id, provider_id, account_label, method, runtime_kind) values ($1, $2, 'claude-code', 'Main', 'cli_login', 'first_party_cli') returning id",
          [userA, deskA],
        )
      )[0]!,
    )[0],
  );
  await asUser(
    userA,
    sessDeskA,
    "insert into public.provider_usage_snapshots (user_id, device_id, connection_id, kind, source, confidence) values ($1, $2, $3, 'hive_observed', 'hive_observed', 'estimated')",
    [userA, deskA, connA],
  );

  taskA = String(
    Object.values(
      (
        await asUser<Row>(
          userA,
          sessDeskA,
          "insert into public.tasks (user_id, project_id, title, description, acceptance_criteria, created_by_device_id) values ($1, $2, 'Task A', 'desc', '[\"ok\"]'::jsonb, $3) returning id",
          [userA, projA, deskA],
        )
      )[0]!,
    )[0],
  );
  const runA = String(
    Object.values(
      (
        await asUser<Row>(
          userA,
          sessDeskA,
          "insert into public.task_runs (user_id, task_id, attempt, role) values ($1, $2, 1, 'lead') returning id",
          [userA, taskA],
        )
      )[0]!,
    )[0],
  );
  await asUser(
    userA,
    sessDeskA,
    "insert into public.task_events (user_id, project_id, task_id, device_id, seq, event_type, summary) values ($1, $2, $3, $4, 0, 'progress', 'started')",
    [userA, projA, taskA, deskA],
  );
  await asUser(
    userA,
    sessDeskA,
    "insert into public.task_artifacts (user_id, project_id, task_id, device_id, name) values ($1, $2, $3, $4, 'out.txt')",
    [userA, projA, taskA, deskA],
  );
  await asUser(
    userA,
    sessDeskA,
    "insert into public.task_approvals (user_id, project_id, task_id, device_id, run_id, action, level, summary, action_digest, expires_at) values ($1, $2, $3, $4, $5, 'run_agent', 'standard', 'Run it', $6, now() + interval '1 hour')",
    [userA, projA, taskA, deskA, runA, "a".repeat(64)],
  );

  await asUser(
    userA,
    sessPhoneA,
    "insert into public.push_tokens (user_id, device_id, token, platform) values ($1, $2, 'push-token-a', 'ios')",
    [userA, phoneA],
  );
  await linkPhone(userA, sessDeskA, sessPhoneA, HASH_A);
  await asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
    deskA,
    validPayload(phoneA, deskA),
    SIG,
  ]);

  await admin(
    "insert into public.notifications (user_id, kind, title) values ($1, 'info', 'Hello A')",
    [userA],
  );
  await admin(
    "insert into public.audit_events (user_id, event_type, summary) values ($1, 'seed', 'seed A')",
    [userA],
  );
});

after(async () => {
  await db.close();
});

const TABLES = [
  "profiles",
  "user_preferences",
  "devices",
  "device_sessions",
  "device_pairings",
  "device_links",
  "projects",
  "project_devices",
  "provider_connections",
  "provider_usage_snapshots",
  "tasks",
  "task_runs",
  "task_events",
  "task_artifacts",
  "task_approvals",
  "remote_commands",
  "notifications",
  "notification_preferences",
  "push_tokens",
  "audit_events",
];

test("every public table has RLS enabled and forced, exactly the cloud tables", async () => {
  const rows = await admin<Row>(
    "select c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as forced from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1",
  );
  assert.deepEqual(
    rows.map((r) => String(r["name"])),
    [...TABLES].sort(),
  );
  for (const r of rows) {
    assert.equal(r["rls"], true, String(r["name"]));
    assert.equal(r["forced"], true, String(r["name"]));
  }
});

test("anon has no table privileges and cannot execute protected functions", async () => {
  assert.equal(
    await adminScalar(
      "select count(*)::int as c from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'",
    ),
    0,
  );
  const fns = [
    "public.register_device(text,text,text,jsonb)",
    "public.create_pairing(text)",
    "public.claim_pairing(uuid,text,text)",
    "public.confirm_pairing(uuid,boolean)",
    "public.revoke_device(uuid)",
    "public.submit_command(uuid,text,text)",
    "public.ack_command(uuid,text,text,uuid)",
    "public.record_heartbeat()",
    "public.list_sessions()",
    "public.revoke_session(uuid)",
    "public.revoke_other_sessions()",
  ];
  for (const fn of fns) {
    assert.equal(
      await adminScalar(
        `select has_function_privilege('anon', '${fn}', 'execute') as ok`,
      ),
      false,
      fn,
    );
    assert.equal(
      await adminScalar(
        `select has_function_privilege('authenticated', '${fn}', 'execute') as ok`,
      ),
      true,
      fn,
    );
  }
  await assert.rejects(asAnon("select * from public.projects"));
});

test("no column name looks like a credential", async () => {
  const rows = await admin<Row>(
    "select column_name as c from information_schema.columns where table_schema = 'public' and column_name ~* '(credential|password|passwd|private_key|api_key|client_secret|access_token|refresh_token)'",
  );
  assert.deepEqual(rows, []);
});

test("clients cannot read the pairing secret hash", async () => {
  await assert.rejects(
    asUser(userA, sessDeskA, "select secret_hash from public.device_pairings"),
  );
  const rows = await asUser<Row>(
    userA,
    sessDeskA,
    "select id, status from public.device_pairings limit 1",
  );
  assert.equal(rows.length, 1);
});

const HARMLESS: Record<string, string> = {
  profiles: "display_name = 'LEAKED'",
  user_preferences: "preferences = '{\"leaked\":true}'::jsonb",
  devices: "name = 'LEAKED'",
  device_sessions: "ended_at = '2000-01-01T00:00:00Z'::timestamptz",
  device_pairings: "status = 'closed'",
  device_links: "revoked_at = '2000-01-01T00:00:00Z'::timestamptz",
  projects: "display_name = 'LEAKED'",
  project_devices: "created_at = '2000-01-01T00:00:00Z'::timestamptz",
  provider_connections: "account_label = 'LEAKED'",
  provider_usage_snapshots: "captured_at = '2000-01-01T00:00:00Z'::timestamptz",
  tasks: "title = 'LEAKED'",
  task_runs: "started_at = '2000-01-01T00:00:00Z'::timestamptz",
  task_events: "summary = 'LEAKED'",
  task_artifacts: "name = 'LEAKED'",
  task_approvals: "summary = 'LEAKED'",
  remote_commands: "payload = 'LEAKED'",
  notifications: "title = 'LEAKED'",
  notification_preferences: "preferences = '{\"leaked\":true}'::jsonb",
  push_tokens: "token = 'LEAKED'",
  audit_events: "summary = 'LEAKED'",
};

async function snapshotA(t: string): Promise<string> {
  const rows = await admin<Row>(
    `select * from public.${t} where user_id = $1`,
    [userA],
  );
  return JSON.stringify(rows.map((r) => JSON.stringify(r)).sort());
}

// Every write goes through `authenticated` as user B (desktop + website).
// Returns true when any attempt affected or altered user A's rows.
async function crossUserLeak(t: string): Promise<boolean> {
  const before = await snapshotA(t);
  let leaked = false;
  for (const sess of [sessDeskB, sessWebB]) {
    for (const sql of [
      `update public.${t} set ${HARMLESS[t]} where user_id = $1`,
      `delete from public.${t} where user_id = $1`,
    ]) {
      try {
        const res = await asUserQuery(userB, sess, sql, [userA]);
        if ((res.affectedRows ?? 0) > 0) leaked = true;
      } catch {
        // Grant/RLS denial is a blocked write, not a leak.
      }
      await db.exec("RESET ROLE;");
    }
  }
  if ((await snapshotA(t)) !== before) leaked = true;
  return leaked;
}

test("a desktop reads the proof of its own pairing only", async () => {
  const proof = (user: string, session: string) =>
    asUser(
      user,
      session,
      "select proof from public.device_pairings where desktop_device_id = $1",
      [deskA],
    );
  const own = await proof(userA, sessDeskA);
  assert.ok(own.length > 0);
  assert.ok(own.every((row) => row.proof === KEY));
  assert.deepEqual(await proof(userB, sessDeskB), []);
});

test("cross-user reads and writes return nothing or fail on every table", async () => {
  for (const t of TABLES) {
    for (const sess of [sessDeskB, sessWebB]) {
      const seen = await asUser<Row>(
        userB,
        sess,
        `select count(*)::int as c from public.${t} where user_id = $1`,
        [userA],
      );
      assert.equal(seen[0]!["c"], 0, `${t} read`);
    }
    assert.equal(await crossUserLeak(t), false, `${t} write leak`);
    const still = await admin<Row>(
      `select count(*)::int as c from public.${t} where user_id = $1`,
      [userA],
    );
    assert.ok(Number(still[0]!["c"]) >= 1, `${t} still has user A rows`);
    await db.exec("RESET ROLE;");
  }
});

test("cross-user helper has teeth: disabling RLS in a rolled-back txn leaks", async () => {
  await db.exec("RESET ROLE; BEGIN;");
  try {
    await db.query("alter table public.projects disable row level security");
    assert.equal(
      await crossUserLeak("projects"),
      true,
      "helper must detect leak",
    );
  } finally {
    await db.exec("ROLLBACK; RESET ROLE;");
  }
  // Rollback restored both RLS and user A's row.
  assert.equal(await crossUserLeak("projects"), false);
  const rows = await asUser<Row>(
    userA,
    sessDeskA,
    "select display_name from public.projects where id = $1",
    [projA],
  );
  assert.equal(rows[0]!["display_name"], "Project A");
});

test("website session reads only profile, preferences, devices and audit", async () => {
  const allowed = [
    "profiles",
    "user_preferences",
    "notification_preferences",
    "devices",
    "audit_events",
  ];
  for (const t of allowed) {
    const rows = await asUser<Row>(
      userA,
      sessWebA,
      `select count(*)::int as c from public.${t} where user_id = $1`,
      [userA],
    );
    assert.ok(Number(rows[0]!["c"]) >= 1, `${t} website read`);
  }
  const blocked = [
    "projects",
    "project_devices",
    "tasks",
    "task_runs",
    "task_events",
    "task_artifacts",
    "task_approvals",
    "provider_connections",
    "provider_usage_snapshots",
    "notifications",
    "push_tokens",
    "device_sessions",
  ];
  for (const t of blocked) {
    const rows = await asUser<Row>(
      userA,
      sessWebA,
      `select count(*)::int as c from public.${t} where user_id = $1`,
      [userA],
    );
    assert.equal(rows[0]!["c"], 0, `${t} website must read nothing`);
    // Same rows are visible from a live device, proving they exist.
    const live = await asUser<Row>(
      userA,
      sessDeskA,
      `select count(*)::int as c from public.${t} where user_id = $1`,
      [userA],
    );
    assert.ok(Number(live[0]!["c"]) >= 1, `${t} live-device read`);
  }
});

test("device_sessions has no expires_at column", async () => {
  assert.equal(
    await adminScalar(
      "select count(*)::int as c from information_schema.columns where table_schema='public' and table_name='device_sessions' and column_name='expires_at'",
    ),
    0,
  );
});

test("task_events are insert-only for clients", async () => {
  assert.equal(
    await adminScalar(
      "select has_table_privilege('authenticated', 'public.task_events', 'UPDATE') as ok",
    ),
    false,
  );
  assert.equal(
    await adminScalar(
      "select has_table_privilege('authenticated', 'public.task_events', 'DELETE') as ok",
    ),
    false,
  );
  assert.equal(
    await adminScalar(
      "select has_table_privilege('authenticated', 'public.task_events', 'INSERT') as ok",
    ),
    true,
  );
  await assert.rejects(
    asUser(
      userA,
      sessDeskA,
      "update public.task_events set summary='x' where user_id=$1",
      [userA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessDeskA,
      "delete from public.task_events where user_id=$1",
      [userA],
    ),
  );
  const policies = await admin<Row>(
    "select policyname as n from pg_policies where schemaname='public' and tablename='task_events' order by 1",
  );
  assert.deepEqual(
    policies.map((r) => String(r["n"])),
    ["task_events_insert", "task_events_select"],
  );
});

test("secret_hash, public keys and signature formats are enforced", async () => {
  // Table checks via admin inserts.
  await assert.rejects(
    admin(
      "insert into public.devices (user_id, name, platform, public_key) values ($1,'X','macos',$2)",
      [userA, "A".repeat(44)],
    ),
  );
  await assert.rejects(
    admin(
      "insert into public.devices (user_id, name, platform, public_key) values ($1,'X','macos',$2)",
      [userA, "not-base64!"],
    ),
  );
  await assert.rejects(
    admin(
      "insert into public.device_pairings (user_id, desktop_device_id, secret_hash, expires_at) values ($1,$2,$3, now()+interval '5 minutes')",
      [userA, deskA, "ABC".padEnd(64, "0")],
    ),
  );
  await assert.rejects(
    admin(
      "insert into public.device_pairings (user_id, desktop_device_id, secret_hash, mobile_public_key, expires_at) values ($1,$2,$3,$4, now()+interval '5 minutes')",
      [userA, deskA, HASH_A, "bad"],
    ),
  );
  await assert.rejects(
    admin(
      "insert into public.remote_commands (user_id, request_id, sender_device_id, target_device_id, payload, signature, expires_at) values ($1,$2,$3,$4,'{}',$5, now()+interval '1 hour')",
      [userA, randomUUID(), phoneA, deskA, "short"],
    ),
  );
  // Function checks.
  await assert.rejects(
    asUser(
      userA,
      randomUUID(),
      "select public.register_device('X','macos',$1,'{}'::jsonb)",
      ["A".repeat(44)],
    ),
  );
  await assert.rejects(
    asUser(userA, sessDeskA, "select public.create_pairing($1)", ["not-hex"]),
  );
  await assert.rejects(
    asUser(userA, sessDeskA, "select public.create_pairing($1)", [
      "A".repeat(64),
    ]),
  );
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.claim_pairing($1,$2,$3)", [
      randomUUID(),
      "not-hex",
      KEY,
    ]),
  );
  const p = validPayload(phoneA, deskA);
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1,$2,$3)", [
      deskA,
      p,
      "short",
    ]),
  );
});

test("submit_command rejects issued_at more than 2 minutes in the future", async () => {
  const now = new Date();
  const issued = new Date(now.getTime() + 3 * 60_000);
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA,
      payload(
        randomUUID(),
        phoneA,
        deskA,
        issued,
        new Date(issued.getTime() + 3_600_000),
      ),
      SIG,
    ]),
  );
});

test("submit_command and revoke_device lock devices (id order) then link", async () => {
  const submit = fullSql.slice(
    fullSql.indexOf("create or replace function public.submit_command"),
    fullSql.indexOf("create or replace function public.ack_command"),
  );
  const revoke = fullSql.slice(
    fullSql.indexOf("create or replace function public.revoke_device"),
    fullSql.indexOf("create or replace function public.submit_command"),
  );
  for (const [name, body] of [
    ["submit", submit],
    ["revoke", revoke],
  ] as const) {
    assert.ok(
      /from public\.devices[\s\S]*order by[^;]*\bid\b[\s\S]*for update/.test(
        body,
      ),
      `${name} locks devices ordered by id`,
    );
    const devLock = body.search(/from public\.devices[\s\S]*?for update/);
    const linkLock = body.search(/from public\.device_links[\s\S]*?for update/);
    assert.ok(
      devLock >= 0 && linkLock > devLock,
      `${name} locks link after devices`,
    );
  }
  // In submit, both locks precede the target/link existence checks.
  const linkLockAt = submit.search(
    /from public\.device_links[\s\S]*?for update/,
  );
  assert.ok(linkLockAt < submit.indexOf("no live link to target"));
  assert.ok(linkLockAt < submit.indexOf("unknown or revoked target"));
});

test("composite foreign key blocks pointing at another user's project", async () => {
  await assert.rejects(
    admin(
      "insert into public.tasks (user_id, project_id, title, acceptance_criteria, created_by_device_id) values ($1, $2, 'X', '[\"ok\"]'::jsonb, $3)",
      [userA, projB, deskA],
    ),
  );
});

test("phone cannot write a task, unlinked desktop cannot, bootstrap works", async () => {
  await assert.rejects(
    asUser(
      userA,
      sessPhoneA,
      "insert into public.tasks (user_id, project_id, title, acceptance_criteria, created_by_device_id) values ($1, $2, 'Phone task', '[\"ok\"]'::jsonb, $3)",
      [userA, projA, phoneA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessDeskA2,
      "insert into public.tasks (user_id, project_id, title, acceptance_criteria, created_by_device_id) values ($1, $2, 'Unlinked', '[\"ok\"]'::jsonb, $3)",
      [userA, projA, deskA2],
    ),
  );
  const rows = await asUser<Row>(
    userA,
    sessDeskA2,
    "insert into public.projects (user_id, display_name) values ($1, 'Bootstrap') returning id",
    [userA],
  );
  const newProj = String(Object.values(rows[0]!)[0]);
  await asUser(
    userA,
    sessDeskA2,
    "insert into public.project_devices (project_id, device_id, user_id) values ($1, $2, $3)",
    [newProj, deskA2, userA],
  );
  const t = await asUser<Row>(
    userA,
    sessDeskA2,
    "insert into public.tasks (user_id, project_id, title, acceptance_criteria, created_by_device_id) values ($1, $2, 'Boot task', '[\"ok\"]'::jsonb, $3) returning id",
    [userA, newProj, deskA2],
  );
  assert.equal(t.length, 1);
});

test("clients cannot write directly to functions-only tables", async () => {
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "insert into public.devices (user_id, name, platform, public_key) values ($1, 'X', 'macos', $2)",
      [userA, KEY],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "insert into public.remote_commands (user_id, request_id, sender_device_id, target_device_id, payload, signature, expires_at) values ($1, $2, $3, $4, '{}', 's', now())",
      [userA, randomUUID(), phoneA, deskA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "insert into public.notifications (user_id, kind, title) values ($1, 'x', 'x')",
      [userA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "insert into public.audit_events (user_id, event_type) values ($1, 'x')",
      [userA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "insert into public.device_links (user_id, mobile_device_id, desktop_device_id) values ($1, $2, $3)",
      [userA, phoneA, deskA],
    ),
  );
});

test("auth.users trigger creates profile and preferences; clients cannot insert or call it", async () => {
  const userE = randomUUID();
  await admin("insert into auth.users (id) values ($1)", [userE]);
  assert.equal(
    await adminScalar(
      "select count(*)::int as c from public.profiles where user_id = $1",
      [userE],
    ),
    1,
  );
  assert.equal(
    await adminScalar(
      "select count(*)::int as c from public.user_preferences where user_id = $1",
      [userE],
    ),
    1,
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "insert into public.profiles (user_id, display_name) values ($1, 'X')",
      [userA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "insert into public.user_preferences (user_id, preferences) values ($1, '{}'::jsonb)",
      [userA],
    ),
  );
  assert.equal(
    await adminScalar(
      "select has_function_privilege('authenticated', 'public.handle_new_user()', 'execute') as ok",
    ),
    false,
  );
  assert.equal(
    await adminScalar(
      "select has_function_privilege('anon', 'public.handle_new_user()', 'execute') as ok",
    ),
    false,
  );
  await assert.rejects(
    asUser(userA, sessWebA, "select public.handle_new_user()"),
  );
});

test("platforms are only macos, windows, ios, android", async () => {
  for (const bad of ["linux", "desktop", "mobile"]) {
    await assert.rejects(
      asUser(
        userA,
        randomUUID(),
        "select public.register_device('Bad', $1, $2, '{}'::jsonb)",
        [bad, KEY],
      ),
      bad,
    );
    await assert.rejects(
      admin(
        "insert into public.devices (user_id, name, platform, public_key) values ($1, 'Bad', $2, $3)",
        [userA, bad, KEY],
      ),
      bad,
    );
  }
});

test("submit_command rejects expires_at more than 24 hours from now", async () => {
  const now = new Date();
  const issued = new Date(now.getTime() + 12 * 3_600_000);
  const expires = new Date(now.getTime() + 25 * 3_600_000);
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA,
      payload(randomUUID(), phoneA, deskA, issued, expires),
      SIG,
    ]),
  );
});

test("functions-only tables stay unwritable by clients", async () => {
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "update public.notifications set title = 'x' where user_id = $1",
      [userA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "update public.audit_events set summary = 'x' where user_id = $1",
      [userA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "delete from public.notifications where user_id = $1",
      [userA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "delete from public.audit_events where user_id = $1",
      [userA],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessWebA,
      "insert into public.device_sessions (user_id, device_id, session_id) values ($1, $2, $3)",
      [userA, deskA, randomUUID()],
    ),
  );
});

test("realtime and locking rules in the SUPABASE ONLY block", async () => {
  const baseSql = readFileSync(
    new URL(
      "../../supabase/migrations/20261222000000_init.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const supa = baseSql.slice(baseSql.indexOf(marker));
  assert.ok(!fullSql.includes("#variable_conflict"));
  assert.ok(fullSql.includes("revoke_device.device_id"));
  assert.ok(
    supa.includes('"device channel select"') &&
      supa.includes("public.device_links"),
  );
  assert.ok(
    supa.includes('"device channel insert"') &&
      supa.includes("public.is_live_desktop()"),
  );
  assert.ok(!supa.includes("::uuid"), "topic must not be cast to uuid");
  assert.ok(/after insert on public\.remote_commands/.test(supa));
  assert.ok(supa.includes("realtime.send"));
  assert.ok(
    supa.includes(
      "jsonb_build_object('table', 'remote_commands', 'id', new.id)",
    ),
  );
  assert.ok(supa.includes("'device:' || new.target_device_id::text"));
  const submit = fullSql.slice(
    fullSql.indexOf("create or replace function public.submit_command"),
    fullSql.indexOf("create or replace function public.ack_command"),
  );
  assert.ok(
    submit.indexOf("for update") < submit.indexOf("count(*)"),
    "sender device row is locked before the rate-limit count",
  );
  assert.ok(submit.includes("interval '24 hours'"));
});

test("heartbeat updates last_seen_at", async () => {
  const at = await scalar(
    userA,
    sessDeskA,
    "select public.record_heartbeat() as at",
  );
  assert.ok(at);
});

test("pairing: expired, reused and brute-forced pairings", async () => {
  // Expired.
  const expRows = await asUser<Row>(
    userA,
    sessDeskA,
    "select public.create_pairing($1) as id",
    [HASH_B],
  );
  const expId = String(Object.values(expRows[0]!)[0]);
  await admin(
    "update public.device_pairings set expires_at = now() - interval '1 minute' where id = $1",
    [expId],
  );
  assert.equal(
    await scalar(
      userA,
      sessPhoneA,
      "select public.claim_pairing($1, $2, $3) as s",
      [expId, HASH_B, KEY],
    ),
    "expired",
  );

  // Brute force: four wrong tries return a status, the fifth closes it, and
  // the counter persists even though no exception was raised.
  const bfRows = await asUser<Row>(
    userA,
    sessDeskA,
    "select public.create_pairing($1) as id",
    [HASH_C],
  );
  const bfId = String(Object.values(bfRows[0]!)[0]);
  for (let i = 0; i < 4; i++) {
    assert.equal(
      await scalar(
        userA,
        sessPhoneA,
        "select public.claim_pairing($1, $2, $3) as s",
        [bfId, HASH_F, KEY],
      ),
      "invalid_secret",
    );
  }
  assert.equal(
    await scalar(
      userA,
      sessPhoneA,
      "select public.claim_pairing($1, $2, $3) as s",
      [bfId, HASH_F, KEY],
    ),
    "closed",
  );
  assert.equal(
    await adminScalar(
      "select attempts::int as a from public.device_pairings where id = $1",
      [bfId],
    ),
    5,
  );
  assert.equal(
    await scalar(
      userA,
      sessPhoneA,
      "select public.claim_pairing($1, $2, $3) as s",
      [bfId, HASH_C, KEY],
    ),
    "already_used",
  );

  // Reused: a confirmed pairing cannot be claimed again.
  const okId = await linkPhone(userA, sessDeskA, sessPhoneA, HASH_D);
  assert.equal(
    await scalar(
      userA,
      sessPhoneA,
      "select public.claim_pairing($1, $2, $3) as s",
      [okId, HASH_D, KEY],
    ),
    "already_used",
  );
  // Only the offering desktop can confirm, and only a phone can claim.
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.confirm_pairing($1, true)", [
      okId,
    ]),
  );
});

test("submit_command rejects bad commands and accepts a good one", async () => {
  const good = validPayload(phoneA, deskA);
  const goodId = JSON.parse(good)["request_id"] as string;
  assert.equal(
    await scalar(
      userA,
      sessPhoneA,
      "select public.submit_command($1, $2, $3) as id",
      [deskA, good, SIG],
    ),
    goodId,
  );

  // Replayed request id.
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA,
      good,
      SIG,
    ]),
  );
  // Mismatched sender in payload.
  const now = new Date();
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA,
      payload(
        randomUUID(),
        phoneA2,
        deskA,
        now,
        new Date(now.getTime() + 3_600_000),
      ),
      SIG,
    ]),
  );
  // Mismatched target: argument differs from payload.
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA2,
      validPayload(phoneA, deskA),
      SIG,
    ]),
  );
  // No link to this desktop (same user, never paired).
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA2,
      validPayload(phoneA, deskA2),
      SIG,
    ]),
  );
  // Another user's device.
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskB,
      validPayload(phoneA, deskB),
      SIG,
    ]),
  );
  // Too large.
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA,
      "x".repeat(65_537),
      SIG,
    ]),
  );
  // Expired, and expiry more than 24 hours out.
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA,
      payload(
        randomUUID(),
        phoneA,
        deskA,
        new Date(now.getTime() - 7_200_000),
        new Date(now.getTime() - 3_600_000),
      ),
      SIG,
    ]),
  );
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA,
      payload(
        randomUUID(),
        phoneA,
        deskA,
        now,
        new Date(now.getTime() + 25 * 3_600_000),
      ),
      SIG,
    ]),
  );
  // Website session has no device and cannot submit.
  await assert.rejects(
    asUser(userA, sessWebA, "select public.submit_command($1, $2, $3)", [
      deskA,
      validPayload(phoneA, deskA),
      SIG,
    ]),
  );
  // Desktop cannot submit either (phone only).
  await assert.rejects(
    asUser(userA, sessDeskA, "select public.submit_command($1, $2, $3)", [
      deskA,
      validPayload(deskA, deskA),
      SIG,
    ]),
  );
});

test("submit_command rate limit is 30 per minute per sender", async () => {
  await linkPhone(userA, sessDeskA, sessPhoneA2, HASH_E);
  for (let i = 0; i < 30; i++) {
    await asUser(
      userA,
      sessPhoneA2,
      "select public.submit_command($1, $2, $3)",
      [deskA, validPayload(phoneA2, deskA), SIG],
    );
  }
  await assert.rejects(
    asUser(userA, sessPhoneA2, "select public.submit_command($1, $2, $3)", [
      deskA,
      validPayload(phoneA2, deskA),
      SIG,
    ]),
  );
});

test("ack_command is target-only and one-way", async () => {
  const p = validPayload(phoneA, deskA);
  const reqId = JSON.parse(p)["request_id"] as string;
  await asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
    deskA,
    p,
    SIG,
  ]);
  await assert.rejects(
    asUser(
      userA,
      sessPhoneA,
      "select public.ack_command($1, 'accepted', null, null)",
      [reqId],
    ),
  );
  await assert.rejects(
    asUser(
      userA,
      sessDeskA2,
      "select public.ack_command($1, 'accepted', null, null)",
      [reqId],
    ),
  );
  await assert.rejects(
    asUser(
      userB,
      sessDeskB,
      "select public.ack_command($1, 'accepted', null, null)",
      [reqId],
    ),
  );
  assert.equal(
    await scalar(
      userA,
      sessDeskA,
      "select public.ack_command($1, 'accepted', null, $2) as s",
      [reqId, taskA],
    ),
    "accepted",
  );
  assert.equal(
    await adminScalar(
      "select payload as s from public.remote_commands where request_id = $1",
      [reqId],
    ),
    "{}",
  );
  await assert.rejects(
    asUser(
      userA,
      sessDeskA,
      "select public.ack_command($1, 'rejected', 'stale', null)",
      [reqId],
    ),
  );
  assert.equal(
    await adminScalar(
      "select status as s from public.remote_commands where request_id = $1",
      [reqId],
    ),
    "accepted",
  );
});

// Shared state for the revoke / rebind tests below.
const userC = randomUUID();
const sessDeskC1 = randomUUID();
const sessDeskC2 = randomUUID();
const sessPhoneC1 = randomUUID();
const sessPhoneC2 = randomUUID();
let deskC1 = "";
let deskC2 = "";
let phoneC1 = "";
let phoneC2 = "";
let pendingFromPhoneC2 = "";

test("revoke_device revokes only that phone: other devices and their pending commands survive", async () => {
  await admin("insert into auth.users (id) values ($1)", [userC]);
  deskC1 = String(
    await scalar(
      userC,
      sessDeskC1,
      "select public.register_device('Desk C1', 'macos', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  deskC2 = String(
    await scalar(
      userC,
      sessDeskC2,
      "select public.register_device('Desk C2', 'windows', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  phoneC1 = String(
    await scalar(
      userC,
      sessPhoneC1,
      "select public.register_device('Phone C1', 'ios', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  phoneC2 = String(
    await scalar(
      userC,
      sessPhoneC2,
      "select public.register_device('Phone C2', 'android', $1, '{}'::jsonb) as id",
      [KEY],
    ),
  );
  await linkPhone(userC, sessDeskC1, sessPhoneC1, HASH_0);
  await linkPhone(userC, sessDeskC1, sessPhoneC2, HASH_1);
  // A pending command from the phone that will stay.
  const p = validPayload(phoneC2, deskC1);
  pendingFromPhoneC2 = JSON.parse(p)["request_id"] as string;
  await asUser(userC, sessPhoneC2, "select public.submit_command($1, $2, $3)", [
    deskC1,
    p,
    SIG,
  ]);

  assert.equal(
    await scalar(userC, sessDeskC1, "select public.revoke_device($1) as s", [
      phoneC1,
    ]),
    "revoked",
  );

  // The revoked phone loses access.
  await assert.rejects(
    asUser(userC, sessPhoneC1, "select public.record_heartbeat()"),
  );
  // The other desktop, desktop 1 and phone 2 still work.
  assert.ok(
    await scalar(userC, sessDeskC1, "select public.record_heartbeat() as at"),
  );
  assert.ok(
    await scalar(userC, sessDeskC2, "select public.record_heartbeat() as at"),
  );
  assert.ok(
    await scalar(userC, sessPhoneC2, "select public.record_heartbeat() as at"),
  );
  // Their pending command stays pending, and phone 2 can still submit.
  assert.equal(
    await adminScalar(
      "select status as s from public.remote_commands where request_id = $1",
      [pendingFromPhoneC2],
    ),
    "pending",
  );
  const p2 = validPayload(phoneC2, deskC1);
  assert.equal(
    await scalar(
      userC,
      sessPhoneC2,
      "select public.submit_command($1, $2, $3) as id",
      [deskC1, p2, SIG],
    ),
    JSON.parse(p2)["request_id"],
  );
});

test("register_device refuses a session ever bound before, even after revoke", async () => {
  await assert.rejects(
    asUser(
      userC,
      sessPhoneC1,
      "select public.register_device('Phone C1 again', 'ios', $1, '{}'::jsonb)",
      [KEY],
    ),
  );
  // No access was regained.
  await assert.rejects(
    asUser(userC, sessPhoneC1, "select public.record_heartbeat()"),
  );
  assert.equal(
    await adminScalar(
      "select count(*)::int as c from public.devices where user_id = $1 and name = 'Phone C1 again'",
      [userC],
    ),
    0,
  );
});

test("website session cannot read projects but can revoke; revoked device loses all access", async () => {
  const webRows = await asUser<Row>(
    userA,
    sessWebA,
    "select count(*)::int as c from public.projects where id = $1",
    [projA],
  );
  assert.equal(webRows[0]!["c"], 0);

  const p = validPayload(phoneA, deskA);
  const reqId = JSON.parse(p)["request_id"] as string;
  await asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
    deskA,
    p,
    SIG,
  ]);

  assert.equal(
    await scalar(userA, sessWebA, "select public.revoke_device($1) as s", [
      deskA,
    ]),
    "revoked",
  );
  assert.equal(
    await adminScalar(
      "select status as s from public.remote_commands where request_id = $1",
      [reqId],
    ),
    "expired",
  );

  assert.equal(
    await adminScalar("select count(*)::int from auth.sessions where id = $1", [
      sessDeskA,
    ]),
    0,
  );
  assert.equal(
    await scalar(userA, sessDeskA, "select public.is_website_session()"),
    false,
  );

  // The revoked desktop session now reads nothing.
  for (const t of ["projects", "tasks", "task_events"]) {
    const rows = await asUser<Row>(
      userA,
      sessDeskA,
      `select count(*)::int as c from public.${t}`,
    );
    assert.equal(rows[0]!["c"], 0, t);
  }
  // And it can no longer be a command target.
  await assert.rejects(
    asUser(userA, sessPhoneA, "select public.submit_command($1, $2, $3)", [
      deskA,
      validPayload(phoneA, deskA),
      SIG,
    ]),
  );
});

test("session liveness, listing and revocation follow auth.sessions", async () => {
  const endedWeb = randomUUID();
  await ensureSession(userA, endedWeb);
  await admin("delete from auth.sessions where id = $1", [endedWeb]);
  assert.equal(
    await scalar(userA, endedWeb, "select public.is_website_session()"),
    false,
  );
  assert.equal(
    await scalar(userA, endedWeb, "select count(*)::int from public.devices"),
    0,
  );

  const expired = randomUUID();
  await ensureSession(userA, expired);
  await admin(
    "update auth.sessions set not_after = now() - interval '1 second' where id = $1",
    [expired],
  );
  assert.equal(
    await scalar(userA, expired, "select public.current_session_id()"),
    null,
  );

  const browser = randomUUID();
  await ensureSession(userA, browser);
  await admin("update auth.sessions set user_agent = 'browser' where id = $1", [
    browser,
  ]);
  const listed = await asUser<Row>(
    userA,
    sessWebA,
    "select * from public.list_sessions()",
  );
  assert.ok(
    listed.some((row) => row["id"] === sessWebA && row["is_current"] === true),
  );
  assert.ok(listed.every((row) => !Object.hasOwn(row, "ip")));
  assert.ok(
    listed.every(
      (row) =>
        ![String(sessWebB), String(sessDeskB)].includes(String(row["id"])),
    ),
  );
  assert.equal(
    await scalar(userA, sessWebA, "select public.revoke_session($1)", [
      browser,
    ]),
    "revoked",
  );
  assert.equal(
    await adminScalar("select count(*)::int from auth.sessions where id = $1", [
      browser,
    ]),
    0,
  );
  assert.equal(
    await adminScalar(
      "select summary from public.audit_events where event_type = 'session_revoked' order by created_at desc limit 1",
    ),
    "Browser session ended",
  );
  assert.equal(
    await scalar(userA, sessWebA, "select public.revoke_session($1)", [
      sessDeskA2,
    ]),
    "revoked",
  );
  assert.equal(
    await adminScalar("select count(*)::int from auth.sessions where id = $1", [
      sessDeskA2,
    ]),
    0,
  );
  await assert.rejects(
    scalar(userB, sessWebB, "select public.revoke_session($1)", [sessWebA]),
    /session not found/,
  );
  assert.equal(
    await adminScalar("select count(*)::int from auth.sessions where id = $1", [
      sessWebA,
    ]),
    1,
  );
});

test("revoke_other_sessions preserves the caller's website or device session", async () => {
  const browserA = randomUUID();
  await ensureSession(userA, browserA);
  const beforeCount = Number(
    await adminScalar(
      "select count(*)::int from auth.sessions where user_id = $1",
      [userA],
    ),
  );
  assert.equal(
    await scalar(userA, sessWebA, "select public.revoke_other_sessions()"),
    beforeCount - 1,
  );
  assert.equal(
    await adminScalar("select count(*)::int from auth.sessions where id = $1", [
      sessWebA,
    ]),
    1,
  );
  assert.equal(
    await adminScalar(
      "select count(*)::int from auth.sessions where user_id = $1",
      [userA],
    ),
    1,
  );
  assert.equal(
    await scalar(userB, sessDeskB, "select public.revoke_other_sessions()"),
    2,
  );
  assert.equal(
    await adminScalar("select count(*)::int from auth.sessions where id = $1", [
      sessDeskB,
    ]),
    1,
  );
});

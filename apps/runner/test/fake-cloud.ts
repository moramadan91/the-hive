import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { pairingProof, signCommand } from "@the-hive/security";

type Row = Record<string, any>;
type Db = {
  exec(sql: string): Promise<unknown>;
  query(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
  close(): Promise<void>;
};
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite") as {
  PGlite: new () => Db;
};
const migrations = new URL("../../../supabase/migrations/", import.meta.url);

/**
 * Supabase in this process: the real SQL with its access rules, behind the few
 * REST calls that the runner makes. Not a mock of the rules.
 */
export async function fakeCloud() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create table auth.sessions (
      id uuid primary key, user_id uuid not null references auth.users (id) on delete cascade,
      created_at timestamptz not null default now(), updated_at timestamptz,
      refreshed_at timestamp, user_agent text, ip inet, not_after timestamptz
    );
    create function auth.jwt() returns jsonb language sql stable as
      $fn$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $fn$;
    create function auth.uid() returns uuid language sql stable as
      $fn$ select (auth.jwt() ->> 'sub')::uuid $fn$;
    grant usage on schema auth to anon, authenticated;
    grant execute on all functions in schema auth to anon, authenticated;
  `);
  for (const name of readdirSync(migrations)
    .filter((x) => x.endsWith(".sql"))
    .sort())
    await db.exec(
      readFileSync(new URL(name, migrations), "utf8").split(
        "\n-- SUPABASE ONLY",
      )[0]!,
    );

  let chain: Promise<unknown> = Promise.resolve();
  /** One connection, so calls wait for each other. */
  function as(claims: Row | null, sql: string, params: unknown[] = []) {
    const next = chain.then(async () => {
      await db.exec(claims ? "SET ROLE authenticated" : "RESET ROLE");
      await db.query("select set_config('request.jwt.claims',$1,false)", [
        claims ? JSON.stringify(claims) : "",
      ]);
      return (await db.query(sql, params)).rows;
    });
    chain = next.catch(() => {});
    return next;
  }
  const admin = (sql: string, params: unknown[] = []) => as(null, sql, params);
  const token = (user: string, session: string) =>
    `x.${Buffer.from(JSON.stringify({ sub: user, session_id: session })).toString("base64url")}.x`;
  const claimsOf = (value: string) =>
    JSON.parse(Buffer.from(value.split(".")[1]!, "base64url").toString());
  async function session(user: string) {
    const id = randomUUID();
    await admin("insert into auth.sessions(id,user_id) values($1,$2)", [
      id,
      user,
    ]);
    return token(user, id);
  }
  const rpc = (claims: Row, name: string, body: Row) => {
    const keys = Object.keys(body);
    return as(
      claims,
      `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(",")}) as value`,
      Object.values(body).map((v) =>
        v && typeof v === "object" ? JSON.stringify(v) : v,
      ),
    ).then((rows) => rows[0]!.value);
  };
  async function rest(
    claims: Row,
    method: string,
    url: URL,
    body: Row | undefined,
    prefer: string,
  ): Promise<unknown> {
    const table = url.pathname.replace("/rest/v1/", "");
    if (table.startsWith("rpc/")) return rpc(claims, table.slice(4), body!);
    const params: unknown[] = [];
    const where: string[] = [];
    for (const [key, value] of url.searchParams) {
      if (["select", "order", "limit", "on_conflict"].includes(key)) continue;
      if (value === "not.is.null") where.push(`${key} is not null`);
      else if (value.startsWith("eq.")) {
        params.push(value.slice(3));
        where.push(`${key}::text = $${params.length}`);
      } else throw new Error(`Unknown filter ${key}=${value}`);
    }
    const filter = where.length ? ` where ${where.join(" and ")}` : "";
    if (method === "GET") {
      const order = url.searchParams.get("order")?.replace(".", " ");
      const limit = url.searchParams.get("limit");
      return as(
        claims,
        `select ${url.searchParams.get("select")} from public.${table}${filter}${order ? ` order by ${order}` : ""}${limit ? ` limit ${Number(limit)}` : ""}`,
        params,
      );
    }
    if (method === "DELETE")
      return as(claims, `delete from public.${table}${filter}`, params);
    const keys = Object.keys(body!);
    const values = Object.values(body!).map((v) =>
      v && typeof v === "object" ? JSON.stringify(v) : v,
    );
    if (method === "PATCH")
      return as(
        claims,
        `update public.${table} set ${keys.map((k, i) => `${k}=$${params.length + i + 1}`).join(",")}${filter}`,
        [...params, ...values],
      );
    const conflict = prefer.includes("merge-duplicates")
      ? `do update set ${keys.map((k) => `${k}=excluded.${k}`).join(",")}`
      : "do nothing";
    return as(
      claims,
      `insert into public.${table}(${keys.join(",")}) values(${keys.map((_, i) => `$${i + 1}`).join(",")}) on conflict (${url.searchParams.get("on_conflict")}) ${conflict}`,
      values,
    );
  }
  const state = {
    offline: false,
    /** Requests that fail as if the internet went away at that moment. */
    drop: (_url: string) => false,
    requests: [] as string[],
  };
  /** `fetch` for one person's computer. */
  const fetcher = (user: string): typeof fetch =>
    (async (input: string, init: RequestInit = {}) => {
      const url = new URL(input);
      state.requests.push(`${init.method} ${url.pathname}`);
      if (state.offline || state.drop(input)) throw new TypeError("offline");
      const reply = (value: unknown, status = 200) =>
        new Response(JSON.stringify(value ?? null), { status });
      if (url.pathname === "/auth/v1/token") {
        return reply({
          access_token: await session(user),
          refresh_token: "r",
          expires_in: 3600,
          user: { id: user, email: "a@example.invalid", user_metadata: {} },
        });
      }
      if (url.pathname.startsWith("/auth/")) return reply({});
      const headers = init.headers as Record<string, string>;
      try {
        return reply(
          await rest(
            claimsOf(headers["authorization"]!.slice(7)),
            init.method!,
            url,
            init.body ? JSON.parse(String(init.body)) : undefined,
            headers["prefer"] ?? "",
          ),
        );
      } catch (error) {
        return reply({ message: (error as Error).message }, 400);
      }
    }) as typeof fetch;

  async function user() {
    const id = randomUUID();
    await admin("insert into auth.users(id) values($1)", [id]);
    return id;
  }
  /** A phone app: its own session, its own key, only the documented calls. */
  async function phone(owner: string, name = "Test phone") {
    const claims = claimsOf(await session(owner));
    const pair = generateKeyPairSync("ed25519");
    const privateKey = pair.privateKey
      .export({ format: "der", type: "pkcs8" })
      .toString("base64");
    const publicKey = pair.publicKey
      .export({ format: "der", type: "spki" })
      .subarray(-32)
      .toString("base64");
    const id: string = await rpc(claims, "register_device", {
      name,
      platform: "ios",
      public_key: publicKey,
      capabilities: {},
    });
    const claim = (
      offer: Row,
      proof = pairingProof(
        offer.secret,
        offer.pairing_id,
        offer.desktop_public_key,
        id,
        publicKey,
      ),
      secret: string = offer.secret,
    ) =>
      rpc(claims, "claim_pairing", {
        pairing_id: offer.pairing_id,
        secret_hash: createHash("sha256")
          .update(Buffer.from(secret, "base64url"))
          .digest("hex"),
        proof,
      });
    const payload = (target: string, command: Row, change: Row = {}) =>
      JSON.stringify({
        protocol_version: 1,
        request_id: randomUUID(),
        sender_device_id: id,
        target_device_id: target,
        issued_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 600_000).toISOString(),
        command,
        ...change,
      });
    const sign = (text: string) => signCommand(text, privateKey);
    return {
      id,
      publicKey,
      claim,
      payload,
      sign,
      read: (sql: string, params: unknown[] = []) => as(claims, sql, params),
      send: (target: string, text: string, signature = sign(text)) =>
        rpc(claims, "submit_command", {
          target_device_id: target,
          payload: text,
          signature,
        }) as Promise<string>,
    };
  }
  /** What a dishonest cloud can do: write any row, without the checks. */
  const forge = (
    owner: string,
    sender: string,
    target: string,
    text: string,
    signature: string,
    requestId: string = JSON.parse(text).request_id,
  ) =>
    admin(
      "insert into public.remote_commands(user_id,request_id,sender_device_id,target_device_id,payload,signature,expires_at) values($1,$2,$3,$4,$5,$6,now()+interval '1 hour')",
      [owner, requestId, sender, target, text, signature],
    );
  return {
    admin,
    as,
    user,
    phone,
    forge,
    fetcher,
    state,
    otherSecret: () => randomBytes(32).toString("base64url"),
    close: async () => {
      await chain;
      await db.close();
    },
  };
}

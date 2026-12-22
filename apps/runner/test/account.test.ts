import test from "node:test";
import assert from "node:assert/strict";
import {
  createAccount,
  type AccountStore,
  type Session,
} from "../src/account.ts";
import { RequestSchema } from "../src/protocol.ts";

function setup(fetcher: typeof fetch) {
  let value: Session | null = null;
  const store: AccountStore = {
    async load() {
      return value;
    },
    async save(v) {
      value = v;
      return true;
    },
    async clear() {
      value = null;
    },
  };
  return {
    account: createAccount({
      store,
      fetch: fetcher,
      siteUrl: "https://site.test",
      cloudUrl: "https://cloud.test",
      cloudKey: "public",
      deviceName: "Test computer",
      platform: "macos",
    }),
    get value() {
      return value;
    },
  };
}
const okAuth = (email = "a@b.test") => ({
  access_token: "access",
  refresh_token: "refresh",
  expires_in: 3600,
  user: { email, user_metadata: { full_name: "Ada" } },
});
test("password sign-in registers device and stores refresh session", async () => {
  let payload: any;
  const s = setup(async (url, init) => {
    if (String(url).includes("grant_type=password"))
      return Response.json(okAuth());
    payload = JSON.parse(String(init?.body));
    return Response.json({ device_id: "device-1" });
  });
  const result = await s.account.signIn("a@b.test", "pw");
  assert.equal(result.state, "working");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.account.status().state, "signed_in");
  assert.equal(payload.name, "Test computer");
  assert.equal(payload.platform, "macos");
  assert.equal(Buffer.from(payload.public_key, "base64").length, 32);
  assert.deepEqual(payload.capabilities, {});
  assert.equal(s.value?.refresh_token, "refresh");
  s.account.close();
});
test("wrong password returns fixed safe error", async () => {
  const s = setup(
    async () =>
      new Response(JSON.stringify({ msg: "Invalid login credentials" }), {
        status: 400,
      }),
  );
  await s.account.signIn("a@b.test", "wrong");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(s.account.status().error, "Email or password is not right.");
  s.account.close();
});
test("Google PKCE callback exchanges code and wrong state is ignored", async () => {
  let calls = 0;
  const s = setup(async (url, init) => {
    calls++;
    if (String(url).includes("grant_type=pkce")) {
      assert.match(String(init?.body), /auth_code/);
      return Response.json(okAuth());
    }
    return Response.json({ device_id: "device-2" });
  });
  const started = (await s.account.google()) as any;
  const auth = new URL(started.url);
  const redirect = new URL(auth.searchParams.get("redirect_to")!);
  const port = redirect.searchParams.get("port");
  const state = redirect.searchParams.get("state");
  const bad = await fetch(`http://127.0.0.1:${port}/callback?code=x&state=bad`);
  assert.equal(bad.status, 404);
  assert.equal(s.account.status().state, "waiting");
  const good = await fetch(
    `http://127.0.0.1:${port}/callback?code=good&state=${state}`,
    { redirect: "manual" },
  );
  assert.equal(good.status, 302);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(s.account.status().state, "signed_in");
  assert.equal(calls, 2);
  s.account.close();
});
test("cancel closes pending Google listener", async () => {
  const s = setup(async () => Response.json({}));
  const started = (await s.account.google()) as any;
  const redirect = new URL(
    new URL(started.url).searchParams.get("redirect_to")!,
  );
  const port = redirect.searchParams.get("port");
  await s.account.cancel();
  await assert.rejects(
    fetch(
      `http://127.0.0.1:${port}/callback?code=x&state=${redirect.searchParams.get("state")}`,
    ),
  );
  s.account.close();
});
test("stored session fits Windows credential limit", () => {
  const value = {
    refresh_token: "r".repeat(400),
    email: "ada@example.test",
    name: "Ada Lovelace",
    device_id: "550e8400-e29b-41d4-a716-446655440000",
    private_key: Buffer.alloc(48).toString("base64"),
  };
  assert.ok(Buffer.byteLength(JSON.stringify(value), "utf16le") <= 2560);
});
test("account protocol accepts only bounded strict requests", () => {
  const base = { id: "x", method: "account.sign_in" };
  assert.equal(
    RequestSchema.safeParse({ ...base, email: "a@b.test", password: "p" })
      .success,
    true,
  );
  assert.equal(
    RequestSchema.safeParse({
      ...base,
      email: "a@b.test",
      password: "p",
      extra: true,
    }).success,
    false,
  );
  assert.equal(
    RequestSchema.safeParse({ ...base, email: "x", password: "p" }).success,
    false,
  );
  assert.equal(
    RequestSchema.safeParse({ id: "x", method: "account.google" }).success,
    true,
  );
});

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
test("uses a non-empty profile display name and stores the fallback name", async () => {
  const s = setup(async (url, init) => {
    if (String(url).includes("grant_type=password"))
      return Response.json(okAuth());
    if (String(url).includes("register_device"))
      return Response.json({ device_id: "device-profile" });
    assert.equal(init?.method, "GET");
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer access",
    );
    return Response.json([{ display_name: "Profile Ada" }]);
  });
  await s.account.signIn("a@b.test", "pw");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.account.status().name, "Profile Ada");
  assert.equal(s.value?.name, "Profile Ada");
  assert.equal(s.value?.fallback_name, "Ada");
  s.account.close();
});
test("empty profile display name falls back to metadata name", async () => {
  const s = setup(async (url) => {
    if (String(url).includes("grant_type=password"))
      return Response.json(okAuth());
    if (String(url).includes("register_device"))
      return Response.json({ device_id: "device-empty" });
    return Response.json([{ display_name: "   " }]);
  });
  await s.account.signIn("a@b.test", "pw");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.account.status().name, "Ada");
  assert.equal(s.value?.name, "Ada");
  assert.equal(s.value?.fallback_name, "Ada");
  s.account.close();
});
test("profile read failure preserves the saved name", async () => {
  const s = setup(async (url) => {
    if (String(url).includes("grant_type=password"))
      return Response.json(okAuth());
    if (String(url).includes("register_device"))
      return Response.json({ device_id: "device-failure" });
    throw new Error("offline");
  });
  await s.account.signIn("a@b.test", "pw");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.account.status().name, "Ada");
  assert.equal(s.value?.name, "Ada");
  s.account.close();
});
test("sign-out during profile read stays signed out and leaves the store empty", async () => {
  let release!: (response: Response) => void;
  const waiting = new Promise<Response>((resolve) => (release = resolve));
  const s = setup(async (url) => {
    if (String(url).includes("grant_type=password"))
      return Response.json(okAuth());
    if (String(url).includes("register_device"))
      return Response.json({ device_id: "device-signout" });
    if (String(url).includes("profiles?")) return waiting;
    return Response.json({});
  });
  await s.account.signIn("a@b.test", "pw");
  await new Promise((r) => setTimeout(r, 10));
  await s.account.signOut();
  release(Response.json([{ display_name: "Late name" }]));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.account.status().state, "signed_out");
  assert.equal(s.value, null);
  s.account.close();
});
test("refresh during profile read keeps the newer refresh token", async () => {
  let release!: (response: Response) => void;
  const waiting = new Promise<Response>((resolve) => (release = resolve));
  const s = setup(async (url) => {
    const path = String(url);
    if (path.includes("grant_type=password"))
      return Response.json({ ...okAuth(), expires_in: 300 });
    if (path.includes("register_device"))
      return Response.json({ device_id: "device-refresh" });
    if (path.includes("profiles?")) return waiting;
    if (path.includes("grant_type=refresh_token"))
      return Response.json({
        access_token: "new-access",
        refresh_token: "new-refresh",
        expires_in: 3600,
      });
    return Response.json({});
  });
  await s.account.signIn("a@b.test", "pw");
  await new Promise((r) => setTimeout(r, 10));
  const heartbeat = s.account.heartbeat();
  await new Promise((r) => setTimeout(r, 10));
  release(Response.json([{ display_name: "Profile Ada" }]));
  await heartbeat;
  // The name is saved in the background.
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.value?.refresh_token, "new-refresh");
  assert.equal(s.value?.name, "Profile Ada");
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
  assert.equal(calls, 3); // token, device, profile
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
    fallback_name: "Ada Lovelace",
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

test("a slow save of the old session never replaces a newer sign-in", async () => {
  let saved: Session | null = null;
  let devices = 0;
  const account = createAccount({
    store: {
      load: async () => null,
      save: async (value) => {
        // The first write is the slowest one.
        await new Promise((r) =>
          setTimeout(r, value.device_id === "device-1" ? 60 : 1),
        );
        saved = value;
        return true;
      },
      clear: async () => {
        saved = null;
      },
    },
    fetch: (async (url: string) => {
      if (url.includes("grant_type=password")) return Response.json(okAuth());
      if (url.includes("register_device"))
        return Response.json(`device-${++devices}`);
      return Response.json({});
    }) as typeof fetch,
  });
  const until = async (ready: () => boolean) => {
    for (let i = 0; i < 200 && !ready(); i++)
      await new Promise((r) => setTimeout(r, 5));
  };
  await account.signIn("a@b.test", "pw");
  await until(() => account.live()?.deviceId === "device-1");
  void account.signOut();
  await account.signIn("a@b.test", "pw");
  await until(() => account.live()?.deviceId === "device-2");
  await until(() => saved?.device_id === "device-2");
  await new Promise((r) => setTimeout(r, 120));
  assert.equal((saved as Session | null)?.device_id, "device-2");
  account.close();
});

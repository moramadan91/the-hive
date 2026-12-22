import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createCloud, type Command } from "../../apps/mobile/src/cloud.ts";
import { createDemo } from "../../apps/mobile/src/demo.ts";
import { fakeCloud } from "../../apps/runner/test/fake-cloud.ts";
import { startDesktop } from "../../apps/runner/test/remote-desktop.ts";

let cloud: Awaited<ReturnType<typeof fakeCloud>>;
before(async () => {
  cloud = await fakeCloud();
});
after(() => cloud.close());

/** The phone app's own code, on a phone that remembers what it stored. */
function phone(owner: string) {
  const saved = new Map<string, string>();
  const clock = { ahead: 0 };
  const p = {
    saved,
    clock,
    offline: false,
    renewals: 0,
    renewStatus: 200,
    passwordStatus: 200,
    /** Tokens that the cloud no longer accepts. */
    dead: new Set<string>(),
    make: () =>
      createCloud({
        store: {
          get: async (key) => saved.get(key) ?? null,
          set: async (key, value) => saved.set(key, value),
          remove: async (key) => saved.delete(key),
        },
        random: (n) => randomBytes(n),
        uuid: randomUUID,
        deviceName: "Test phone",
        platform: "ios",
        now: () => Date.now() + clock.ahead,
        fetch: (async (input: string, init: RequestInit) => {
          if (p.offline) throw new TypeError("offline");
          const headers = init.headers as Record<string, string>;
          const token = headers["authorization"]?.slice(7);
          if (token && p.dead.has(token))
            return new Response("{}", { status: 401 });
          if (input.includes("grant_type=refresh_token")) {
            p.renewals++;
            if (p.renewStatus !== 200)
              return new Response("{}", { status: p.renewStatus });
            // Supabase keeps the session: same claims, new tokens.
            const { refresh_token } = JSON.parse(String(init.body));
            assert.equal(refresh_token, p.refresh, "a used refresh token");
            p.refresh = `r${p.renewals}`;
            p.access = p.access.replace(/\.[^.]*$/, `.x${p.renewals}`);
            return new Response(
              JSON.stringify({
                access_token: p.access,
                refresh_token: p.refresh,
                expires_in: 3600,
              }),
            );
          }
          if (input.includes("grant_type=password") && p.passwordStatus !== 200)
            return new Response("{}", { status: p.passwordStatus });
          const reply = await base(input, init);
          if (input.includes("grant_type=password")) {
            const data = await reply.json();
            p.access = data.access_token;
            p.refresh = data.refresh_token;
            return new Response(JSON.stringify(data));
          }
          return reply;
        }) as typeof fetch,
      }),
    access: "",
    refresh: "",
  };
  const base = cloud.fetcher(owner);
  return p;
}
async function together(
  fn: (
    d: Awaited<ReturnType<typeof startDesktop>>,
    p: ReturnType<typeof phone>,
    app: ReturnType<typeof createCloud>,
  ) => Promise<void>,
) {
  const d = await startDesktop(cloud);
  try {
    const p = phone(d.owner);
    const app = p.make();
    await app.signIn("a@example.invalid", "x");
    await fn(d, p, app);
  } finally {
    await d.close();
  }
}
const offer = async (d: Awaited<ReturnType<typeof startDesktop>>) =>
  JSON.stringify(await d.offer());
async function pair(
  d: Awaited<ReturnType<typeof startDesktop>>,
  app: ReturnType<typeof createCloud>,
) {
  await app.claim(await offer(d));
  await d.remote.poll();
  await d.remote.pairAnswer(true);
  assert.equal(await app.pairing(), "confirmed");
  await d.remote.setProject(d.project, true);
  await d.remote.poll();
}
const task = (
  project: string,
  more: Partial<Extract<Command, { type: "agent_task_request" }>> = {},
): Command => ({
  type: "agent_task_request",
  project_id: project,
  agent_id: "codex",
  task: {
    title: "Look around",
    description: "Look around",
    acceptance_criteria: ["Done"],
  },
  requested_policy: "read_only",
  ...more,
});
const problem = (kind: string, text: RegExp) => (e: any) => {
  assert.equal(e.problem, kind);
  assert.match(e.message, text);
  return true;
};

test("the phone pairs, runs a read task and reads the answer", () =>
  together(async (d, p, app) => {
    await app.claim(await offer(d));
    assert.equal(await app.pairing(), "waiting");
    assert.equal((await app.overview()).computers.length, 0);
    await d.remote.poll();
    await d.remote.pairAnswer(true);
    assert.equal(await app.pairing(), "confirmed");
    assert.equal(await app.pairing(), null);

    await d.remote.setProject(d.project, true);
    await d.remote.poll();
    const [computer] = (await app.overview()).computers;
    assert.deepEqual(
      [computer!.name, computer!.online, computer!.projects],
      ["Mac", true, [{ id: d.project, name: "Shop" }]],
    );
    p.clock.ahead = 200_000;
    assert.equal((await app.overview()).computers[0]!.online, false);
    p.clock.ahead = 0;

    const signed = app.sign(computer!.id, task(d.project));
    await app.send(signed);
    assert.deepEqual(await app.answer(signed.request_id), { state: "waiting" });
    const asked = await app.overview();
    assert.equal(asked.waiting[0]?.title, "Look around");
    assert.equal(asked.tasks.length, 0);

    await d.remote.poll();
    const answer = await app.answer(signed.request_id);
    assert.equal(answer.state, "accepted");
    const id = answer.state === "accepted" ? answer.task_id! : "";
    await d.ended(id);
    await d.remote.poll();
    const after = await app.overview();
    assert.equal(after.waiting.length, 0);
    assert.deepEqual(
      [after.tasks[0]?.id, after.tasks[0]?.status, after.tasks[0]?.project],
      [id, "COMPLETED", "Shop"],
    );
    assert.equal(await app.result(id), "Done.");
  }));

test("stop and run again reach the computer", () =>
  together(async (d, _p, app) => {
    await pair(d, app);
    const start = app.sign(
      d.id(),
      task(d.project, {
        task: {
          title: "slow",
          description: "slow",
          acceptance_criteria: ["Done"],
        },
      }),
    );
    await app.send(start);
    await d.remote.poll();
    const first = await app.answer(start.request_id);
    assert.equal(first.state, "accepted");
    const id = first.state === "accepted" ? first.task_id! : "";
    const ask = async (action: "cancel" | "retry") => {
      const signed = app.sign(d.id(), {
        type: "task_control",
        task_id: id,
        action,
      });
      await app.send(signed);
      await d.remote.poll();
      return app.answer(signed.request_id);
    };
    assert.equal((await ask("cancel")).state, "accepted");
    await d.ended(id);
    const again = await ask("retry");
    assert.equal(again.state, "accepted");
    assert.notEqual(again.state === "accepted" && again.task_id, id);
  }));

test("a wrong, foreign or expired code pairs nothing", () =>
  together(async (d, p, app) => {
    const real = await d.offer();
    const change = (more: object) => JSON.stringify({ ...real, ...more });
    await assert.rejects(app.claim("hello"), /not valid/);
    await assert.rejects(
      app.claim(
        change({ desktop_public_key: randomBytes(32).toString("base64") }),
      ),
      problem("refused", /Nothing was paired/),
    );
    await assert.rejects(
      app.claim(change({ desktop_device_id: randomUUID() })),
      problem("refused", /another account/),
    );
    const rows = await cloud.admin(
      "select status,attempts from public.device_pairings where id=$1",
      [real.pairing_id],
    );
    assert.deepEqual(rows, [{ status: "pending", attempts: 0 }]);
    await assert.rejects(
      app.claim(change({ secret: cloud.otherSecret() })),
      problem("refused", /not right/),
    );
    p.clock.ahead = 600_000;
    await assert.rejects(app.claim(JSON.stringify(real)), /expired/);
    p.clock.ahead = 0;
    await cloud.admin(
      "update public.device_pairings set expires_at=now()-interval '1 second' where id=$1",
      [real.pairing_id],
    );
    await assert.rejects(
      app.claim(JSON.stringify(real)),
      problem("refused", /expired/),
    );
    assert.equal(await app.pairing(), null);
    assert.equal((await app.overview()).computers.length, 0);
  }));

test("a no on the computer, and no answer at all, end the pairing", () =>
  together(async (d, p, app) => {
    await app.claim(await offer(d));
    await d.remote.poll();
    await d.remote.pairAnswer(false);
    await assert.rejects(app.pairing(), problem("refused", /said no/));
    await app.claim(await offer(d));
    p.clock.ahead = 600_000;
    await assert.rejects(app.pairing(), problem("refused", /in time/));
    assert.equal(await app.pairing(), null);
  }));

test("the phone says why the computer refused, and never that a task started", () =>
  together(async (d, p, app) => {
    await pair(d, app);
    const ask = async (command: Command) => {
      const signed = app.sign(d.id(), command);
      await app.send(signed);
      await d.remote.poll();
      return app.answer(signed.request_id);
    };
    const before = d.count();
    assert.match(
      JSON.stringify(await ask(task(randomUUID()))),
      /not open to phones/,
    );
    assert.match(
      JSON.stringify(
        await ask(task(d.project, { requested_policy: "standard" })),
      ),
      /does not allow this/,
    );
    assert.equal(d.count(), before);

    const signed = app.sign(d.id(), task(d.project));
    await app.send(signed);
    for (const [reason, words] of [
      ["bad_signature", /verify this phone/],
      ["unknown_device", /does not know this phone/],
      ["revoked_device", /removed on your computer/],
      ["wrong_target", /another computer/],
      ["unsupported_version", /Update The Hive/],
      ["invalid_payload", /could not read/],
      ["stale", /too old/],
    ] as const) {
      await cloud.admin(
        "update public.remote_commands set status='rejected',ack_reason=$1,ack_at=now() where request_id=$2",
        [reason, signed.request_id],
      );
      const answer = await app.answer(signed.request_id);
      assert.equal(answer.state, "refused");
      assert.match(answer.state === "refused" ? answer.message : "", words);
    }

    const late = app.sign(d.id(), task(d.project));
    await app.send(late);
    p.clock.ahead = 86_500_000;
    p.renewStatus = 200;
    const answer = await app.answer(late.request_id);
    assert.match(JSON.stringify(answer), /Nothing was started/);
    assert.equal((await app.overview()).waiting.length, 0);
  }));

test("a request is sent once, also when the reply got lost", () =>
  together(async (d, p, app) => {
    await pair(d, app);
    const signed = app.sign(d.id(), task(d.project));
    p.offline = true;
    await assert.rejects(app.send(signed), problem("offline", /internet/));
    p.offline = false;
    assert.equal(await app.arrived(signed), false);
    await app.send(signed);
    assert.equal(await app.arrived(signed), true);
    await app.send(signed);
    const rows = await cloud.admin(
      "select 1 from public.remote_commands where request_id=$1",
      [signed.request_id],
    );
    assert.equal(rows.length, 1);
  }));

test("calls at the same time renew the session once, and it is saved", () =>
  together(async (_d, p, app) => {
    p.clock.ahead = 4_000_000;
    await Promise.all([app.overview(), app.overview()]);
    assert.equal(p.renewals, 1);
    assert.equal(
      JSON.parse(p.saved.get("hive.account")!).refresh_token,
      p.refresh,
    );
    // The next start of the app uses the new one, and keeps no access token.
    assert.ok(!p.saved.get("hive.account")!.includes(p.access));
    const next = p.make();
    assert.equal(await next.open(), true);
    await next.overview();
    assert.equal(p.renewals, 2);
    p.dead.add(p.access);
    await next.overview();
    assert.equal(p.renewals, 3);
  }));

test("a lost connection keeps the session, a refused renewal ends it", () =>
  together(async (_d, p, app) => {
    p.clock.ahead = 4_000_000;
    p.offline = true;
    await assert.rejects(app.overview(), problem("offline", /internet/));
    p.offline = false;
    p.renewStatus = 503;
    await assert.rejects(app.overview(), problem("offline", /internet/));
    assert.ok(p.saved.has("hive.account"));
    p.renewStatus = 400;
    await assert.rejects(app.overview(), problem("signed_out", /Sign in/));
    assert.equal(p.saved.size, 0);
  }));

test("a phone that was removed elsewhere forgets everything", () =>
  together(async (d, p, app) => {
    await pair(d, app);
    await d.remote.removePhone(d.remote.status().phones[0]!.id);
    await assert.rejects(app.overview(), problem("signed_out", /removed/));
    assert.equal(p.saved.size, 0);
  }));

test("signing out removes this phone, and works offline", () =>
  together(async (d, p, app) => {
    await pair(d, app);
    await app.signOut();
    assert.equal(p.saved.size, 0);
    const rows = await cloud.admin(
      "select 1 from public.devices where user_id=$1 and platform='ios' and revoked_at is null",
      [d.owner],
    );
    assert.equal(rows.length, 0);
    await app.signIn("a@example.invalid", "x");
    p.offline = true;
    await app.signOut();
    assert.equal(p.saved.size, 0);
    p.offline = false;
    await assert.rejects(app.overview(), problem("signed_out", /Sign in/));
    // The secure store of a phone takes about 2 KB for one value.
    await app.signIn("a@example.invalid", "x");
    assert.ok(p.saved.get("hive.account")!.length < 1024);
  }));

test("deleting the account needs the password and removes everything", () =>
  together(async (d, p, app) => {
    await pair(d, app);
    const other = await cloud.user();
    const left = (user: string) =>
      cloud.admin(
        `select (select count(*) from auth.users where id=$1)::int
              + (select count(*) from public.devices where user_id=$1)::int
              + (select count(*) from public.projects where user_id=$1)::int as n`,
        [user],
      );
    p.passwordStatus = 400;
    await assert.rejects(
      app.deleteAccount("wrong"),
      problem("refused", /Nothing was deleted/),
    );
    assert.ok((await left(d.owner))[0]!.n > 2);
    p.passwordStatus = 200;
    await app.deleteAccount("x");
    assert.equal((await left(d.owner))[0]!.n, 0);
    assert.equal((await left(other))[0]!.n, 1);
    assert.equal(p.saved.size, 0);
  }));

test("an old session alone cannot delete the account", async () => {
  const owner = await cloud.user();
  const session = randomUUID();
  await cloud.admin(
    "insert into auth.sessions(id,user_id,created_at) values($1,$2,now() - interval '11 minutes')",
    [session, owner],
  );
  const claims = { sub: owner, session_id: session };
  const remove = () => cloud.as(claims, "select public.delete_account()");
  await assert.rejects(remove(), /sign in again/);
  await cloud.admin("update auth.sessions set created_at=now() where id=$1", [
    session,
  ]);
  await remove();
  assert.deepEqual(
    await cloud.admin("select id from auth.users where id=$1", [owner]),
    [],
  );
});

test("the demo runs a task and answers without a cloud", async () => {
  let time = Date.now();
  const demo = createDemo(() => time);
  const [computer] = (await demo.overview()).computers;
  const signed = demo.sign(computer!.id, task(computer!.projects[0]!.id));
  await demo.send(signed);
  const answer = await demo.answer(signed.request_id);
  assert.ok(answer.state === "accepted" && answer.task_id);
  assert.equal((await demo.overview()).tasks[0]!.status, "RUNNING");
  assert.equal(await demo.result(answer.task_id), null);
  time += 7000;
  assert.equal((await demo.overview()).tasks[0]!.status, "COMPLETED");
  assert.match((await demo.result(answer.task_id))!, /sample answer/);
});

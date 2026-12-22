import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openDatabase } from "@the-hive/database";
import { claude } from "@the-hive/claude-code";
import { codex } from "@the-hive/codex-cli";
import { createAccount, type Session } from "../src/account.ts";
import { createRemote } from "../src/remote.ts";
import { Runs } from "../src/runs.ts";
import { gitFor } from "../src/workspaces.ts";
import { fakeCloud } from "./fake-cloud.ts";
import { makeFakes } from "./fake-agents.ts";
import { rmTemp, temp } from "./helpers.ts";

let cloud: Awaited<ReturnType<typeof fakeCloud>>;
before(async () => {
  cloud = await fakeCloud();
});
after(() => cloud.close());

const until = async <T>(fn: () => Promise<T | false> | T | false) => {
  const end = Date.now() + 20_000;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) assert.fail("Timed out waiting");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const read = (projectId: string, title = "Look around", more = {}) => ({
  type: "agent_task_request",
  project_id: projectId,
  agent_id: "codex",
  task: {
    title,
    description: "private words",
    acceptance_criteria: ["Say what you see"],
  },
  requested_policy: "read_only",
  ...more,
});

async function desktop() {
  const owner = await cloud.user();
  const dir = temp("hive-remote-");
  const repo = join(dir, "repo");
  const bins = join(dir, "bins");
  mkdirSync(repo);
  mkdirSync(bins);
  makeFakes(bins);
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=T", "-c", "user.email=t@example.invalid", ...args],
      { cwd: repo, stdio: "ignore" },
    );
  git("init", "-b", "main");
  writeFileSync(join(repo, "a.txt"), "one\n");
  git("add", ".");
  git("commit", "-m", "first");
  const db = openDatabase(join(dir, "db.sqlite"));
  const project = randomUUID();
  db.prepare("INSERT INTO projects(id,name,root_path) VALUES(?,?,?)").run(
    project,
    "Shop",
    repo,
  );
  let saved: Session | null = null;
  const account = createAccount({
    store: {
      load: async () => saved,
      save: async (value) => {
        saved = value;
        return true;
      },
      clear: async () => {
        saved = null;
      },
    },
    fetch: cloud.fetcher(owner),
    deviceName: "Mac",
    platform: "macos",
  });
  const signIn = async () => {
    await account.signIn("a@example.invalid", "x");
    await until(() => account.status().state === "signed_in");
  };
  await signIn();
  const connected = new Set(["codex", "claude"]);
  const adapters = new Map([
    ["codex", codex],
    ["claude", claude],
  ]);
  const connections = {
    adapters,
    isConnected: (id: string) => connected.has(id),
    markSignedOut: () => {},
    invocation: async (id: string) => ({
      adapter: adapters.get(id)!,
      path: join(bins, process.platform === "win32" ? `${id}.cmd` : id),
    }),
  };
  const runs = new Runs({
    db,
    dataDir: dir,
    worktreeRoot: join(dir, "worktrees"),
    env: async () => process.env as Record<string, string>,
    git: async () => gitFor("git", process.env as Record<string, string>),
    connections,
  });
  const clock = { ahead: 0 };
  const make = () =>
    createRemote({
      db,
      account,
      runs,
      connections,
      socket: null,
      timers: false,
      now: () => Date.now() + clock.ahead,
    });
  const d = {
    owner,
    db,
    dir,
    account,
    signIn,
    connected,
    runs,
    clock,
    project,
    remote: make(),
    /** What a restart of the runner does to remote control. */
    restart() {
      d.remote.close();
      d.remote = make();
    },
    id: () => account.live()!.deviceId,
    offer: async () => JSON.parse((await d.remote.pairStart()).pairing!.offer!),
    async pair(name?: string) {
      const phone = await cloud.phone(owner, name);
      assert.equal(await phone.claim(await d.offer()), "claimed");
      await d.remote.poll();
      assert.equal(d.remote.status().pairing?.state, "confirm");
      const status = await d.remote.pairAnswer(true);
      assert.equal(status.pairing, null);
      await d.remote.poll();
      return phone;
    },
    /** The answer that the phone reads for its request. */
    async answer(phone: Awaited<ReturnType<typeof cloud.phone>>, id: string) {
      await d.remote.poll();
      const [row] = await phone.read(
        "select status,ack_reason,ack_task_id,payload from public.remote_commands where request_id=$1",
        [id],
      );
      return row!;
    },
    ended: (id: string) =>
      until(() => {
        const run = runs.get(id);
        return run?.ended_at ? run : false;
      }),
    count: () => runs.list().length,
    async close() {
      d.remote.close();
      account.close();
      await runs.shutdown();
      db.close();
      rmTemp(dir);
    },
  };
  return d;
}
/** Runs a test with one desktop and always cleans up. */
const withDesktop =
  (fn: (d: Awaited<ReturnType<typeof desktop>>) => Promise<void>) =>
  async () => {
    const d = await desktop();
    try {
      await fn(d);
    } finally {
      cloud.state.offline = false;
      cloud.state.drop = () => false;
      await d.close();
    }
  };

test(
  "a phone pairs, only after the person allows it",
  withDesktop(async (d) => {
    const phone = await cloud.phone(d.owner, "Sara's\u0007 iPhone");
    assert.equal(await phone.claim(await d.offer()), "claimed");
    await d.remote.poll();
    const asked = d.remote.status();
    assert.deepEqual(asked.pairing?.phone, {
      name: "Sara's iPhone",
      platform: "ios",
    });
    assert.equal(asked.pairing?.offer, null);
    assert.deepEqual(asked.phones, []);
    const done = await d.remote.pairAnswer(true);
    assert.equal(done.phones[0]?.id, phone.id);
    const saved = d.db.prepare("SELECT public_key FROM paired_devices").get();
    assert.equal(saved?.public_key, phone.publicKey);
    assert.equal(
      (await phone.read("select 1 from public.device_links")).length,
      1,
    );
  }),
);

test(
  "a denied phone gets nothing",
  withDesktop(async (d) => {
    const phone = await cloud.phone(d.owner);
    await phone.claim(await d.offer());
    await d.remote.poll();
    const status = await d.remote.pairAnswer(false);
    assert.equal(status.pairing, null);
    assert.deepEqual(status.phones, []);
    await assert.rejects(d.remote.pairAnswer(true));
    await assert.rejects(
      phone.send(d.id(), phone.payload(d.id(), read(d.project))),
      /no live link/,
    );
  }),
);

test(
  "a key that the cloud swapped, a wrong proof and a wrong secret never ask",
  withDesktop(async (d) => {
    const phone = await cloud.phone(d.owner);
    let offer = await d.offer();
    await phone.claim(offer);
    const thief = await cloud.phone(d.owner);
    await cloud.admin(
      "update public.device_pairings set mobile_public_key=$1, mobile_device_id=$2 where id=$3",
      [thief.publicKey, thief.id, offer.pairing_id],
    );
    await d.remote.poll();
    assert.equal(d.remote.status().pairing?.error, "wrong_proof");
    await assert.rejects(d.remote.pairAnswer(true));

    offer = await d.offer();
    await phone.claim(offer, Buffer.alloc(32).toString("base64"));
    await d.remote.poll();
    assert.equal(d.remote.status().pairing?.error, "wrong_proof");

    offer = await d.offer();
    for (let i = 0; i < 5; i++)
      await phone.claim(offer, undefined, cloud.otherSecret());
    assert.equal(await phone.claim(offer), "already_used");
    await d.remote.poll();
    assert.equal(d.remote.status().pairing?.error, "wrong_proof");
    assert.deepEqual(d.remote.status().phones, []);
  }),
);

test(
  "a code ends after five minutes, and another account cannot use it",
  withDesktop(async (d) => {
    const offer = await d.offer();
    const stranger = await cloud.phone(await cloud.user());
    assert.equal(await stranger.claim(offer), "not_found");
    const phone = await cloud.phone(d.owner);
    await phone.claim(offer);
    await d.remote.poll();
    d.clock.ahead = 5 * 60_000 + 1;
    await assert.rejects(d.remote.pairAnswer(true));
    assert.equal(d.remote.status().pairing?.error, "expired");
    assert.deepEqual(d.remote.status().phones, []);
  }),
);

test(
  "a phone starts a read task and sees its status, without private text in the cloud",
  withDesktop(async (d) => {
    d.db
      .prepare(
        "INSERT INTO runs(id,project_id,command,cwd,status,agent_id) VALUES('old',?,'old work','/','COMPLETED','codex')",
      )
      .run(d.project);
    d.remote.setProject(d.project, true);
    const phone = await d.pair("My phone");
    const id = await phone.send(d.id(), phone.payload(d.id(), read(d.project)));
    const answer = await d.answer(phone, id);
    assert.equal(answer.status, "accepted");
    assert.equal(answer.payload, "{}");
    const run = await d.ended(answer.ack_task_id);
    assert.equal(run.status, "COMPLETED");
    assert.equal(run.access, "read");
    assert.equal(run.remote_device_id, phone.id);
    assert.match(run.command, /Look around\n\nprivate words\n\nDone when:/);
    await d.remote.poll();
    const tasks = await phone.read(
      "select id,title,status,description from public.tasks",
    );
    assert.deepEqual(tasks, [
      {
        id: run.id,
        title: "Look around",
        status: "COMPLETED",
        description: "",
      },
    ]);
    const events = await phone.read(
      "select summary from public.task_events order by seq desc limit 1",
    );
    assert.equal(events[0]?.summary, "Done.");
    const everything = JSON.stringify([
      await cloud.admin("select * from public.projects where user_id=$1", [
        d.owner,
      ]),
      await cloud.admin("select * from public.tasks where user_id=$1", [
        d.owner,
      ]),
      await cloud.admin("select * from public.task_events where user_id=$1", [
        d.owner,
      ]),
      await cloud.admin(
        "select * from public.remote_commands where user_id=$1",
        [d.owner],
      ),
    ]);
    for (const secret of ["private words", "old work", d.dir, "a.txt"])
      assert.ok(!everything.includes(secret), secret);
  }),
);

test(
  "a secret in the title or the answer is removed before the cloud",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const key = ["sk", "ant", "1234567890abcdef"].join("-");
    const id = await phone.send(
      d.id(),
      phone.payload(d.id(), read(d.project, `secret ${key}`)),
    );
    const run = await d.ended((await d.answer(phone, id)).ack_task_id);
    await d.remote.poll();
    const rows = JSON.stringify([
      await phone.read("select title from public.tasks"),
      await phone.read("select summary from public.task_events"),
    ]);
    assert.ok(!rows.includes(key));
    assert.match(rows, /redacted/);
    // The words are gone here too, so it cannot run again.
    const again = await phone.send(
      d.id(),
      phone.payload(d.id(), {
        type: "task_control",
        task_id: run.id,
        action: "retry",
      }),
    );
    assert.equal((await d.answer(phone, again)).ack_reason, "policy_denied");
  }),
);

test(
  "changing files needs the person's setting, and happens in a copy",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const ask = async (policy: string) =>
      d.answer(
        phone,
        await phone.send(
          d.id(),
          phone.payload(
            d.id(),
            read(d.project, "edit it", { requested_policy: policy }),
          ),
        ),
      );
    assert.equal((await ask("standard")).ack_reason, "policy_denied");
    assert.equal(d.count(), 0);
    d.remote.setPolicy("standard");
    const yes = await ask("standard");
    assert.equal(yes.status, "accepted");
    const run = await d.ended(yes.ack_task_id);
    assert.equal(run.access, "edit");
    assert.ok(run.worktree_id);
    assert.ok(!run.may_delegate);
    assert.equal((await ask("elevated")).ack_reason, "policy_denied");
    assert.equal(d.count(), 1);
  }),
);

test(
  "every bad command is refused with its reason, and nothing starts",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const gone = await d.pair("Old phone");
    await d.remote.removePhone(gone.id);
    const never = await cloud.phone(d.owner);
    const good = read(d.project);
    const put = async (
      from: typeof phone,
      change: object = {},
      command: object = good,
      signature?: string,
    ) => {
      const text = from.payload(d.id(), command, change);
      await cloud.forge(
        d.owner,
        from.id,
        d.id(),
        text,
        signature ?? from.sign(text),
      );
      await d.remote.poll();
      const [row] = await cloud.admin(
        "select status,ack_reason from public.remote_commands where request_id=$1",
        [JSON.parse(text).request_id],
      );
      return row!.ack_reason ?? row!.status;
    };
    assert.equal(await put(never), "unknown_device");
    assert.equal(await put(gone), "revoked_device");
    const other = phone.sign(phone.payload(d.id(), good));
    assert.equal(await put(phone, {}, good, other), "bad_signature");
    assert.equal(
      await put(phone, { protocol_version: 2 }),
      "unsupported_version",
    );
    assert.equal(await put(phone, { extra: 1 }), "invalid_payload");
    assert.equal(
      await put(phone, {}, { type: "shell", text: "ls" }),
      "invalid_payload",
    );
    assert.equal(
      await put(phone, { target_device_id: randomUUID() }),
      "wrong_target",
    );
    assert.equal(
      await put(phone, { sender_device_id: never.id }),
      "wrong_target",
    );
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    assert.equal(await put(phone, { issued_at: at(180_000) }), "stale");
    assert.equal(
      await put(phone, { issued_at: at(-20_000), expires_at: at(-10_000) }),
      "expired",
    );
    assert.equal(
      await put(phone, {}, read(randomUUID())),
      "project_not_allowed",
    );
    for (const agent_id of ["gemini", "../x"])
      assert.match(
        await put(phone, {}, read(d.project, "x", { agent_id })),
        /policy_denied|invalid_payload/,
      );
    for (const command of [
      { type: "task_message", task_id: randomUUID(), text: "hi" },
      {
        type: "approval_decision",
        decision: {
          approval_id: randomUUID(),
          action_digest: "a".repeat(64),
          decision: "approve",
          decided_at: at(0),
        },
      },
    ])
      assert.equal(await put(phone, {}, command), "policy_denied");
    // Refused as too early: it stays refused when the cloud sends it again.
    const early = phone.payload(d.id(), good, {
      issued_at: at(180_000),
      expires_at: at(3_600_000),
    });
    for (const ahead of [0, 200_000]) {
      d.clock.ahead = ahead;
      const id = JSON.parse(early).request_id;
      await cloud.admin(
        "delete from public.remote_commands where request_id=$1",
        [id],
      );
      await cloud.forge(d.owner, phone.id, d.id(), early, phone.sign(early));
      assert.equal((await d.answer(phone, id)).ack_reason, "stale");
    }
    d.clock.ahead = 0;
    d.remote.setProject(d.project, false);
    assert.equal(await put(phone), "project_not_allowed");
    assert.equal(d.count(), 0);
    // The words of a refused command are not kept on this computer.
    const audit = JSON.stringify(
      d.db.prepare("SELECT * FROM audit_events").all(),
    );
    assert.ok(!audit.includes("private words"));
  }),
);

test(
  "a command runs once: replay, a changed id, a lost answer and a crash",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const text = phone.payload(d.id(), read(d.project));
    const id = await phone.send(d.id(), text);
    cloud.state.drop = (url) => url.includes("ack_command");
    await d.remote.poll();
    await d.remote.poll();
    assert.equal(d.count(), 1);
    cloud.state.drop = () => false;
    const first = await d.answer(phone, id);
    assert.equal(first.status, "accepted");
    assert.equal(d.count(), 1);

    // The cloud delivers the same signed bytes once more, then under a new id.
    await cloud.admin(
      "delete from public.remote_commands where request_id=$1",
      [id],
    );
    await cloud.forge(d.owner, phone.id, d.id(), text, phone.sign(text));
    assert.equal((await d.answer(phone, id)).ack_task_id, first.ack_task_id);
    const fresh = randomUUID();
    await cloud.forge(d.owner, phone.id, d.id(), text, phone.sign(text), fresh);
    assert.equal((await d.answer(phone, fresh)).ack_reason, "invalid_payload");
    assert.equal(d.count(), 1);

    // The Hive stopped after it saved the id and before it started the task.
    const lost = phone.payload(d.id(), read(d.project));
    d.db
      .prepare(
        "INSERT INTO seen_requests(request_id,expires_at,task_id) VALUES(?,?,?)",
      )
      .run(JSON.parse(lost).request_id, "2999-01-01T00:00:00.000Z", "none");
    d.restart();
    const row = await d.answer(phone, await phone.send(d.id(), lost));
    assert.equal(row.ack_reason, "stale");
    assert.equal(d.count(), 1);
  }),
);

test(
  "a phone stops a task and runs it again, by the same rules",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const send = async (command: object) =>
      d.answer(phone, await phone.send(d.id(), phone.payload(d.id(), command)));
    const started = await send(read(d.project, "slow work"));
    const task_id = started.ack_task_id as string;
    await until(() => d.runs.get(task_id)?.status === "RUNNING");
    const control = (action: string, id = task_id) =>
      send({ type: "task_control", task_id: id, action });
    assert.equal((await control("pause")).ack_reason, "policy_denied");
    assert.equal((await control("retry")).ack_reason, "policy_denied");
    assert.equal((await control("cancel")).status, "accepted");
    assert.equal((await d.ended(task_id)).status, "CANCELLED");
    const again = await control("retry");
    assert.equal(again.status, "accepted");
    assert.notEqual(again.ack_task_id, task_id);
    assert.equal(
      d.runs.get(again.ack_task_id)?.command.split("\n")[0],
      "slow work",
    );
    await control("cancel", again.ack_task_id);
    assert.equal(
      (await control("cancel", randomUUID())).ack_reason,
      "project_not_allowed",
    );
    // A task in a project without remote access is out of reach.
    const own = await d.runs.startAgent({
      projectId: d.project,
      agentId: "codex",
      prompt: "slow mine",
      access: "read",
      mayDelegate: false,
    });
    d.remote.setProject(d.project, false);
    assert.equal(
      (await control("cancel", own.id)).ack_reason,
      "project_not_allowed",
    );
    assert.equal(d.runs.get(own.id)?.ended_at, null);
    await d.runs.cancel(own.id);
  }),
);

test(
  "a removed phone is out at once, also without internet or from the website",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const id = await phone.send(d.id(), phone.payload(d.id(), read(d.project)));
    cloud.state.offline = true;
    assert.deepEqual((await d.remote.removePhone(phone.id)).phones, []);
    cloud.state.offline = false;
    await d.remote.poll();
    assert.equal(d.count(), 0);
    assert.ok(id);

    const second = await d.pair();
    await cloud.admin(
      "update public.device_links set revoked_at=now() where mobile_device_id=$1",
      [second.id],
    );
    const text = second.payload(d.id(), read(d.project));
    await cloud.forge(d.owner, second.id, d.id(), text, second.sign(text));
    await d.remote.poll();
    assert.deepEqual(d.remote.status().phones, []);
    assert.equal(d.count(), 0);
  }),
);

test(
  "nothing goes to the cloud without a phone, and turning a project off deletes it there",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    cloud.state.requests.length = 0;
    await d.remote.poll();
    assert.deepEqual(cloud.state.requests, []);
    const phone = await d.pair();
    const task = await d.answer(
      phone,
      await phone.send(d.id(), phone.payload(d.id(), read(d.project))),
    );
    await d.ended(task.ack_task_id);
    await d.remote.poll();
    const counts = async () =>
      (
        await cloud.admin(
          "select (select count(*)::int from public.projects where user_id=$1) p,(select count(*)::int from public.tasks where user_id=$1) t",
          [d.owner],
        )
      )[0];
    assert.deepEqual(await counts(), { p: 1, t: 1 });
    // A task that is deleted here is deleted there.
    await d.runs.remove(task.ack_task_id);
    await d.remote.poll();
    assert.deepEqual(await counts(), { p: 1, t: 0 });
    // Offline, then a restart: the wish to delete is not forgotten.
    cloud.state.offline = true;
    d.remote.setProject(d.project, false);
    await d.remote.poll();
    d.restart();
    cloud.state.offline = false;
    assert.deepEqual(await counts(), { p: 1, t: 0 });
    await d.remote.poll();
    assert.deepEqual(await counts(), { p: 0, t: 0 });
    // On again right after: the project comes back.
    d.remote.setProject(d.project, true);
    await d.remote.poll();
    assert.deepEqual(await counts(), { p: 1, t: 0 });
  }),
);

test(
  "a status that could not be sent arrives later",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const answer = await d.answer(
      phone,
      await phone.send(d.id(), phone.payload(d.id(), read(d.project))),
    );
    cloud.state.offline = true;
    await d.ended(answer.ack_task_id);
    await d.remote.poll();
    assert.equal(d.remote.status().connected, false);
    d.restart();
    cloud.state.offline = false;
    await d.remote.poll();
    const [row] = await phone.read("select status from public.tasks");
    assert.equal(row?.status, "COMPLETED");
  }),
);

test(
  "signing out ends every pairing",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const before = d.id();
    await d.account.signOut();
    assert.equal(d.remote.status().signed_in, false);
    assert.deepEqual(d.remote.status().phones, []);
    await assert.rejects(d.remote.pairStart());
    await d.signIn();
    assert.notEqual(d.id(), before);
    assert.deepEqual(d.remote.status().phones, []);
    const text = phone.payload(d.id(), read(d.project));
    await cloud.forge(d.owner, phone.id, d.id(), text, phone.sign(text));
    await d.pair("New phone");
    assert.equal(d.count(), 0);
  }),
);

test(
  "a Realtime nudge makes the runner look, and carries nothing else",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    d.remote.close();
    const sent: any[] = [];
    const socket = {
      readyState: 1,
      send: (text: string) => sent.push(JSON.parse(text)),
      close() {},
    } as any;
    let address = "";
    const remote = createRemote({
      db: d.db,
      account: d.account,
      runs: d.runs,
      connections: {
        isConnected: () => true,
        adapters: new Map([["codex", codex]]),
      },
      timers: false,
      socket: (url) => {
        address = url;
        return socket;
      },
    });
    d.remote = remote;
    remote.tick();
    socket.onopen();
    assert.match(address, /^wss:\/\/.*\/realtime\/v1\/websocket/);
    assert.ok(!address.includes(d.account.token()));
    assert.equal(sent[0].topic, `realtime:device:${d.id()}`);
    assert.equal(sent[0].payload.config.private, true);
    await remote.poll();
    await phone.send(d.id(), phone.payload(d.id(), read(d.project)));
    const nudge = (topic: string) =>
      socket.onmessage({
        data: JSON.stringify({ topic, event: "broadcast", payload: {} }),
      });
    nudge("realtime:device:other");
    socket.onmessage({ data: "not json" });
    remote.tick();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(d.count(), 0);
    nudge(`realtime:device:${d.id()}`);
    remote.tick();
    await until(() => d.count() === 1);
  }),
);

test(
  "folder paths stay on this computer",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const run = await d.runs.startAgent({
      projectId: d.project,
      agentId: "codex",
      prompt: `Fix ${d.dir}/repo/a.txt and /Users/me/x.ts and C:\\Users\\me\\y.ts now`,
      access: "read",
      mayDelegate: false,
    });
    await d.ended(run.id);
    await d.remote.poll();
    const [row] = await phone.read("select title from public.tasks");
    assert.ok(!/Users|repo|hive-remote/.test(row!.title), row!.title);
    assert.match(row!.title, /^Fix \(folder\).* now$/);
  }),
);

test(
  "a crash in the middle of sending loses no status and no deletion",
  withDesktop(async (d) => {
    d.remote.setProject(d.project, true);
    const phone = await d.pair();
    const run = await d.runs.startAgent({
      projectId: d.project,
      agentId: "codex",
      prompt: "look",
      access: "read",
      mayDelegate: false,
    });
    await d.ended(run.id);
    cloud.state.drop = (url) => url.includes("task_events");
    await d.remote.poll();
    assert.equal((await phone.read("select 1 from public.tasks")).length, 1);
    await d.runs.remove(run.id);
    cloud.state.drop = () => false;
    await d.remote.poll();
    assert.equal((await phone.read("select 1 from public.tasks")).length, 0);
  }),
);

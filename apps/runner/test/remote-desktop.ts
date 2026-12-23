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
import { Renders } from "../src/renders.ts";
import { Runs } from "../src/runs.ts";
import { gitFor } from "../src/workspaces.ts";
import type { fakeCloud } from "./fake-cloud.ts";
import { makeFakes } from "./fake-agents.ts";
import { rmTemp, temp } from "./helpers.ts";

export const until = async <T>(fn: () => Promise<T | false> | T | false) => {
  const end = Date.now() + 20_000;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) assert.fail("Timed out waiting");
    await new Promise((r) => setTimeout(r, 20));
  }
};
/** A real runner with remote control, a project and fake agents. */
export async function startDesktop(
  cloud: Awaited<ReturnType<typeof fakeCloud>>,
) {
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
  const renders = new Renders({
    db,
    dataDir: dir,
    outputRoot: join(dir, "output"),
    runs,
    connections,
    pictures: join(dir, "pictures"),
    path: async () => bins,
    env: async () => process.env as Record<string, string>,
  });
  const clock = { ahead: 0 };
  const make = () =>
    createRemote({
      db,
      account,
      runs,
      renders,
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
    renders,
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

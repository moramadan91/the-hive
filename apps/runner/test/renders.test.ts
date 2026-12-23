import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { openDatabase } from "@the-hive/database";
import { writeBin } from "./fake-agents.ts";
import {
  ask,
  hello,
  rmTemp,
  socketFor,
  start,
  stop,
  temp,
  waitExit,
} from "./helpers.ts";
import {
  lastProgress,
  parseCompositions,
  Renders,
  type Render,
} from "../src/renders.ts";
import type { RenderJob } from "../src/protocol.ts";
import { Runs } from "../src/runs.ts";

/**
 * Fake programs. What they do follows from a name: "Slow" never ends, "Broken"
 * leaves a file that ffprobe refuses, "Empty" leaves none.
 */
const fake = `
import fs from "node:fs";
import { join, dirname } from "node:path";
const [name, ...a] = process.argv.slice(2);
const hold = async () => { setInterval(() => {}, 1000); await new Promise(() => {}); };
fs.appendFileSync(join(dirname(process.argv[1]), "calls.txt"), name + " " + JSON.stringify(a) + "\\n");
if (name === "remotion") {
  if (a[0] === "compositions") {
    console.log("Bundled code   871ms\\n\\nThe following compositions are available:\\n");
    console.log("Intro    29.97   640x360        60 (2.00 sec)");
    console.log("Card             320x320        Still");
    process.exit(0);
  }
  console.log("Bundling 98%");
  console.log("Rendered 30/60, time remaining: 1s");
  if (a[1] === "Fails") process.exit(1);
  if (a[1] === "Empty") process.exit(0);
  fs.writeFileSync(a[2], a[1] === "Broken" ? "broken" : "video");
  if (a[1] === "Slow") await hold();
  console.log("Rendered 60/60\\nEncoded 60/60");
} else if (name === "ffprobe") {
  const text = fs.readFileSync(a.at(-1), "utf8");
  if (a.at(-1).includes("Checking")) await new Promise((r) => setTimeout(r, 1500));
  if (text.startsWith("broken")) process.exit(1);
  const streams = [{ codec_type: "video", width: 640, height: 360 }];
  if (text.includes("sound")) streams.push({ codec_type: "audio" });
  console.log(JSON.stringify({ streams, format: { duration: "2.0" } }));
} else if (name === "ffmpeg") {
  if (!a.includes("-frames:v")) console.log("out_time_us=1000000\\nprogress=continue");
  fs.writeFileSync(a.at(-1), a.includes("-frames:v") ? "jpeg" : "video");
} else if (name === "blender") {
  const out = a[a.indexOf("--render-output") + 1];
  const file = (n) => out.replace("#######", String(n).padStart(7, "0")) + ".png";
  console.log("HIVE_SCENE 1 3 24.0");
  const one = a.indexOf("--render-frame");
  const last = a.some((x) => x.includes("short.blend")) ? 2 : 3;
  for (let n = 1; n <= last; n++) {
    if (one > 0 && n > 1) break;
    fs.writeFileSync(file(one > 0 ? a[one + 1] : n), "png");
    console.log("00:01.128  render           | Saved: '" + file(n) + "'");
  }
}
`;
const programs = ["ffmpeg", "ffprobe", "blender"];

async function world() {
  const data = temp("hive-render-data-");
  const bins = temp("hive-render-bins-");
  const repo = temp("hive-render-repo-");
  const script = join(bins, "fake.mjs");
  writeFileSync(script, fake);
  const local = join(repo, "node_modules", ".bin");
  mkdirSync(local, { recursive: true });
  for (const name of programs) writeBin(bins, name, script, name);
  writeBin(local, "remotion", script, "remotion");
  const socket = socketFor(data);
  let child: Awaited<ReturnType<typeof start>>;
  let token = "";
  const boot = async () => {
    child = await start(data, socket, ["--agent-path", bins]);
    token = readFileSync(join(data, "runner.token"), "utf8");
  };
  await boot();
  const call = async (method: string, fields: object = {}) =>
    (
      await ask(socket, [hello(token), { method, id: method, ...fields }])
    )[1] as any;
  const ok = async (method: string, fields: object = {}) => {
    const reply = await call(method, fields);
    assert.equal(reply.error, undefined, JSON.stringify(reply.error));
    return reply.result as any;
  };
  const close = async () => {
    await call("shutdown").catch(() => {});
    await Promise.race([
      waitExit(child),
      new Promise((done) => setTimeout(done, 8000)),
    ]);
    await stop(child);
  };
  const projectId = (await ok("projects.add", { path: repo })).id as string;
  const until = async (id: string, check: (r: Render) => boolean) => {
    const end = Date.now() + 20_000;
    for (;;) {
      const one = ((await ok("renders.list")) as Render[]).find(
        (x) => x.id === id,
      )!;
      if (check(one)) return one;
      if (Date.now() > end) assert.fail(`Timed out: ${JSON.stringify(one)}`);
      await new Promise((done) => setTimeout(done, 30));
    }
  };
  const render = (job: object) =>
    ok("renders.start", { projectId, job }) as Promise<Render>;
  const remotion = (composition: string) =>
    render({ kind: "remotion", composition, format: "mp4" });
  return {
    ...{ data, bins, repo, projectId, call, ok, until, render, remotion },
    over: (id: string) => until(id, (x) => !!x.ended_at),
    calls: () => readFileSync(join(bins, "calls.txt"), "utf8"),
    output: () => {
      const folder = join(data, "output");
      return existsSync(folder)
        ? (readdirSync(folder, { recursive: true }) as string[])
            .filter((x) => /\.\w+$/.test(x))
            .map((x) => x.split(/[\\/]/).at(-1)!)
            .sort()
        : [];
    },
    restart: async () => {
      await close();
      await boot();
    },
    end: async () => {
      await close();
      for (const x of [data, bins, repo]) rmTemp(x);
    },
  };
}

test("reads what Remotion prints", () => {
  assert.deepEqual(
    parseCompositions(
      "Bundled code  ━━ 871ms\n\nThe following compositions are available:\n\nIntro    30      640x360        60 (2.00 sec)\nCard             320x320        Still\n",
    ),
    [
      {
        id: "Intro",
        fps: 30,
        width: 640,
        height: 360,
        still: false,
        frames: 60,
      },
      {
        id: "Card",
        fps: null,
        width: 320,
        height: 320,
        still: true,
        frames: null,
      },
    ],
  );
  assert.equal(lastProgress("Rendered 3/60\nRendered 30/60, 2s"), 0.5);
  assert.equal(lastProgress("frame 40%"), 0.4);
  assert.equal(lastProgress("on 12/23/2026 at /a/1/2/b"), null);
  assert.equal(lastProgress("9/0"), null);
});

test("a render is done only with a file that was read back", async () => {
  const w = await world();
  try {
    const tools = await w.ok("renders.tools", { projectId: w.projectId });
    assert.deepEqual(tools, { ffmpeg: true, blender: true, remotion: true });
    const look = (refresh = false) =>
      w.ok("renders.compositions", { projectId: w.projectId, refresh });
    assert.equal((await look()).state, "loading");
    let found = await look();
    for (let n = 0; found.state === "loading" && n < 200; n++) {
      await new Promise((done) => setTimeout(done, 30));
      found = await look();
    }
    assert.deepEqual(
      found.list.map((x: { id: string }) => x.id),
      ["Intro", "Card"],
    );

    const done = await w.over((await w.remotion("Intro")).id);
    assert.equal(done.status, "COMPLETED", JSON.stringify(done));
    assert.equal(done.file, "Intro.mp4");
    assert.deepEqual(
      [done.progress, done.checked, done.width, done.height, done.duration_ms],
      [100, true, 640, 360, 2000],
    );
    const picture = await w.ok("renders.picture", { renderId: done.id });
    assert.equal(Buffer.from(picture.jpeg, "base64").toString(), "jpeg");
    const { path } = await w.ok("renders.file", { renderId: done.id });
    assert.equal(readFileSync(path, "utf8"), "video");
    // It is a render, not a task.
    assert.deepEqual(await w.ok("runs.list"), []);

    const again = await w.ok("renders.again", { renderId: done.id });
    assert.equal((await w.over(again.id)).file, "Intro 2.mp4");
    await w.ok("renders.remove", { renderId: done.id });
    assert.equal(existsSync(join(w.data, "renders", `${done.id}.jpg`)), false);
    assert.deepEqual(w.output(), ["Intro 2.mp4", "Intro.mp4"]);

    for (const [name, problem] of [
      ["Broken", "bad_output"],
      ["Empty", "no_output"],
      ["Fails", null],
    ] as const) {
      const bad = await w.over((await w.remotion(name)).id);
      assert.deepEqual([bad.status, bad.problem], ["FAILED", problem]);
      assert.equal(bad.file, null);
    }
    assert.deepEqual(w.output(), ["Intro 2.mp4", "Intro.mp4"]);
  } finally {
    await w.end();
  }
});

test("without FFmpeg a result is saved and marked as not checked", async () => {
  // Made here and not in a real runner, which would find a real FFmpeg.
  const dir = temp("hive-render-none-");
  const db = openDatabase(join(dir, "db.sqlite"));
  try {
    const repo = join(dir, "repo");
    const local = join(repo, "node_modules", ".bin");
    mkdirSync(local, { recursive: true });
    writeFileSync(join(dir, "fake.mjs"), fake);
    writeBin(local, "remotion", join(dir, "fake.mjs"), "remotion");
    const projectId = randomUUID();
    db.prepare("INSERT INTO projects(id,name,root_path) VALUES(?,?,?)").run(
      projectId,
      "Shop",
      repo,
    );
    const env = async () => process.env as Record<string, string>;
    const runs = new Runs({
      db,
      dataDir: dir,
      worktreeRoot: join(dir, "worktrees"),
      env,
      git: async () => null,
      connections: { invocation: async () => assert.fail() } as never,
    });
    const renders = new Renders({
      db,
      dataDir: dir,
      outputRoot: join(dir, "output"),
      runs,
      connections: { isConnected: () => false },
      pictures: join(dir, "pictures"),
      path: async () => dir,
      env,
    });
    const over = async (job: RenderJob) => {
      const { id } = await renders.start(projectId, job);
      for (let n = 0; n < 600; n++) {
        const one = renders.list().find((x) => x.id === id)!;
        if (one.ended_at) return one;
        await new Promise((done) => setTimeout(done, 30));
      }
      return assert.fail("Timed out");
    };
    const done = await over({
      kind: "remotion",
      composition: "Broken",
      format: "mp4",
    });
    assert.deepEqual([done.status, done.checked], ["COMPLETED", false]);
    const file = join(repo, "in.mov");
    writeFileSync(file, "video");
    const no = await over({ kind: "convert", file, to: "gif" });
    assert.deepEqual([no.status, no.problem], ["FAILED", "missing_program"]);
  } finally {
    db.close();
    rmTemp(dir);
  }
});

test("renders wait for each other, and a stopped one leaves no file", async () => {
  const w = await world();
  try {
    const slow = await w.remotion("Slow");
    const second = await w.remotion("Intro");
    const third = await w.remotion("Card");
    await w.until(slow.id, (x) => x.progress === 45);
    while (!w.output().length)
      await new Promise((done) => setTimeout(done, 20));
    const list = (await w.ok("renders.list")) as Render[];
    assert.deepEqual(list.map((x) => x.status).sort(), [
      "QUEUED",
      "QUEUED",
      "RUNNING",
    ]);
    assert.equal(
      (await w.call("renders.remove", { renderId: slow.id })).error.code,
      "RUN_ACTIVE",
    );
    // Tasks do not wait for a render.
    const task = await w.ok("runs.start", {
      projectId: w.projectId,
      command: "echo hi",
      isolated: false,
    });
    for (let n = 0; n < 300; n++) {
      const row = (await w.ok("runs.list")).find((x: any) => x.id === task.id);
      if (row.status === "COMPLETED") break;
      assert.ok(n < 299, "The task waited for the render");
      await new Promise((done) => setTimeout(done, 30));
    }
    await w.ok("renders.cancel", { renderId: third.id });
    await w.ok("renders.cancel", { renderId: slow.id });
    assert.equal((await w.over(slow.id)).status, "CANCELLED");
    assert.equal((await w.over(second.id)).status, "COMPLETED");
    assert.equal((await w.over(third.id)).status, "CANCELLED");
    assert.deepEqual(w.output(), ["Intro.mp4"]);

    // Stopped after the program ended, while its file is checked.
    const late = await w.remotion("Checking");
    await w.until(late.id, (x) => x.progress === 99);
    await w.ok("renders.cancel", { renderId: late.id });
    const stopped = await w.over(late.id);
    assert.deepEqual([stopped.status, stopped.file], ["CANCELLED", null]);
    assert.deepEqual(w.output(), ["Intro.mp4"]);

    const open = await w.remotion("Slow");
    await w.until(open.id, (x) => x.progress === 45);
    await w.restart();
    const after = await w.over(open.id);
    assert.deepEqual(
      [after.status, after.reason],
      ["BLOCKED", "device_restarted"],
    );
  } finally {
    await w.end();
  }
});

test("an own command must write its file inside the project", async () => {
  const w = await world();
  try {
    const node = (code: string) => `node -e "${code}"`;
    const run = (output: string, code: string) => ({
      kind: "command",
      command: node(code),
      output,
    });
    for (const output of ["../out.mp4", join(w.data, "out.mp4"), "run.sh"]) {
      const reply = await w.call("renders.start", {
        projectId: w.projectId,
        job: run(output, "0"),
      });
      assert.ok(reply.error, output);
    }
    const write = "require('fs').writeFileSync('film.mp4','video')";
    const good = await w.over((await w.render(run("film.mp4", write))).id);
    assert.equal(good.status, "COMPLETED", JSON.stringify(good));
    const { utimesSync } = await import("node:fs");
    utimesSync(join(w.repo, "film.mp4"), 1000, 1000);
    const old = await w.over((await w.render(run("film.mp4", "0"))).id);
    assert.deepEqual([old.status, old.problem], ["FAILED", "no_output"]);
    // The file belongs to the project, so a failure does not delete it.
    assert.equal(existsSync(join(w.repo, "film.mp4")), true);
  } finally {
    await w.end();
  }
});

test("converts a file and refuses one without sound", async () => {
  const w = await world();
  try {
    const file = join(w.repo, "in.mov");
    writeFileSync(file, "video");
    const job = (to: string) => ({ kind: "convert", file, to });
    const small = await w.over((await w.render(job("small"))).id);
    assert.deepEqual([small.status, small.file], ["COMPLETED", "in.mp4"]);
    const mute = await w.over((await w.render(job("sound"))).id);
    assert.deepEqual([mute.status, mute.problem], ["FAILED", "no_output"]);
    writeFileSync(file, "video sound");
    const sound = await w.over((await w.render(job("sound"))).id);
    assert.equal(sound.file, "in.m4a");
    const gone = await w.call("renders.start", {
      projectId: w.projectId,
      job: { ...job("gif"), file: join(w.repo, "none.mov") },
    });
    assert.equal(gone.error.code, "INVALID_PATH");
  } finally {
    await w.end();
  }
});

test(
  "Blender makes pictures and FFmpeg joins them",
  // The fake is a .cmd file there, and those refuse the quotes in Python code.
  { skip: process.platform === "win32" },
  async () => {
    const w = await world();
    try {
      const file = join(w.repo, "cube.blend");
      writeFileSync(file, "");
      writeFileSync(join(w.repo, "short.blend"), "");
      const film = await w.over(
        (await w.render({ kind: "blender", file, frame: null })).id,
      );
      assert.deepEqual([film.status, film.file], ["COMPLETED", "cube.mp4"]);
      assert.match(w.calls(), /blender \["--background","--disable-autoexec"/);
      assert.match(w.calls(), /"-framerate","24","-start_number","1"/);
      const still = await w.over(
        (await w.render({ kind: "blender", file, frame: 7 })).id,
      );
      assert.equal(still.file, "cube frame 7.png");
      const short = await w.over(
        (
          await w.render({
            kind: "blender",
            file: join(w.repo, "short.blend"),
            frame: null,
          })
        ).id,
      );
      assert.deepEqual([short.status, short.problem], ["FAILED", "no_output"]);
      // Two of three pictures were made, and pictures are 90% of the work.
      assert.equal(Math.round(short.progress), 60);
      assert.deepEqual(readdirSync(join(w.data, "frames")), []);
    } finally {
      await w.end();
    }
  },
);

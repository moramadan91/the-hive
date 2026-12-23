import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { openDatabase } from "@the-hive/database";
import { writeBin } from "./fake-agents.ts";
import { rmTemp, temp } from "./helpers.ts";
import { pictureInfo, smallModel } from "../src/images.ts";
import { Renders } from "../src/renders.ts";
import { RenderJob } from "../src/protocol.ts";
import { Runs } from "../src/runs.ts";

const png = Buffer.concat([
  Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"),
  Buffer.from([0, 0, 2, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0, 0, 0, 0, 0]),
  Buffer.from("0000000049454e44ae426082", "hex"),
]);
const jpeg = Buffer.concat([
  Buffer.from("ffd8ffe00004000affc0000b08036004800101110000", "hex"),
  Buffer.from("ffda0002112233ffd9", "hex"),
]);

/** What it does follows from the person's words. */
const fake = (pictures: string) => `
import fs from "node:fs";
import { join, dirname } from "node:path";
const a = process.argv.slice(2);
if (a[0] === "models") { console.log("big-high   Big\\nbig-low   Big (Low)"); process.exit(0); }
const content = JSON.parse(fs.readFileSync(0, "utf8")).message.content;
fs.writeFileSync(join(dirname(process.argv[1]), "call.json"), JSON.stringify({ a, content, files: fs.readdirSync(".") }));
const id = "bd58c3b7-50eb-4bd8-8daa-6217cdc9257a";
const say = (event, x) => console.log(JSON.stringify({ event, [event]: x }));
console.log(JSON.stringify({ event: "init", conversation_id: id, init: {} }));
const folder = join(${JSON.stringify(pictures)}, id);
fs.rmSync(folder, { recursive: true, force: true });
fs.mkdirSync(folder, { recursive: true });
if (content.includes("too many")) say("result", { status: "SUCCESS", response: "429 RESOURCE_EXHAUSTED: quota" });
else if (content.includes("refused")) say("result", { status: "SUCCESS", response: "I cannot draw this." });
else if (content.includes("forever")) { fs.writeFileSync(join(folder, "a.png"), ""); setInterval(() => {}, 1000); }
else {
  fs.writeFileSync(join(folder, "cup_1.png"), content.includes("half") ? "half" : Buffer.from("${png.toString("hex")}", "hex"));
  say("result", { status: "SUCCESS", response: "Done." });
}
`;

test("reads the size of whole pictures only", () => {
  assert.deepEqual(pictureInfo(png), {
    extension: "png",
    width: 512,
    height: 256,
  });
  assert.deepEqual(pictureInfo(jpeg), {
    extension: "jpg",
    width: 1152,
    height: 864,
  });
  for (const broken of [
    png.subarray(0, -6),
    jpeg.subarray(0, -2),
    Buffer.alloc(0),
    Buffer.from("text"),
  ])
    assert.equal(pictureInfo(broken), null);
  assert.equal(smallModel("big-high   Big\nbig-low   Big (Low)\n"), "big-low");
  assert.equal(smallModel(null), null);
});

test("a picture's words are checked", () => {
  const job = (x: object) => RenderJob.safeParse({ kind: "image", ...x });
  assert.ok(job({ prompt: " a cup " }).success);
  assert.ok(!job({ prompt: "  " }).success);
  assert.ok(!job({ prompt: "a", picture: "/etc/passwd" }).success);
  assert.ok(!job({ prompt: "a", of: "../x" }).success);
});

test(
  "Antigravity makes and changes pictures",
  // The fake is a .cmd file there, which cannot take quotes. The real one is an .exe.
  { skip: process.platform === "win32" },
  async () => {
    const dir = temp("hive-image-");
    const repo = join(dir, "shop");
    const pictures = join(dir, "pictures");
    // The same folder as "images" on a Mac.
    mkdirSync(join(repo, "Images"), { recursive: true });
    const script = join(dir, "fake.mjs");
    writeFileSync(script, fake(pictures));
    writeBin(dir, "agy", script);
    const db = openDatabase(join(dir, "hive.db"));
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
    let connected = false;
    const images = new Renders({
      ...{ db, dataDir: dir, runs, pictures, env },
      outputRoot: join(dir, "output"),
      connections: { isConnected: () => connected },
      path: async () => dir,
    });
    const make = (prompt: string, more: object = {}) =>
      images.start(
        projectId,
        RenderJob.parse({ kind: "image", prompt, ...more }),
      );
    const find = (id: string) => images.list(true).find((x) => x.id === id)!;
    const over = async (id: string) => {
      for (let n = 0; n < 600; n++) {
        if (find(id).ended_at) return find(id);
        await new Promise((done) => setTimeout(done, 20));
      }
      return assert.fail("Timed out");
    };
    const seen = () => JSON.parse(readFileSync(join(dir, "call.json"), "utf8"));
    try {
      await assert.rejects(make("a cup"), { code: "NOT_CONNECTED" });
      connected = true;

      const cup = await over((await make("a red cup: big")).id);
      assert.deepEqual(
        [cup.status, cup.file, cup.width, cup.height, cup.checked],
        ["COMPLETED", "a red cup big.png", 512, 256, true],
      );
      assert.deepEqual(readFileSync(join(repo, "images", cup.file!)), png);
      assert.deepEqual(images.list(), [], "not among the renders");
      const { a, content, files } = seen();
      assert.deepEqual(files, [], "the agent sees no project");
      assert.equal(a[a.indexOf("--model") + 1], "big-low");
      assert.match(a[a.indexOf("--settings") + 1], /command\(\*\)/);
      assert.ok(!a.includes("--dangerously-skip-permissions"));
      assert.match(content, /\na red cup: big$/);

      // The same words again never replace the first picture.
      const twin = await over((await images.again(cup.id)).id);
      assert.equal(twin.file, "a red cup big 2.png");

      const long = await over(
        (
          await make(
            "a clean friendly robot head, glossy white, transparent glass",
          )
        ).id,
      );
      assert.equal(long.file, "a clean friendly robot head, glossy white.png");

      const blue = await over((await make("make it blue", { of: cup.id })).id);
      assert.equal(blue.status, "COMPLETED");
      assert.deepEqual(seen().files, ["picture.png"]);
      assert.match(seen().content, /Start from the picture picture\.png/);

      for (const [words, problem] of [
        ["too many", "limit"],
        ["refused", "no_output"],
        ["half", "bad_output"],
      ] as const) {
        const lost = await over((await make(words)).id);
        assert.deepEqual(
          [lost.status, lost.problem, lost.file],
          ["FAILED", problem, null],
        );
      }
      assert.match(images.list(true)[1]!.summary!, /cannot draw this/);

      const slow = await make("forever");
      while (find(slow.id).status !== "RUNNING")
        await new Promise((done) => setTimeout(done, 20));
      await images.cancel(slow.id);
      assert.equal((await over(slow.id)).status, "CANCELLED");
      assert.equal(readdirSync(join(repo, "images")).length, 4);
      assert.deepEqual(readdirSync(join(dir, "frames")), []);

      // A link must not lead the picture out of the project.
      const other = join(dir, "other");
      mkdirSync(other);
      const linked = randomUUID();
      const root = join(dir, "linked");
      mkdirSync(root);
      symlinkSync(other, join(root, "images"));
      db.prepare("INSERT INTO projects(id,name,root_path) VALUES(?,?,?)").run(
        linked,
        "Linked",
        root,
      );
      const out = await images.start(
        linked,
        RenderJob.parse({ kind: "image", prompt: "a cup" }),
      );
      assert.equal((await over(out.id)).status, "FAILED");
      assert.deepEqual(readdirSync(other), []);
      images.remove(cup.id);
      assert.ok(existsSync(join(repo, "images", cup.file!)), "the file stays");
    } finally {
      await runs.shutdown();
      db.close();
      rmTemp(dir);
    }
  },
);

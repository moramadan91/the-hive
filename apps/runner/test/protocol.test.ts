import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  ask,
  collectUntilClose,
  hello,
  rawConnect,
  readLine,
  start,
  stop,
  temp,
  waitClose,
} from "./helpers.ts";

async function setup() {
  const dir = temp();
  const socket = join(dir, "s.sock");
  const child = await start(dir, socket);
  const token = readFileSync(join(dir, "runner.token"), "utf8");
  return { dir, socket, child, token };
}

test("malformed JSON returns INVALID_JSON and closes", async () => {
  const { dir, socket, child } = await setup();
  let c: ChildProcess | undefined = child;
  let client;
  try {
    client = await rawConnect(socket);
    const done = collectUntilClose(client);
    client.write("{not json\n");
    const lines = await done;
    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.id, null);
    assert.equal((lines[0]?.error as { code: string }).code, "INVALID_JSON");
    client = undefined;
  } finally {
    client?.destroy();
    if (c) await stop(c);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("unknown method returns INVALID_REQUEST", async () => {
  const { dir, socket, child, token } = await setup();
  let c: ChildProcess | undefined = child;
  try {
    const res = await ask(socket, [hello(token), { method: "nope", id: "u" }]);
    assert.equal(res[1]?.id, "u");
    assert.equal((res[1]?.error as { code: string }).code, "INVALID_REQUEST");
  } finally {
    if (c) await stop(c);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("unknown key returns INVALID_REQUEST", async () => {
  const { dir, socket, child, token } = await setup();
  let c: ChildProcess | undefined = child;
  try {
    const res = await ask(socket, [
      hello(token),
      { method: "ping", id: "p", extra: 1 },
    ]);
    assert.equal(res[1]?.id, "p");
    assert.equal((res[1]?.error as { code: string }).code, "INVALID_REQUEST");
  } finally {
    if (c) await stop(c);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("oversized frame over 1 MB is refused and connection closed", async () => {
  const { dir, socket, child, token } = await setup();
  let c: ChildProcess | undefined = child;
  let client;
  try {
    client = await rawConnect(socket);
    client.write(`${JSON.stringify(hello(token))}\n`);
    const first = await readLine(client);
    assert.equal(first.id, "h");
    // Send >1 MB without a newline, in chunks.
    const chunk = Buffer.alloc(64 * 1024, "a");
    for (let i = 0; i < 20 && !client.destroyed; i++) client.write(chunk);
    await waitClose(client);
    assert.ok(client.destroyed);
    client = undefined;
  } finally {
    client?.destroy();
    if (c) await stop(c);
    rmSync(dir, { recursive: true, force: true });
  }
});

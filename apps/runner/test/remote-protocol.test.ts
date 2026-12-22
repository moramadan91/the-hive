import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ask, hello, rmTemp, socketFor, start, stop, temp } from "./helpers.ts";

test("the desktop reaches the remote settings through the real runner", async () => {
  const dir = temp();
  const repo = temp("hive-remote-project-");
  const child = await start(dir);
  try {
    const token = readFileSync(join(dir, "runner.token"), "utf8");
    const call = async (method: string, fields = {}) =>
      (
        await ask(socketFor(dir), [
          hello(token),
          { method, id: method, ...fields },
        ])
      )[1] as any;
    const first = (await call("remote.status")).result;
    assert.equal(first.signed_in, false);
    assert.equal(first.policy, "read_only");
    assert.deepEqual(first.phones, []);
    assert.equal((await call("remote.pair_start")).error.code, "SIGNED_OUT");
    const project = (await call("projects.add", { path: repo })).result.id;
    await call("remote.set_policy", { policy: "standard" });
    const next = (
      await call("remote.set_project", { projectId: project, enabled: true })
    ).result;
    assert.equal(next.policy, "standard");
    assert.equal(next.projects[0].enabled, true);
    // The general settings call cannot change what phones may do.
    assert.equal(
      (await call("settings.set", { remote_policy: "standard" })).error.code,
      "INVALID_REQUEST",
    );
  } finally {
    await stop(child);
    rmTemp(dir);
    rmTemp(repo);
  }
});

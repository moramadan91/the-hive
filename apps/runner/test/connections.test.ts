import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ask, hello, socketFor, start, stop } from "./helpers.ts";

test("connection lifecycle, sign-in terminal, test stdin, and unsupported agents", async () => {
  const data = mkdtempSync(join(tmpdir(), "hive-connect-"));
  const bins = mkdtempSync(join(tmpdir(), "hive-agent-path-"));
  const state = join(bins, "signed-in");
  const script = join(bins, "fake.mjs");
  let child: Awaited<ReturnType<typeof start>> | undefined;
  try {
    writeFileSync(
      script,
      `import fs from 'node:fs'; const a=process.argv.slice(2); if(a[0]==='--version'){console.log('1.2.3');process.exit(0)} if(a[0]==='login'&&a[1]==='status'){process.exit(fs.existsSync(${JSON.stringify(state)})?0:1)} if(a[0]==='login'){fs.writeFileSync(${JSON.stringify(state)},'yes');console.log('sign in');setInterval(()=>{},1000)} if(a[0]==='usage'){process.exit(0)} if(a.includes('--list-models')){console.log('muse: note\\nmuse-new-9.9');process.exit(0)} if(a[0]==='exec'){const i=a.indexOf('--prompt-file');if(i>0){fs.writeFileSync(${JSON.stringify(join(bins, "muse.json"))},JSON.stringify({a,p:fs.readFileSync(a[i+1],'utf8')}));console.log(JSON.stringify({payload_type:'run.terminal.completed',payload:{terminal:'completed',text:'Muse ready.'}}));process.exit(0)} let p='';for await(const c of process.stdin)p+=c;fs.writeFileSync(${JSON.stringify(join(bins, "record.json"))},JSON.stringify({a,p}));console.log(fs.existsSync(${JSON.stringify(join(bins, "failure"))})?JSON.stringify({type:'turn.failed',error:{message:'fake failure'}}):JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'Ready.'}}));process.exit(0)} process.exit(2);`,
    );
    const ext = process.platform === "win32" ? ".cmd" : "";
    for (const name of ["codex", "claude", "muse"]) {
      const bin = join(bins, name + ext);
      writeFileSync(
        bin,
        process.platform === "win32"
          ? `@"${process.execPath}" "${script}" %*\r\n`
          : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`,
      );
      if (process.platform !== "win32") chmodSync(bin, 0o755);
    }
    const socket = socketFor(data);
    child = await start(data, socket, ["--agent-path", bins]);
    const token = readFileSync(join(data, "runner.token"), "utf8");
    const call = async (method: string, fields: Record<string, unknown> = {}) =>
      (
        await ask(socket, [hello(token), { method, id: method, ...fields }])
      )[1]!;
    let listed = (await call("agents.list", { rescan: true })).result as Array<
      Record<string, unknown>
    >;
    assert.equal(listed.find((x) => x.id === "codex")?.state, "not_connected");
    assert.equal(
      (
        (await call("agents.connect", { agentId: "codex", acknowledged: true }))
          .error as { code: string }
      ).code,
      "SIGNED_OUT",
    );
    assert.equal(
      (
        (
          await call("agents.connect", {
            agentId: "codex",
            acknowledged: false,
          })
        ).error as { code: string }
      ).code,
      "ACK_REQUIRED",
    );
    const opened = await call("agents.sign_in", {
      agentId: "codex",
      cols: 80,
      rows: 24,
    });
    assert.ok((opened.result as { id: string }).id);
    assert.equal(((await call("terminal.list")).result as unknown[]).length, 0);
    const terminalId = (opened.result as { id: string }).id;
    for (let n = 0; n < 250 && !existsSync(state); n++)
      await new Promise((r) => setTimeout(r, 20));
    await call("terminal.close", { terminalId });
    assert.equal(
      (
        (await call("agents.check", { agentId: "codex" })).result as {
          signed_in: boolean;
        }
      ).signed_in,
      true,
    );
    const tested = (await call("agents.test", { agentId: "codex" })).result as {
      testId: string;
    };
    let result = (await call("agents.test_result", { testId: tested.testId }))
      .result as { done: boolean; ok: boolean; text: string };
    for (let n = 0; n < 100 && !result.done; n++) {
      await new Promise((r) => setTimeout(r, 20));
      result = (await call("agents.test_result", { testId: tested.testId }))
        .result as typeof result;
    }
    assert.equal(result.ok, true);
    assert.equal(result.text, "Ready.");
    const recorded = JSON.parse(
      readFileSync(join(bins, "record.json"), "utf8"),
    ) as { a: string[]; p: string };
    assert.equal(
      recorded.p,
      "Reply with one short sentence that says you are ready.",
    );
    assert.equal(recorded.a.includes(recorded.p), false);
    writeFileSync(join(bins, "failure"), "yes");
    const failedId = (
      (await call("agents.test", { agentId: "codex" })).result as {
        testId: string;
      }
    ).testId;
    let failed = (await call("agents.test_result", { testId: failedId }))
      .result as { done: boolean; ok: boolean; failure: string | null };
    for (let n = 0; n < 100 && !failed.done; n++) {
      await new Promise((r) => setTimeout(r, 20));
      failed = (await call("agents.test_result", { testId: failedId }))
        .result as typeof failed;
    }
    assert.equal(failed.ok, false);
    assert.equal(failed.failure, "other");
    assert.ok(
      (await call("agents.connect", { agentId: "codex", acknowledged: true }))
        .result,
    );
    listed = (await call("agents.list", { rescan: false })).result as Array<
      Record<string, unknown>
    >;
    assert.equal(listed.find((x) => x.id === "codex")?.state, "connected");
    await call("agents.disconnect", { agentId: "codex" });
    assert.equal(existsSync(state), true);
    listed = (await call("agents.list", { rescan: false })).result as Array<
      Record<string, unknown>
    >;
    assert.deepEqual(
      listed.map((x) => x.id),
      ["claude", "codex", "muse", "agy"],
    );
    // Muse Code reads its prompt from a private file that does not stay behind,
    // and says itself which models it has.
    assert.ok(
      (await call("agents.connect", { agentId: "muse", acknowledged: true }))
        .result,
    );
    const museTest = (await call("agents.test", { agentId: "muse" }))
      .result as { testId: string };
    let muse = { done: false, ok: false, text: "" };
    for (let n = 0; n < 250 && !muse.done; n++) {
      await new Promise((r) => setTimeout(r, 20));
      muse = (await call("agents.test_result", museTest)).result as typeof muse;
    }
    assert.deepEqual([muse.ok, muse.text], [true, "Muse ready."]);
    const museRun = JSON.parse(
      readFileSync(join(bins, "muse.json"), "utf8"),
    ) as { a: string[]; p: string };
    assert.match(museRun.p, /says you are ready/);
    assert.equal(museRun.a.includes(museRun.p), false);
    assert.equal(
      existsSync(museRun.a[museRun.a.indexOf("--prompt-file") + 1]!),
      false,
    );
    listed = (await call("agents.list", { rescan: false })).result as Array<
      Record<string, unknown>
    >;
    assert.deepEqual(listed.find((x) => x.id === "muse")?.models, [
      { id: "muse-new-9.9", name: "Muse New 9.9" },
    ]);
  } finally {
    await stop(child);
    rmSync(data, { recursive: true, force: true });
    rmSync(bins, { recursive: true, force: true });
  }
});

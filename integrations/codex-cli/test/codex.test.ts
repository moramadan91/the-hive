import assert from "node:assert/strict";
import { test } from "node:test";
import { codex } from "../src/index.ts";

const line = (value: unknown) => codex.parseLine(JSON.stringify(value));
const request = { prompt: "secret task", cwd: "/tmp/w", mcp_config: null };

test("reads the events of a real run", () => {
  assert.deepEqual(line({ type: "turn.started" }), []);
  assert.deepEqual(
    line({
      type: "item.completed",
      item: { type: "agent_message", text: "Hi" },
    }),
    [{ type: "message", text: "Hi" }],
  );
  const command = {
    type: "command_execution",
    command: "cat a.txt",
    exit_code: 0,
  };
  assert.deepEqual(line({ type: "item.started", item: command }), []);
  assert.deepEqual(line({ type: "item.completed", item: command }), [
    { type: "command", text: "cat a.txt", exit_code: 0 },
  ]);
  assert.deepEqual(
    line({
      type: "item.completed",
      item: { type: "file_change", changes: [{ path: "a.txt" }] },
    }),
    [{ type: "file", path: "a.txt" }],
  );
  assert.deepEqual(
    line({
      type: "turn.completed",
      usage: { input_tokens: 5, output_tokens: 2 },
    }),
    [{ type: "usage", input_tokens: 5, output_tokens: 2 }],
  );
});
test("broken lines give nothing", () => {
  for (const x of ["", "nope", "null", "[]", '{"type":"item.completed"}'])
    assert.deepEqual(codex.parseLine(x), []);
});
test("names the kind of failure", () => {
  const reason = (message: string) => {
    const [x] = line({ type: "turn.failed", error: { message } });
    return x?.type === "failed" && x.reason;
  };
  assert.equal(reason("You've hit your usage limit"), "limit_reached");
  assert.equal(reason("401 Unauthorized"), "signed_out");
  assert.equal(reason("stream disconnected before completion"), "network");
  assert.equal(reason("strange"), "other");
});
test("keeps the sandbox, and the task out of the arguments", () => {
  for (const [access, sandbox] of [
    ["read", "read-only"],
    ["edit", "workspace-write"],
  ] as const) {
    const { args, stdin } = codex.buildInvocation({ ...request, access });
    assert.equal(args[args.indexOf("-s") + 1], sandbox);
    assert.ok(!args.join(" ").includes(request.prompt));
    assert.equal(stdin, request.prompt);
  }
});

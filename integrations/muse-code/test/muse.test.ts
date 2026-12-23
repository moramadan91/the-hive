import assert from "node:assert/strict";
import { test } from "node:test";
import { muse } from "../src/index.ts";

const line = (payload_type: string, payload: unknown) =>
  muse.parseLine(JSON.stringify({ payload_type, payload }));

test("reads the events of a real run", () => {
  assert.deepEqual(line("run.output.delta", { text: "Hi" }), []);
  assert.deepEqual(
    line("tool.result", {
      text: "wrote 4 bytes",
      edit_facts: { tool_name: "write_file", path: "b.txt", added: 1 },
      correlation_facts: { tool_name: "write_file", outcome: "success" },
    }),
    [{ type: "file", path: "b.txt" }],
  );
  assert.deepEqual(
    line("tool.result", {
      text: "tool failed: path escapes workspace",
      correlation_facts: { tool_name: "write_file", outcome: "failure" },
    }),
    [{ type: "denied", name: "write_file" }],
  );
  assert.deepEqual(
    line("run.usage", { models: [{ input_tokens: 9, output_tokens: 2 }] }),
    [{ type: "usage", input_tokens: 9, output_tokens: 2 }],
  );
  assert.deepEqual(
    line("run.terminal.completed", {
      terminal: "completed",
      text: "Done.",
      reason: null,
    }),
    [{ type: "result", text: "Done." }],
  );
  const [bad] = line("run.terminal.failed", {
    terminal: "failed",
    reason: "usage limit reached",
  });
  assert.equal(bad?.type === "failed" && bad.reason, "limit_reached");
});
test("broken lines give nothing", () => {
  for (const x of ["", "nope", "null", "[]", '{"payload_type":"tool.result"}'])
    assert.deepEqual(muse.parseLine(x), []);
});
test("reads only, unless the task may edit, and never runs commands", () => {
  const request = {
    prompt: "secret task",
    cwd: "/tmp/w",
    mcp_config: null,
    prompt_file: "/tmp/p.txt",
  };
  const read = muse.buildInvocation({ ...request, access: "read" });
  const edit = muse.buildInvocation({
    ...request,
    access: "edit",
    model: "muse-ember-1.1",
    effort: "low",
  });
  assert.ok(read.args.includes("--disable-write"));
  assert.ok(!edit.args.includes("--disable-write"));
  for (const { args } of [read, edit]) {
    assert.ok(args.includes("--disable-shell"));
    assert.ok(!args.some((x) => /secret|yolo|trust|disable-(a|sand)/.test(x)));
    assert.equal(args[args.indexOf("--prompt-file") + 1], "/tmp/p.txt");
  }
  assert.equal(edit.args[edit.args.indexOf("--model") + 1], "muse-ember-1.1");
});
test("reads the plan's limits, on one line or many", () => {
  assert.deepEqual(muse.limits!.args, ["usage", "--json"]);
  assert.equal(muse.limits!.stdin, "");
  assert.equal(muse.limits!.source, "muse usage");
  const answer = {
    schemaVersion: 1,
    allowance: {
      tier: "Muse Code Everyday Usage",
      window: { usedPercent: 0, resetsAtMs: 1798042499000 },
      weekly: { usedPercent: 22, resetsAtMs: 1798416000000 },
      asOfMs: 1798030386741,
    },
  };
  const expected = {
    plan: "Muse Code Everyday Usage",
    windows: [
      {
        minutes: null,
        label: "Current window",
        used_percent: 0,
        resets_at: new Date(1798042499000).toISOString(),
      },
      {
        minutes: 10080,
        label: null,
        used_percent: 22,
        resets_at: new Date(1798416000000).toISOString(),
      },
    ],
  };
  assert.deepEqual(muse.limits!.parse(JSON.stringify(answer)), expected);
  assert.deepEqual(
    muse.limits!.parse(JSON.stringify(answer, null, 2)),
    expected,
  );
  for (const x of ["", "nope", "{}", '{"allowance":null}'])
    assert.equal(muse.limits!.parse(x), null);
});
test("takes the model names from the program", () => {
  assert.deepEqual(muse.modelList!.parse("muse: note\nmuse-ember-1.1\n"), [
    { id: "muse-ember-1.1", name: "Muse Ember 1.1" },
  ]);
});

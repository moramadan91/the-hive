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
test("reads the plan's limits from the app-server answer", () => {
  assert.deepEqual(codex.limits!.args, ["app-server"]);
  assert.equal(codex.limits!.source, "codex app-server");
  assert.equal(
    codex.limits!.stdin,
    '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"the-hive","title":"The Hive","version":"1"}}}\n' +
      '{"method":"initialized"}\n' +
      '{"id":2,"method":"account/rateLimits/read"}\n',
  );
  const parse = codex.limits!.parse;
  assert.deepEqual(
    parse(
      JSON.stringify({
        id: 2,
        result: {
          rateLimits: {
            primary: {
              usedPercent: 100,
              windowDurationMins: 43200,
              resetsAt: 1800485509,
            },
            secondary: null,
            planType: "go",
          },
        },
      }),
    ),
    {
      plan: "Go",
      windows: [
        {
          minutes: 43200,
          label: null,
          used_percent: 100,
          resets_at: new Date(1800485509 * 1000).toISOString(),
        },
      ],
    },
  );
  assert.deepEqual(
    parse(
      JSON.stringify({
        id: 2,
        result: {
          rateLimits: {
            primary: {
              usedPercent: 150,
              windowDurationMins: 300,
              resetsAt: 10,
            },
            secondary: { usedPercent: -5, windowDurationMins: 10080 },
            planType: "plus",
          },
        },
      }),
    ),
    {
      plan: "Plus",
      windows: [
        {
          minutes: 300,
          label: null,
          used_percent: 100,
          resets_at: new Date(10000).toISOString(),
        },
        { minutes: 10080, label: null, used_percent: 0, resets_at: null },
      ],
    },
  );
});
test("only the limits answer counts", () => {
  const parse = codex.limits!.parse;
  for (const x of [
    "",
    "nope",
    JSON.stringify({ id: 1, result: { rateLimits: {} } }),
    JSON.stringify({ id: 2, error: { message: "no" } }),
    JSON.stringify({ id: 2, result: null }),
    JSON.stringify({ id: 2, result: {} }),
  ])
    assert.equal(parse(x), null);
  // A window whose percent is not a finite number is left out.
  assert.deepEqual(
    parse(
      JSON.stringify({
        id: 2,
        result: {
          rateLimits: {
            primary: { usedPercent: "full", windowDurationMins: 300 },
            secondary: { usedPercent: 10, windowDurationMins: 10080 },
            planType: "go",
          },
        },
      }),
    ),
    {
      plan: "Go",
      windows: [
        { minutes: 10080, label: null, used_percent: 10, resets_at: null },
      ],
    },
  );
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

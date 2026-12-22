import assert from "node:assert/strict";
import { test } from "node:test";
import { antigravity } from "../src/index.ts";

const line = (value: unknown) => antigravity.parseLine(JSON.stringify(value));
const step = (tool_info: unknown) =>
  line({
    event: "step_update",
    step_update: { state: "DONE", step_type: "tool", tool_info },
  });

test("reads the events Google documents", () => {
  assert.deepEqual(
    line({
      event: "step_update",
      step_update: {
        state: "DONE",
        step_type: "agent_response",
        text_delta: "Hi",
      },
    }),
    [],
  );
  assert.deepEqual(
    step({ name: "write_to_file", parameters: { TargetFile: "/w/a.txt" } }),
    [{ type: "file", path: "/w/a.txt" }],
  );
  assert.deepEqual(
    step({ name: "run_command", error: { message: "Permission denied" } }),
    [{ type: "denied", name: "run_command" }],
  );
  assert.deepEqual(
    line({
      event: "result",
      result: {
        status: "SUCCESS",
        response: "apple\n",
        usage: { input_tokens: 5, output_tokens: 1 },
      },
    }),
    [
      { type: "usage", input_tokens: 5, output_tokens: 1 },
      { type: "result", text: "apple" },
    ],
  );
  const [bad] = line({ status: "ERROR", error: "not logged in" });
  assert.equal(bad?.type === "failed" && bad.reason, "signed_out");
});
test("broken lines give nothing", () => {
  for (const x of ["", "nope", "null", "[]", '{"event":"result"}'])
    assert.deepEqual(antigravity.parseLine(x), []);
});
test("denies commands always and writing in a read task", () => {
  for (const access of ["read", "edit"] as const) {
    const { args, stdin } = antigravity.buildInvocation({
      prompt: "secret task",
      cwd: "/tmp/w",
      mcp_config: null,
      access,
    });
    const settings = JSON.parse(args[args.indexOf("--settings") + 1]!);
    assert.ok(settings.permissions.deny.includes("command(*)"));
    assert.equal(
      settings.permissions.deny.includes("write_file(*)"),
      access === "read",
    );
    assert.equal(
      args[args.indexOf("--mode") + 1],
      access === "read" ? "default" : "accept-edits",
    );
    assert.ok(!args.some((x) => /secret|dangerously/.test(x)));
    assert.equal(JSON.parse(stdin).message.content, "secret task");
  }
});
test("takes the model names from the program", () => {
  assert.deepEqual(
    antigravity.modelList!.parse(
      "Available models:\ngemini-helium-high   Gemini Helium (High)\n",
    ),
    [{ id: "gemini-helium-high", name: "Gemini Helium (High)" }],
  );
});

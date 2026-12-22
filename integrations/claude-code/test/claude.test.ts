import assert from "node:assert/strict";
import { test } from "node:test";
import { claude } from "../src/index.ts";

const line = (value: unknown) => claude.parseLine(JSON.stringify(value));
const request = { prompt: "secret task", cwd: "/tmp/w", mcp_config: null };

test("reads messages, tools, files and the result", () => {
  assert.deepEqual(line({ type: "system", subtype: "init" }), []);
  assert.deepEqual(
    line({
      type: "assistant",
      message: {
        content: [
          { type: "text", text: "Hi" },
          { type: "tool_use", name: "Edit", input: { file_path: "a.txt" } },
          { type: "tool_use", name: "Grep", input: { pattern: "x" } },
        ],
      },
    }),
    [
      { type: "message", text: "Hi" },
      { type: "file", path: "a.txt" },
      { type: "tool", name: "Grep", detail: "x" },
    ],
  );
  assert.deepEqual(
    line({
      type: "system",
      subtype: "permission_denied",
      tool_name: "Bash",
    }),
    [{ type: "denied", name: "Bash" }],
  );
  assert.deepEqual(
    line({
      type: "result",
      subtype: "success",
      is_error: false,
      result: "Done",
      usage: {
        input_tokens: 1,
        cache_read_input_tokens: 2,
        cache_creation_input_tokens: 3,
        output_tokens: 4,
      },
    }),
    [
      { type: "usage", input_tokens: 6, output_tokens: 4 },
      { type: "result", text: "Done" },
    ],
  );
});
test("an error can carry the subtype success", () => {
  assert.deepEqual(
    line({
      type: "result",
      subtype: "success",
      is_error: true,
      result: "Not logged in · Please run /login",
    }),
    [
      {
        type: "failed",
        reason: "signed_out",
        text: "Not logged in · Please run /login",
      },
    ],
  );
});
test("broken lines give nothing", () => {
  for (const x of ["", "nope", "null", '{"type":"assistant","message":3}'])
    assert.deepEqual(claude.parseLine(x), []);
});
test("signed in only when the program says so", () => {
  const check = (exit_code: number, stdout: string) =>
    claude.signedIn({ exit_code, stdout });
  assert.equal(check(0, '{"loggedIn":true}'), true);
  assert.equal(check(0, '{"loggedIn":false}'), false);
  assert.equal(check(1, '{"loggedIn":true}'), false);
  assert.equal(check(0, "hello"), false);
});
test("project settings and servers never load, the task is not an argument", () => {
  for (const access of ["read", "edit"] as const) {
    const { args, stdin } = claude.buildInvocation({ ...request, access });
    assert.ok(args.includes("--restricted"));
    assert.ok(args.includes("--strict-mcp-config"));
    assert.ok(!args.join(" ").includes("Bash"));
    assert.equal(args.join(" ").includes("Edit"), access === "edit");
    assert.ok(!args.join(" ").includes(request.prompt));
    assert.equal(stdin, request.prompt);
  }
});
test("passes the chosen model and effort, and nothing when there is no choice", () => {
  const args = (choice: object) =>
    claude
      .buildInvocation({ ...request, access: "read", ...choice })
      .args.join(" ");
  assert.match(
    args({ model: "opus", effort: "high" }),
    /--model opus --effort high/,
  );
  assert.doesNotMatch(args({ model: null, effort: null }), /--model|--effort/);
});
test("a model without credits counts as a reached limit", () => {
  const [x] = line({
    type: "result",
    subtype: "success",
    is_error: true,
    result: "You're out of usage credits. Switch to another model.",
  });
  assert.equal(x?.type === "failed" && x.reason, "limit_reached");
});

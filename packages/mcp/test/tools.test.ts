import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tools } from "../src/index.ts";

type ToolSchema = {
  name: string;
  inputSchema: {
    additionalProperties?: unknown;
    required?: readonly string[];
    properties?: Record<string, { maximum?: unknown }>;
  };
};

const schemas = tools as unknown as ToolSchema[];

test("exposes exactly the expected tools with strict schemas", () => {
  assert.deepEqual(
    schemas.map((tool) => tool.name),
    ["list_agents", "delegate_task", "task_result"],
  );
  for (const tool of schemas) {
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  const delegate = schemas.find((tool) => tool.name === "delegate_task");
  assert.deepEqual(delegate?.inputSchema.required, ["agent", "task", "access"]);
  const result = schemas.find((tool) => tool.name === "task_result");
  assert.equal(result?.inputSchema.properties?.wait_seconds?.maximum, 50);
});

test("exits nonzero without socket and run token", () => {
  const env = { ...process.env };
  delete env.HIVE_SOCKET;
  delete env.HIVE_RUN_TOKEN;
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("../src/main.ts", import.meta.url))],
    { env, timeout: 10_000, encoding: "utf8" },
  );
  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.notEqual(result.status, null);
});

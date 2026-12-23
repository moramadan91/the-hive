import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SECRET = ["sk", "ant", "1234567890abcdef"].join("-");

function wrapper(script: string, first = ""): string {
  return process.platform === "win32"
    ? `@"${process.execPath}" "${script}" ${first} %*\r\n`
    : `#!/bin/sh\nexec "${process.execPath}" "${script}" ${first} "$@"\n`;
}

export function writeBin(
  dir: string,
  name: string,
  script: string,
  first = "",
): void {
  const bin = join(dir, process.platform === "win32" ? `${name}.cmd` : name);
  writeFileSync(bin, wrapper(script, first));
  if (process.platform !== "win32") chmodSync(bin, 0o755);
}

/**
 * Answers a test prepared in answers.json: a list for each first line of a
 * prompt, used one after the other. The last one stays.
 */
const scripted = (dir: string, say: string) => `
const answersFile = ${JSON.stringify(join(dir, "answers.json"))};
if (fs.existsSync(answersFile)) {
  const all = JSON.parse(fs.readFileSync(answersFile, "utf8"));
  const list = all[prompt.split("\\n")[0]];
  if (list) {
    const next = list.length > 1 ? list.shift() : list[0];
    fs.writeFileSync(answersFile, JSON.stringify(all));
    for (const [name, content] of Object.entries(next.write || {})) fs.writeFileSync(name, content);
    if (next.hold) { setInterval(() => {}, 1000); await new Promise(() => {}); }
    ${say}
  }
}
`;

/** Write fake `codex` and `claude` programs into `dir`. */
export function makeFakes(dir: string): void {
  const record = join(dir, "record.jsonl");
  const clientUrl = import.meta
    .resolve("@modelcontextprotocol/sdk/client/index.js");
  const stdioUrl = import.meta
    .resolve("@modelcontextprotocol/sdk/client/stdio.js");
  const codexScript = join(dir, "fake-codex.mjs");
  const claudeScript = join(dir, "fake-claude.mjs");
  writeFileSync(
    codexScript,
    `
import fs from "node:fs";
import { join } from "node:path";
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("1.2.3"); process.exit(0); }
if (a[0] === "login" && a[1] === "status") process.exit(0);
if (a[0] !== "exec") process.exit(0);
let prompt = "";
for await (const c of process.stdin) prompt += c;
fs.appendFileSync(${JSON.stringify(record)}, JSON.stringify({ argv: a, prompt }) + "\\n");
const cwd = a[a.indexOf("-C") + 1] || process.cwd();
${scripted(
  dir,
  `console.log(JSON.stringify(next.fail ? { type: "turn.failed", error: { message: next.fail } } : { type: "item.completed", item: { type: "agent_message", text: next.text || "Done." } }));
    process.exit(next.fail ? 1 : 0);`,
)}
const done = () => console.log(JSON.stringify({ type: "turn.completed", usage: { input_tokens: 5, output_tokens: 2 } }));
if (prompt.includes("slow")) { setInterval(() => {}, 1000); await new Promise(() => {}); }
if (prompt.includes("fail")) {
  console.log(JSON.stringify({ type: "turn.failed", error: { message: "401 Unauthorized" } }));
  process.exit(1);
}
if (prompt.includes("edit")) {
  fs.writeFileSync(join(cwd, "made.txt"), "made\\n");
  console.log(JSON.stringify({ type: "item.completed", item: { type: "file_change", changes: [{ path: "made.txt" }] } }));
  console.log(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Done." } }));
} else if (prompt.includes("secret")) {
  console.log(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Token ${SECRET}" } }));
} else {
  console.log(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Done." } }));
}
done();
`,
  );
  writeFileSync(
    claudeScript,
    `
import fs from "node:fs";
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("1.2.3"); process.exit(0); }
if (a[0] === "auth" && a[1] === "status") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
if (a[0] !== "-p") process.exit(0);
let prompt = "";
for await (const c of process.stdin) prompt += c;
fs.appendFileSync(${JSON.stringify(record)}, JSON.stringify({ argv: a, prompt }) + "\\n");
const result = (text) => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: text, usage: { input_tokens: 5, output_tokens: 2 } }));
${scripted(
  dir,
  `if (next.fail) { console.log(JSON.stringify({ type: "result", subtype: "error", is_error: true, result: next.fail })); process.exit(1); }
    result(next.text || "Done."); process.exit(0);`,
)}
const mi = a.indexOf("--mcp-config");
if (mi < 0) { result("Done."); process.exit(0); }
const configPath = a[mi + 1];
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const servers = config.mcpServers || {};
const hive = servers.hive || Object.values(servers)[0] || config;
fs.writeFileSync(${JSON.stringify(join(dir, "mode.txt"))}, (fs.statSync(configPath).mode & 0o777).toString(8));
const env = hive.env || {};
const token = env.HIVE_RUN_TOKEN || Object.values(env).find((v) => typeof v === "string" && v.length >= 16) || "";
fs.writeFileSync(${JSON.stringify(join(dir, "token.txt"))}, String(token));
const { Client } = await import(${JSON.stringify(clientUrl)});
const { StdioClientTransport } = await import(${JSON.stringify(stdioUrl)});
const transport = new StdioClientTransport({ command: hive.command, args: hive.args || [], env: { ...process.env, ...env } });
const client = new Client({ name: "fake-claude", version: "0.0.0" }, { capabilities: {} });
await client.connect(transport);
let steps = [];
try { steps = JSON.parse(prompt); } catch { steps = []; }
let lastTask = "";
let lastText = "";
const saved = [];
const swap = (v) => {
  if (v === "$task") return lastTask;
  if (Array.isArray(v)) return v.map(swap);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
  return v;
};
for (const step of steps) {
  if (step.hold) { setInterval(() => {}, 1000); await new Promise(() => {}); }
  const res = await client.callTool({ name: step.tool, arguments: swap(step.args || {}) });
  const text = res.content && res.content[0] ? res.content[0].text || "" : "";
  lastText = text;
  let parsed = text;
  try { parsed = JSON.parse(text); } catch {}
  if (parsed && parsed.task_id) lastTask = parsed.task_id;
  saved.push({ tool: step.tool, isError: !!res.isError, result: parsed });
  fs.writeFileSync(${JSON.stringify(join(dir, "mcp.json"))}, JSON.stringify(saved));
}
try { await client.close(); } catch {}
result(lastText);
`,
  );
  writeBin(dir, "codex", codexScript);
  writeBin(dir, "claude", claudeScript);
}

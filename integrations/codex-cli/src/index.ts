import {
  count,
  failed,
  fields,
  list,
  parse,
  text,
  type AgentLimits,
  type AgentLine,
  type CliAdapter,
  type Fields,
} from "@the-hive/api-contracts";

const percent = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(100, Math.max(0, value))
    : null;
const at = (seconds: unknown) =>
  typeof seconds === "number" && Number.isFinite(seconds)
    ? new Date(seconds * 1000).toISOString()
    : null;
function window(value: Fields): AgentLimits["windows"] {
  const used = percent(value.usedPercent);
  if (used === null) return [];
  return [
    {
      minutes:
        typeof value.windowDurationMins === "number" &&
        Number.isFinite(value.windowDurationMins)
          ? value.windowDurationMins
          : null,
      label: null,
      used_percent: used,
      resets_at: at(value.resetsAt),
    },
  ];
}
function limits(line: string): AgentLimits | null {
  const event = parse(line);
  if (event.id !== 2) return null;
  const result = event.result;
  if (!result || typeof result !== "object") return null;
  const rate = fields(result).rateLimits;
  if (!rate || typeof rate !== "object") return null;
  const planType = text(fields(rate).planType);
  return {
    plan: planType
      ? planType.charAt(0).toUpperCase() + planType.slice(1)
      : null,
    windows: [
      ...window(fields(fields(rate).primary)),
      ...(fields(rate).secondary ? window(fields(fields(rate).secondary)) : []),
    ],
  };
}

function item(value: Fields): AgentLine[] {
  if (value.type === "agent_message")
    return [{ type: "message", text: text(value.text) }];
  if (value.type === "command_execution")
    return [
      {
        type: "command",
        text: text(value.command),
        exit_code: typeof value.exit_code === "number" ? value.exit_code : null,
      },
    ];
  if (value.type === "file_change")
    return list(value.changes).map((x) => ({
      type: "file",
      path: text(x.path),
    }));
  if (value.type === "mcp_tool_call")
    return [
      { type: "tool", name: text(value.server), detail: text(value.tool) },
    ];
  return [];
}

export const codex: CliAdapter = {
  id: "codex",
  install: {
    macos: "npm install -g @openai/codex",
    windows: "npm install -g @openai/codex",
  },
  models: [],
  efforts: [],
  limits: {
    args: ["app-server"],
    stdin:
      [
        JSON.stringify({
          id: 1,
          method: "initialize",
          params: {
            clientInfo: { name: "the-hive", title: "The Hive", version: "1" },
          },
        }),
        JSON.stringify({ method: "initialized" }),
        JSON.stringify({ id: 2, method: "account/rateLimits/read" }),
      ].join("\n") + "\n",
    source: "codex app-server",
    parse: limits,
  },
  signInArgs: ["login"],
  statusArgs: ["login", "status"],
  signedIn: (result) => result.exit_code === 0,
  buildInvocation: (request) => ({
    args: [
      "exec",
      "--json",
      "--ephemeral",
      "--ignore-user-config",
      "--skip-git-repo-check",
      "-s",
      request.access === "edit" ? "workspace-write" : "read-only",
      "-C",
      request.cwd,
      "-",
    ],
    stdin: request.prompt,
  }),
  parseLine(line) {
    const event = parse(line);
    if (event.type === "item.completed") return item(fields(event.item));
    if (event.type === "turn.completed") {
      const usage = fields(event.usage);
      return [
        {
          type: "usage",
          input_tokens: count(usage.input_tokens),
          output_tokens: count(usage.output_tokens),
        },
      ];
    }
    if (event.type === "turn.failed")
      return [failed(text(fields(event.error).message))];
    if (event.type === "error") return [failed(text(event.message))];
    return [];
  },
};

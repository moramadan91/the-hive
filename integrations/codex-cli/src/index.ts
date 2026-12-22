import type {
  AgentFailure,
  AgentLine,
  CliAdapter,
} from "@the-hive/api-contracts";

const patterns: [AgentFailure, RegExp][] = [
  ["limit_reached", /usage limit|rate.?limit|\b429\b|quota|limit reached/i],
  ["overloaded", /overloaded|\b503\b|\b529\b|at capacity/i],
  [
    "signed_out",
    /\b401\b|not logged in|log ?in\b|unauthorized|authentication|token (has )?expired/i,
  ],
  [
    "network",
    /network|connection|ENOTFOUND|ETIMEDOUT|ECONNREFUSED|stream disconnected/i,
  ],
];
const failed = (text: string): AgentLine => ({
  type: "failed",
  reason: patterns.find(([, pattern]) => pattern.test(text))?.[0] ?? "other",
  text,
});

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields =>
  value && typeof value === "object" ? (value as Fields) : {};
const list = (value: unknown): Fields[] =>
  Array.isArray(value) ? value.map(fields) : [];
const text = (value: unknown) => (typeof value === "string" ? value : "");
const count = (value: unknown) => (typeof value === "number" ? value : 0);
const parse = (line: string): Fields => {
  try {
    return fields(JSON.parse(line));
  } catch {
    return {};
  }
};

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

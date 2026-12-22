import type {
  AgentFailure,
  AgentLine,
  CliAdapter,
} from "@the-hive/api-contracts";

const patterns: [AgentFailure, RegExp][] = [
  [
    "limit_reached",
    /usage limit|usage credits|rate.?limit|\b429\b|quota|limit reached/i,
  ],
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

function block(value: Fields): AgentLine[] {
  if (value.type === "text")
    return [{ type: "message", text: text(value.text) }];
  if (value.type !== "tool_use") return [];
  const name = text(value.name);
  const input = fields(value.input);
  const path = text(input.file_path);
  if (name === "Edit" || name === "Write") return [{ type: "file", path }];
  return [
    {
      type: "tool",
      name,
      detail: (path || text(input.pattern) || text(input.agent)).slice(0, 200),
    },
  ];
}

export const claude: CliAdapter = {
  id: "claude",
  install: {
    macos: "curl -fsSL https://claude.ai/install.sh | bash",
    windows: "irm https://claude.ai/install.ps1 | iex",
  },
  // Short names always mean the newest model that this Claude Code knows.
  models: [
    { id: "fable", name: "Fable" },
    { id: "opus", name: "Opus" },
    { id: "sonnet", name: "Sonnet" },
    { id: "haiku", name: "Haiku" },
  ],
  efforts: ["low", "medium", "high", "xhigh", "max"],
  signInArgs: ["auth", "login"],
  statusArgs: ["auth", "status", "--json"],
  signedIn: (result) =>
    result.exit_code === 0 && parse(result.stdout).loggedIn === true,
  buildInvocation: (request) => ({
    args: [
      "-p",
      "--output-format",
      "stream-json",
      "--verbose",
      "--restricted",
      "--strict-mcp-config",
      "--no-session-persistence",
      "--permission-prompts",
      "none",
      "--permission-mode",
      request.access === "edit" ? "acceptEdits" : "dontAsk",
      "--tools",
      request.access === "edit"
        ? "Read,Grep,Glob,Edit,Write"
        : "Read,Grep,Glob",
      ...(request.model ? ["--model", request.model] : []),
      ...(request.effort ? ["--effort", request.effort] : []),
      ...(request.mcp_config
        ? [
            "--mcp-config",
            request.mcp_config,
            "--allowedTools",
            "mcp__hive__list_agents,mcp__hive__delegate_task,mcp__hive__task_result",
          ]
        : []),
    ],
    stdin: request.prompt,
  }),
  parseLine(line) {
    const event = parse(line);
    if (event.type === "assistant")
      return list(fields(event.message).content).flatMap(block);
    if (event.type === "system" && event.subtype === "permission_denied")
      return [{ type: "denied", name: text(event.tool_name) }];
    if (event.type !== "result") return [];
    const answer = text(event.result);
    if (event.is_error === true || event.subtype !== "success")
      return [failed(answer || text(event.subtype))];
    const usage = fields(event.usage);
    return [
      {
        type: "usage",
        input_tokens:
          count(usage.input_tokens) +
          count(usage.cache_read_input_tokens) +
          count(usage.cache_creation_input_tokens),
        output_tokens: count(usage.output_tokens),
      },
      { type: "result", text: answer },
    ];
  },
};

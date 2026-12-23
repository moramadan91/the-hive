import {
  count,
  failed,
  fields,
  list,
  parse,
  text,
  type AgentLine,
  type CliAdapter,
  type Fields,
} from "@the-hive/api-contracts";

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

const withoutXhigh = ["low", "medium", "high", "max"];

function rateLimits(event: Fields): AgentLine[] {
  if (event.type !== "rate_limit_event") return [];
  const info = fields(event.rate_limit_info);
  const finite = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  const utilization = finite(info.utilization);
  let used: number | null = null;
  if (utilization !== null) {
    // 0.22 * 100 is 22.000000000000004; keep the percent the program meant.
    const raw = utilization <= 1 ? utilization * 100 : utilization;
    used = Number(Math.min(100, Math.max(0, raw)).toFixed(6));
  } else if (text(info.status) === "rejected") used = 100;
  if (used === null) return [];
  const resets = finite(info.resetsAt);
  const type = text(info.rateLimitType);
  return [
    {
      type: "limits",
      limits: {
        plan: null,
        windows: [
          {
            minutes:
              type === "five_hour"
                ? 300
                : type.startsWith("seven_day")
                  ? 10080
                  : null,
            label: null,
            used_percent: used,
            resets_at:
              resets === null
                ? null
                : new Date(
                    resets < 1e12 ? resets * 1000 : resets,
                  ).toISOString(),
          },
        ],
      },
    },
  ];
}

export const claude: CliAdapter = {
  id: "claude",
  install: {
    macos: "curl -fsSL https://claude.ai/install.sh | bash",
    windows: "irm https://claude.ai/install.ps1 | iex",
  },
  // Every version Anthropic lists as active. Checked 2026-12-23:
  // https://platform.claude.com/docs/en/about-claude/model-deprecations
  models: [
    { id: "claude-fable-5-2", name: "Fable 5.2" },
    { id: "claude-fable-5-1", name: "Fable 5.1" },
    { id: "claude-fable-5", name: "Fable 5" },
    { id: "claude-opus-5-6", name: "Opus 5.6" },
    { id: "claude-opus-5-5", name: "Opus 5.5" },
    { id: "claude-opus-5", name: "Opus 5" },
    { id: "claude-opus-4-8", name: "Opus 4.8" },
    { id: "claude-opus-4-7", name: "Opus 4.7" },
    { id: "claude-opus-4-6", name: "Opus 4.6", efforts: withoutXhigh },
    { id: "claude-sonnet-5-6", name: "Sonnet 5.6" },
    { id: "claude-sonnet-5-5", name: "Sonnet 5.5" },
    { id: "claude-sonnet-5", name: "Sonnet 5" },
    { id: "claude-sonnet-4-6", name: "Sonnet 4.6", efforts: withoutXhigh },
    { id: "claude-haiku-5-5", name: "Haiku 5.5" },
    { id: "claude-haiku-4-5-20251001", name: "Haiku 4.5", efforts: [] },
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
    const limits = rateLimits(event);
    if (limits.length) return limits;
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

import {
  count,
  failed,
  fields,
  list,
  parse,
  text,
  type AgentLine,
  type CliAdapter,
} from "@the-hive/api-contracts";

const names = (ids: string[]) =>
  ids.map((id) => ({
    id,
    // muse-ember-1.1 becomes "Muse Ember 1.1".
    name: id
      .split("-")
      .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
      .join(" "),
  }));

export const muse: CliAdapter = {
  id: "muse",
  install: {
    macos: "curl -fsSL https://dev.meta.ai/install.sh | bash",
    windows: "irm https://dev.meta.ai/install.ps1 | iex",
  },
  models: names([
    "muse-wonder-1.0",
    "muse-ember-1.1",
    "muse-ember-1.0",
    "muse-spark-1.3",
    "muse-spark-1.2",
  ]),
  efforts: [
    "none",
    "minimal",
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
    "ultra",
  ],
  modelList: {
    args: ["exec", "--list-models"],
    parse: (stdout) =>
      names(stdout.split(/\r?\n/).filter((x) => /^muse-[a-z0-9.-]+$/.test(x))),
  },
  promptFile: true,
  signInArgs: ["login"],
  statusArgs: ["usage", "--json"],
  signedIn: (result) => result.exit_code === 0,
  // Writes outside the workspace fail ("path escapes workspace"), except in
  // the system's temporary folder. Checked with Muse Code 1.5.1.
  buildInvocation: (request) => ({
    args: [
      "exec",
      "--json",
      "--approval-mode",
      "never",
      "--disable-shell",
      "--disable-web-tools",
      "--no-session-log",
      "--no-foreign-personal-context",
      ...(request.access === "edit" ? [] : ["--disable-write"]),
      ...(request.model ? ["--model", request.model] : []),
      ...(request.effort ? ["--reasoning-effort", request.effort] : []),
      "--workspace",
      request.cwd,
      "--prompt-file",
      request.prompt_file ?? "",
    ],
    stdin: "",
  }),
  parseLine(line) {
    const event = parse(line);
    const payload = fields(event.payload);
    const type = text(event.payload_type);
    if (type === "tool.result") {
      const facts = fields(payload.correlation_facts);
      const path = text(fields(payload.edit_facts).path);
      if (facts.outcome === "success" && path) return [{ type: "file", path }];
      const name = text(facts.tool_name);
      if (!name) return [];
      if (facts.outcome === "success")
        return [{ type: "tool", name, detail: "" }];
      return /escapes workspace|denied|not allowed|disabled/i.test(
        text(payload.text),
      )
        ? [{ type: "denied", name }]
        : [{ type: "tool", name, detail: text(payload.text).slice(0, 200) }];
    }
    if (type === "run.usage")
      return list(payload.models).map((x): AgentLine => ({
        type: "usage",
        input_tokens: count(x.input_tokens),
        output_tokens: count(x.output_tokens),
      }));
    if (!type.startsWith("run.terminal.")) return [];
    if (payload.terminal === "completed")
      return [{ type: "result", text: text(payload.text) }];
    return [
      failed(
        text(payload.reason) ||
          text(fields(payload.reason).message) ||
          text(payload.text) ||
          text(payload.terminal),
      ),
    ];
  },
};

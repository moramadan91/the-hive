import {
  count,
  failed,
  fields,
  parse,
  text,
  type CliAdapter,
} from "@the-hive/api-contracts";

export const antigravity: CliAdapter = {
  id: "agy",
  install: {
    macos: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    windows: "irm https://antigravity.google/cli/install.ps1 | iex",
  },
  // The names depend on the person's plan, so only the program knows them.
  // The effort is part of the name, for example "Gemini Helium (High)".
  models: [],
  efforts: [],
  modelList: {
    args: ["models"],
    parse: (stdout) =>
      stdout.split(/\r?\n/).flatMap((line) => {
        const found = /^\s*([a-z0-9][a-z0-9.-]*)\s{2,}(\S.*?)\s*$/.exec(line);
        return found ? [{ id: found[1]!, name: found[2]! }] : [];
      }),
  },
  signInArgs: ["login"],
  statusArgs: ["login", "--status"],
  signedIn: (result) => result.exit_code === 0,
  buildInvocation: (request) => ({
    args: [
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--disable-slash-commands",
      // Without a mode, a run without a person in front of it is "auto".
      "--mode",
      request.access === "edit" ? "accept-edits" : "default",
      // A deny rule wins over the person's own settings, in this run only.
      "--settings",
      JSON.stringify({
        allowNonWorkspaceAccess: false,
        permissions: {
          deny: [
            "command(*)",
            "mcp(*)",
            "execute_url(*)",
            ...(request.access === "edit" ? [] : ["write_file(*)"]),
          ],
        },
      }),
      ...(request.model ? ["--model", request.model] : []),
    ],
    stdin: `${JSON.stringify({ event: "user", message: { content: request.prompt } })}\n`,
  }),
  parseLine(line) {
    const event = parse(line);
    if (event.event === "step_update") {
      const step = fields(event.step_update);
      if (step.step_type !== "tool" || step.state !== "DONE") return [];
      const tool = fields(step.tool_info);
      const name = text(tool.name) || text(step.tool_name);
      const error = text(fields(tool.error).message);
      if (/denied|permission|not allowed/i.test(error))
        return [{ type: "denied", name }];
      const input = fields(tool.parameters);
      const path = text(input.TargetFile) || text(input.AbsolutePath);
      if (!error && path && /write|edit|replace/i.test(name))
        return [{ type: "file", path }];
      return [{ type: "tool", name, detail: (error || path).slice(0, 200) }];
    }
    // Also a bare object: how a run that cannot start reports its error.
    const result =
      event.event === "result"
        ? fields(event.result)
        : event.event
          ? {}
          : event;
    if (typeof result.status !== "string") return [];
    if (result.status !== "SUCCESS")
      return [failed(text(result.error) || result.status)];
    const usage = fields(result.usage);
    return [
      {
        type: "usage",
        input_tokens: count(usage.input_tokens),
        output_tokens: count(usage.output_tokens),
      },
      { type: "result", text: text(result.response).trim() },
    ];
  },
};

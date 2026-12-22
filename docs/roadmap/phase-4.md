# Phase 4: agent integrations

Approved on 2026-12-22. A person connects their own agents, gives them tasks, and a lead agent can hand work to another one through the Hive MCP server.

## Rules

1. **Nothing is connected until the person connects it.** A program that is installed, or already signed in on this computer, still shows as Not connected.
2. Sign-in happens in the provider's own program, in a terminal the person can see. The Hive never asks for a provider password and never opens a provider's login files or keychain items. It only runs the documented status command, and only after the person pressed Connect.
3. Disconnect removes The Hive's record. It does not sign the person out of the provider's program.
4. Agents start with argument arrays, never through a shell. The task text goes in through stdin, so it does not show in the process list.
5. No bypass flag is ever used: not `danger-full-access`, `--dangerously-*`, `bypassPermissions`, `--yolo` or `--auto`.
6. A task that may edit files always runs in its own Git copy. A task that only reads may run in the project folder.
7. An agent that is found but has no tested adapter says so. It has no Connect button.
8. Repository content is untrusted. Hooks, settings and MCP servers of a project do not run.

## Agents

| Agent               | Phase 4    | Sign in             | Status check                                            | Why                                                                               |
| ------------------- | ---------- | ------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Codex CLI           | Connect    | `codex login`       | `codex login status`, exit 0                            | Tested with 0.171.0                                                               |
| Claude Code         | Connect    | `claude auth login` | `claude auth status --json`, exit 0 and `loggedIn` true | Flags checked with 2.1.330                                                        |
| Gemini CLI          | Found only |                     |                                                         | Personal Google plans moved to Antigravity CLI. Not installed here, so not tested |
| Antigravity         | Found only |                     |                                                         | Not installed here, so not tested                                                 |
| OpenCode, Muse Code | Found only |                     |                                                         | Optional, no tested adapter                                                       |

### Terms

- Claude Code: the binary is not changed, all its sign-in methods stay, each person uses their own account, The Hive does not pay for or resell usage. The page does not say directly that a desktop app may start `claude -p` with a subscription. The connect screen says that. Source: https://code.claude.com/docs/en/legal-and-compliance
- Codex: `codex exec` uses the saved login. OpenAI recommends API keys for automation and does not mention other apps that start the CLI. The connect screen says that. Source: https://learn.chatgpt.com/docs/non-interactive-mode
- Sign in with ChatGPT for open source apps gives access to the Responses API, not to Codex CLI. It is not used in this phase.

## Connecting, as a first-time user sees it

Agent Manager lists every agent. Connect opens a panel with four steps, one open at a time:

1. **Install.** Found: shows version and path. Not found: shows the official install command with Copy, and Look again.
2. **Sign in.** The Hive runs the status check. Signed in: "Codex is already signed in on this computer." Not signed in: **Open sign-in** opens a terminal in the panel that runs the provider's sign-in command. The panel checks again every 2 seconds, and stops when the panel closes.
3. **Before you connect.** Who pays, what the agent can read, the open point in the provider's terms, link to the terms. The checkbox "I understand" is required.
4. **Test.** Optional. Sends one short prompt, which uses a little of the plan, in an empty temporary folder. Shows the answer or the error. **Connect** finishes.

States: Not installed, Not connected, Connected, Signed out (connected before, but the last check failed), Not supported yet.

## Contract: `packages/api-contracts/src/adapters.ts`

Replace `AgentRunRequest` and `CliAdapter` (nothing uses them yet) with:

```ts
export type AgentRunRequest = {
  prompt: string;
  /** read: no changes. edit: may change files in cwd. */
  access: "read" | "edit";
  cwd: string;
  /** Path of a file with the Hive MCP server, or null. */
  mcp_config: string | null;
};
export type CliInvocation = { args: string[]; stdin: string };
export type AgentLine =
  | { type: "message"; text: string }
  | { type: "command"; text: string; exit_code: number | null }
  | { type: "tool"; name: string; detail: string }
  | { type: "file"; path: string }
  | { type: "denied"; name: string }
  | { type: "usage"; input_tokens: number; output_tokens: number }
  | { type: "failed"; reason: AgentFailure; text: string }
  | { type: "result"; text: string };
export type AgentFailure =
  "signed_out" | "limit_reached" | "overloaded" | "network" | "other";
export type CliAdapter = {
  id: string;
  install: { macos: string; windows: string };
  signInArgs: string[];
  statusArgs: string[];
  signedIn(result: { exit_code: number | null; stdout: string }): boolean;
  buildInvocation(request: AgentRunRequest): CliInvocation;
  /** One line of stdout. An unknown or broken line gives []. */
  parseLine(line: string): AgentLine[];
};
```

Each adapter is a plain object: `integrations/codex-cli/src/index.ts` exports `codex`, `integrations/claude-code/src/index.ts` exports `claude`. They import types from `@the-hive/api-contracts` only.

### Codex

- `exec --json --ephemeral --ignore-user-config --skip-git-repo-check -s <read-only|workspace-write> -C <cwd> -`, prompt on stdin.
- No `mcp_config` for Codex in this phase: it is a worker.
- `item.completed` with `agent_message` gives message, `command_execution` gives command, `file_change` gives one file per change, `mcp_tool_call` gives tool. `turn.completed` gives usage, and result with the text of the last message. `turn.failed` and `error` give failed. Because `parseLine` has no memory, `result` for Codex is emitted by the runner from the last message; the adapter does not emit it.

### Claude Code

- `-p --output-format stream-json --verbose --restricted --strict-mcp-config --no-session-persistence --permission-prompts none`, prompt on stdin.
- read: `--permission-mode dontAsk --tools Read,Grep,Glob`. edit: `--permission-mode acceptEdits --tools Read,Grep,Glob,Edit,Write`.
- With `mcp_config`: `--mcp-config <path> --allowedTools mcp__hive__list_agents,mcp__hive__delegate_task,mcp__hive__task_result`.
- Claude Code gets no shell in this phase, because it has no sandbox of its own here. The task form says so.
- `assistant` content blocks: `text` gives message, `tool_use` gives tool, or file for Edit and Write. `system` with subtype `permission_denied` gives denied. `result`: `is_error` true or a subtype other than `success` gives failed, otherwise usage and result.

## Database: `0003.sql`

- `agent_connections(agent_id PRIMARY KEY, acknowledged_at NOT NULL, connected_at NOT NULL, checked_at, signed_in)`
- `runs` gets `agent_id TEXT`, `access TEXT`, `parent_run_id TEXT` (references runs, set null), `summary TEXT`, `failure TEXT`, `input_tokens INTEGER`, `output_tokens INTEGER`, `may_delegate INTEGER NOT NULL DEFAULT 0`. For an agent run `command` holds the redacted task text.

## Runner methods

All errors use the existing `{code, message}` form. New codes: `NOT_CONNECTED`, `NOT_SUPPORTED`, `NOT_INSTALLED`, `ACK_REQUIRED`, `SIGNED_OUT`.

| Method              | Fields                                                         | Returns                                                                                                                                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `agents.list`       | `rescan`                                                       | Existing rows plus `supported: boolean`, `state: "not_installed" \| "not_supported" \| "not_connected" \| "connected" \| "signed_out"`, `install_command: string \| null`, `connected_at: string \| null`                                                                |
| `agents.check`      | `agentId`                                                      | `{ installed, signed_in }`. Runs the status command, 10 second limit                                                                                                                                                                                                     |
| `agents.sign_in`    | `agentId, cols, rows`                                          | A terminal, same shape as `terminal.open`, with `project_id: null`. It runs the sign-in command itself, in the home folder. Other `terminal.*` methods work on it. `terminal.list` leaves it out                                                                         |
| `agents.test`       | `agentId`                                                      | `{ ok, text, failure }`. Read access, empty temporary folder that is deleted afterwards. The desktop call has a 30 second limit, so this returns `{ testId }` at once and `agents.test_result` `{ testId }` returns `{ done, ok, text, failure }`. Test limit 90 seconds |
| `agents.connect`    | `agentId, acknowledged: true`                                  | The agent row. Checks sign-in again first                                                                                                                                                                                                                                |
| `agents.disconnect` | `agentId`                                                      | The agent row. Refused with `RUN_ACTIVE` while the agent runs                                                                                                                                                                                                            |
| `tasks.start`       | `projectId, agentId, prompt (1 to 20000), access, mayDelegate` | A run row. `edit` needs a Git repository with a commit and always gets a copy                                                                                                                                                                                            |

`runs.*` work for agent runs too. The log of an agent run holds readable text made from `AgentLine`, not JSON:

```text
I will add the line and check it.
$ cat a.txt
[file] a.txt
[tool] hive delegate_task: codex
[not allowed] Bash
```

Raw stderr goes to the log only when the run fails. An agent run is COMPLETED only when the process ended with 0 and no `failed` line came. `summary` is the last result, cut at 4000 characters and redacted. `failure` holds an `AgentFailure`; `signed_out` also updates the connection.

## Hive MCP server: `packages/mcp`

A stdio server built with `@modelcontextprotocol/sdk`. The lead's own program starts it.

- It connects to the runner socket with a **run token**: 32 random bytes made for that one run, only in memory in the runner, ended when the run ends. The desktop token is never given to an agent.
- The runner writes the MCP config file for the run to `<data dir>/mcp/<run id>.json` with mode 0600 and deletes it when the run ends. The config starts `process.execPath` with the server file, and passes socket path and token as environment variables.
- A connection with a run token may only call `mcp.agents`, `mcp.delegate` and `mcp.result`. Everything else is refused. The desktop token cannot call these three.

| Tool            | Input                             | Result                                                                                |
| --------------- | --------------------------------- | ------------------------------------------------------------------------------------- |
| `list_agents`   | none                              | Connected agents, without the lead itself                                             |
| `delegate_task` | `agent, task, access`             | `{ task_id }` at once                                                                 |
| `task_result`   | `task_id, wait_seconds (0 to 50)` | `{ status, summary, failure, files, diff, truncated }`. `diff` up to 60000 characters |

Limits: same project only, a worker cannot delegate, at most 3 running workers for one lead, at most 10 in one run. Workers do not wait for a free place in the queue, otherwise a lead that waits for its worker could block it for ever. Worker copies start from the same commit as the lead's copy. Stopping the lead stops its workers. A `task_id` of another run is NOT_FOUND.

## Screens

- **Agent Manager:** list with states, connect panel, Disconnect with a short confirmation.
- **Task Queue:** the form gets two modes, **Ask an agent** and **Run a command**. Agent mode: project, agent (connected ones only), task as a text area, "May change files, in a separate copy", and for Claude Code "May hand work to your other agents". With no connected agent: a short line and a button to Agent Manager. The list shows the agent's name, and workers sit indented under their lead. The detail shows the summary above the log.
- **Command Center:** connected agents are nodes. Not connected ones are not shown.
- **Preview data** starts with nothing connected, and the connect steps can be clicked through.

## Done when

1. Codex and Claude Code can be connected from zero in the app.
2. A real Codex task edits a file in a copy, and the change shows in Git and Diff.
3. Claude Code hands a task to Codex through MCP and gets its result. This needs the person to sign in to Claude Code.
4. Tests on macOS and Windows pass, with fake agent programs, never with real accounts.
5. Report. The user guide and the video come once, at the end of the whole project (decided on 2026-12-22).

Not in this phase: API keys, choice of model, automatic choice of agent, quota display (Phase 5).

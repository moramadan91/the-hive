# Local CLI inspection (read-only)

Date: 2026-12-22. Scope: help output, login status exit codes, Hive plugin source, machine environment. No prompts sent to any model, nothing installed, no auth or credential files opened.

## 1. CLI flags

Help captured from `claude --help`, `claude mcp --help`, `claude auth --help`, `codex --help`, `codex exec --help`, `codex login --help`, `codex mcp --help`, `muse --help`, `muse exec --help`.

### Claude Code (2.1.330)

| Need | Flag / command |
|---|---|
| Non-interactive run | `claude -p` / `--print` (prompt as argument) |
| Structured output | `--output-format json` or `stream-json` (only with `--print`) |
| Output schema | `--json-schema <schema>` (only with `--print`) |
| Model | `--model <model>` (alias such as `sonnet`, `opus`, or full name) |
| Working directory | no `-C` flag listed; set process cwd, add dirs with `--add-dir <directories...>` |
| Permission mode | `--permission-mode` choices: `acceptEdits`, `auto`, `bypassPermissions`, `manual`, `dontAsk`, `plan` |
| Unsafe bypass | `--dangerously-skip-permissions`, `--allow-dangerously-skip-permissions`, mode `bypassPermissions`. **Never by default.** |
| Session resume | `-c/--continue`, `-r/--resume [id]`, `--fork-session`, `--no-session-persistence` |
| MCP config | `--mcp-config <configs...>`; `claude mcp add-json`, `list`, `get`, `login`, `logout`, `remove`, `serve` |
| Budget / turns | `--max-budget-usd <amount>` (with `--print`). No turn-limit flag listed. |
| Login status | `claude auth status [--json\|--text]`. Exit 1, logged in: **no**. |

### Codex CLI (0.171.0)

| Need | Flag / command |
|---|---|
| Non-interactive run | `codex exec` (alias `e`), `codex review` |
| Structured output | `--json` (JSONL events); `-o/--output-last-message <FILE>` |
| Output schema | `--output-schema <FILE>` |
| Model | `-m/--model <MODEL>`; `-p/--profile`; `-c model_reasoning_effort=...` via `-c` |
| Working directory | `-C/--cd <DIR>`; `--add-dir <DIR>` |
| Sandbox / approval | `-s/--sandbox` = `read-only`, `workspace-write`, `danger-full-access`; `-a/--ask-for-approval`; `--approve-for-me`. Also `--skip-git-repo-check`, `--ephemeral`, `--ignore-user-config`. |
| Unsafe bypass | `--dangerously-bypass-approvals-and-sandbox`, `--dangerously-bypass-hook-trust`. **Never by default.** |
| Session resume | `codex exec resume [SESSION_ID] --last` |
| MCP config | `-c key=value` overrides; `codex mcp list/get/add/remove/login/logout` |
| Budget / turns | none listed |
| Login status | `codex login status`. Exit 0, logged in: **yes** (inferred from exit code; output not recorded). |
| Login (not run) | `codex login` (`--device-auth`, `--with-api-key`, `--with-access-token`) |

### Muse Code (1.5.1)

| Need | Flag / command |
|---|---|
| Non-interactive run | `muse exec` (headless), prompt as argument or `--prompt-file <PATH>` |
| Structured output | `--json` (JSONL events) |
| Output schema | `--output-schema <FILE>` (meta provider only) |
| Model | `--model <ID>`, `--provider <MODE>`, `--preset <NAME>`, `--list-models` |
| Working directory | `--workspace <PATH>`; `-w/--worktree [MODE]`, `--worktree-base`, `--worktree-existing` |
| Approval / sandbox | `--approval-mode untrusted\|on-request\|never` (default `on-request`); `--permission-profile <ID>`; `--sandbox-network <MODE>`; `--disable-write`; `--disable-shell`; `--enable-shell-tool` |
| Unsafe bypass | `--yolo` (disables approval and sandbox), `--disable-approval`, `--disable-sandbox`, `--trust-workspace`. **Never by default.** |
| Session resume | `muse resume --last` or `muse resume <session-ref>`; `--session-id <UUID>` |
| MCP config | `muse mcp` (manage servers and OAuth login; subcommands not enumerated); `-c KEY=VALUE` |
| Budget / turns | `--max-model-steps <N>`, `--max-tool-output-bytes <N>` |
| Login status | no status subcommand listed (`muse login`, `muse logout`, `muse auth`). Not run. |

## 2. Hive plugin (`~/claude-plugins/baton/plugins/hive`)

- Codex launch: one `codex exec --json --skip-git-repo-check -s workspace-write -C <cwd> [-c model_provider=..] [-m <model>] -c model_reasoning_effort=<effort, default medium> <task>` with empty stdin. `hooks/register.tsx:109-110`.
- Muse launch: `<bin> exec --json --workspace <cwd> --no-foreign-personal-context --disable-approval --contributor-mode off --reasoning-effort <effort> [--model] <task>`; review mode adds `--disable-write --disable-shell` and takes no locks. Binary defaults to `~/.local/bin/muse`, override `HIVE_MUSE_BIN`. `hooks/register.tsx:155-160`.
- Env overrides: `HIVE_CODEX_MODEL`, `HIVE_CODEX_PROVIDER`, `HIVE_CODEX_EFFORT`, `HIVE_MUSE_BIN`, `HIVE_MUSE_MODEL`, `HIVE_MUSE_EFFORT`.
- Parsing: stdout split on newlines, `JSON.parse` per line. Codex events: `item.started`/`item.completed` (`command_execution`, `file_change`, `agent_message`), `turn.completed.usage`. `hooks/register.tsx:112-131`. Muse events keyed by `payload_type`: `run.output.delta`, `*tool*`, `run.usage`, `run.terminal.completed`. `hooks/register.tsx:175-195`.
- File locks: one atomic `mkdir` per file under `~/.claude/hive/locks`, plus an in-memory `Set`. If any file is taken, returns `LOCKED: <file>` at once instead of waiting. Released in `finally`. `hooks/register.tsx:94-104`, `:135`, `:166-168`, `:199`. No stale-lock TTL found.
- Tokens: summed per run from usage events (`:130`, `:189`). Codex rate limits read from `~/.codex/sessions/YYYY/MM/DD/*.jsonl` (`:236-263`). Muse daily totals from `~/.local/share/muse/sessions` (`:266-282`). Claude limit guard injects a warning message (`:398`).
- Timers: pane clock refresh every 1000 ms (`:334`).
- Lesson for a standalone desktop product: reuse the JSONL-per-event streaming into the UI; keep per-file locks with a fail-fast result; default to `workspace-write`, never bypass flags; read usage from local session files; add a lock TTL and a timeout, which this plugin lacks.

## 3. Environment

| Item | Result |
|---|---|
| macOS | 27.3, arm64 |
| node / npm | v26.10.0 / 11.19.1 |
| rustc | 1.99.1 |
| Xcode | 27.3 (`/Applications/Xcode.app`) |
| git / gh | 2.56.0 / 2.103.3 |
| claude / codex / muse | 2.1.330 / 0.171.0 / 1.5.1 |
| pnpm, docker, supabase, gemini, turbo, eas, tauri-cli, tmux, ollama | not found on PATH, `~/.local/bin`, `~/.cargo/bin`, `/opt/homebrew/bin` |
| Java | `/usr/bin/java` exists on PATH but `/usr/libexec/java_home -V` reports no runtime: effectively not installed |
| Antigravity | not found on PATH (`~/.antigravity/antigravity/bin` is on PATH but `antigravity` is absent); no `/Applications/Antigravity*` |
| Docker / OrbStack | no `/Applications/Docker*` or `/Applications/OrbStack*` |
| iOS simulator runtimes | iOS 26.4, iOS 27.2 (two builds) |
| Rust targets installed | aarch64-apple-darwin, aarch64-apple-ios, aarch64-apple-ios-sim, x86_64-apple-ios, x86_64-pc-windows-msvc |
| Codesigning identities | 3 valid: 2 Apple Development, 1 3rd Party Mac Developer Application (names and team IDs not recorded) |

Side effect to note: `xcrun simctl list runtimes` printed "Install Started ... Install Succeeded" before the list. This was not requested. Check CoreSimulator state if it matters.

## Not checked

- `muse mcp` subcommands and `muse` login status.
- Whether `~/.antigravity` holds a working binary.
- Hive's behaviour on a crashed run (stale locks) and whether any timeout exists beyond process exit.

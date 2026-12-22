# Coding providers: capability and terms matrix

Scope: blueprint v3.3, sections 10, 22.2, 22.3, 23.1, 23.2. Access date for every URL: **2026-12-22**.

Marks: **V** = read on an official page (source tag in brackets). **U** = unverified (not found, search snippet only, third party, or inference).

Method limits: research only. No CLI was installed or run, no login, no API call. Pages were read through a summarising web reader, so re-read the legal pages directly before release. Terms verdicts are an engineering reading, not legal advice.

## 1. Terms and allowed-tool verdicts

Question: may The Hive, a third-party desktop app, launch the official CLI on the user's computer under the user's own subscription login?

| Provider / path | Verdict | What the official text says (paraphrased) | Source |
|---|---|---|---|
| Claude Code binary | **RESTRICTED** (allowed with conditions) | Products may run the unmodified binary if the vendor accepts Commercial Terms, leaves all built-in sign-in methods working, does not pay for, resell or intermediate usage, and each user signs in with their own credentials. Plan limits assume ordinary individual use. | [C1] |
| Claude Agent SDK, or The Hive's own claude.ai login | **RESTRICTED** (not allowed without approval) | "Anthropic does not permit third-party developers to offer Claude.ai login" [C1]. Products built on the SDK must use API keys; no claude.ai rate limits without prior approval. | [C1][C2] |
| Codex CLI (`codex exec`) | **UNCLEAR** | No official page found that permits or forbids a third-party app launching it under a ChatGPT login. Docs recommend API keys for automation. OpenAI terms bar account sharing, automated extraction of output and bypassing rate limits. | [O1][O2][O7] |
| Codex `app-server` with ChatGPT auth | **RESTRICTED** | App-server authentication is stated as never permitted for commercial or hosted services. | [O3] |
| Sign in with ChatGPT (plan usage) | **RESTRICTED** (gated) | Open-source and locally hosted apps can register. Paid or remote apps must file an interest form; commercial access is a limited partner trial. | [O4][O5] |
| Gemini CLI, Google-account OAuth | **UNCLEAR** (and mostly unavailable to individuals) | Third-party software reaching Google's backend through the CLI's OAuth is a violation. Launching the unmodified CLI itself is not addressed. README says free and AI Pro/Ultra moved to Antigravity CLI on 2026-06-18. | [G1][G2][G3] |
| Gemini via API key or Vertex | **ALLOWED** | Named by Google as the supported way to use Gemini from third-party agents. | [G3] |
| Antigravity CLI (`agy`) | **ALLOWED** (with limits) | Terms section 6 permits the unmodified harness through supported interfaces, a third-party UI, headless mode, and as a subagent of another harness. Forbidden: using its OAuth tokens in other software, using it as a raw model proxy, pooling or reselling. | [A1][A2] |
| Kimi Code membership | **RESTRICTED** | Personal interactive use only; non-interactive automation is prohibited, including scripted batch runs. No client-identity spoofing, no repackaging as a service. | [K1] |
| Qwen Code, Alibaba Coding Plan | **RESTRICTED** | Interactive coding tools only; no automated scripts, custom backends or batch calls. Risk: key disabled or subscription suspended. | [Q4] |
| Qwen Code, Alibaba Token Plan | **RESTRICTED** (U: search snippet only) | Same interactive-only rule reported for Token Plan. | [Q5] |
| Qwen account subscription OAuth | **UNCLEAR** | Offered in Qwen Code docs; no terms about third-party launchers found. | [Q2] |
| Z.ai GLM Coding Plan | **RESTRICTED** | Only officially supported tools (ZCode, Claude Code, Codex, OpenCode and others). No direct API calls from your own app, no proxying or sharing, action against automated use on behalf of others. The Hive is not a listed tool. Whether The Hive may launch a listed tool is not addressed. | [Z1][Z3] |
| MiniMax M Plan / Token Plan | **UNCLEAR** | Designed for individual interactive developer use; pay-as-you-go recommended for production. Keys work in compatible tools. No explicit ban on a launcher found. | [M1][M3] |
| DeepSeek (API key only) | **ALLOWED** (inference) | No subscription. Terms: do not share the key or put it in browser or client-side code; the developer answers for downstream apps and users. No ban on a local app using the user's own key found. | [D1][D2] |
| OpenCode | **UNCLEAR** | Third-party runtime. The terms of the backing provider apply to each connection. OpenCode's own licence not checked. | [OC1] |

Design consequences:

- Do not treat a CLI's headless flag as permission. Kimi documents `-p`, yet its guidelines forbid non-interactive automation.
- The Hive should not offer its own claude.ai login, read provider tokens, or proxy plan credentials.
- For Claude Code, do not use `Claude Code` or Anthropic names or logos in The Hive product or feature names [C1][C2].

## 2. Summary matrix

Source tags are in each provider section.

### 2a. Run and connect

| Provider | Official CLI | Login methods | Headless + structured output | MCP client | Resume | Windows |
|---|---|---|---|---|---|---|
| Claude Code | `claude` V[C3] | Subscription OAuth, Console API key, Bedrock/Vertex/Foundry V[C3] | `claude -p --output-format json\|stream-json` V[C4] | `claude mcp add`, `.mcp.json`, `--mcp-config` V[C6] | `--resume`, `--continue` V[C4] | Native + WSL V[C3] |
| Codex | `codex` V[O6] | ChatGPT OAuth, API key V[O1] | `codex exec --json` V[O2] | `codex mcp add`, `config.toml` V[O8] | `codex exec resume` V[O2] | Native V[O9] |
| Gemini CLI | `gemini` V[G1] | Google OAuth, API key, Vertex V[G1] | `gemini -p --output-format json\|stream-json` V[G4] | `mcpServers` in `settings.json` V[G5] | `--resume` V[G5] | Windows settings path V[G5]; full support U |
| Antigravity | `agy` V[A3] | Google OAuth, Gemini API key, Google Cloud ADC V[A4] | `agy -p --output-format json\|stream-json` V[A5] | `agy mcp add` V[A6]; `mcp_config.json` U | `--conversation`, `-c` V[A5] | Native V[A3] |
| Kimi Code | `kimi` V[K2] | OAuth device code, platform API key V[K2] | `kimi -p --output-format stream-json` V[K3] | `~/.kimi-code/mcp.json` V[K4] | `-S`, `-c` V[K3] | Native, needs Git for Windows V[K2] |
| Qwen Code | `qwen` V[Q1] | Qwen subscription OAuth, QwenCloud, ModelStudio plans or key, other providers V[Q2] | `qwen -p --output-format json\|stream-json` V[Q3] | `qwen mcp add` V[Q6] | `--resume`, `--continue` V[Q3] | Installer V[Q1] |
| Z.ai ZCode | Desktop app; official headless CLI **U** | Coding Plan / API key V[Z3] | **U** | `mcp.servers` config U (snippet) [Z4] | **U** | U (snippet) |
| MiniMax Code | `mcode` V[M4] | MiniMax account, BYOK key V[M4] | `mcode exec --output-format stream-json` V[M4] | `mcode mcp login`, `.mcp.json` V[M4] | `--continue` V[M4]; with `exec` U | Native V[M4] |
| DeepSeek Harness | `dsh` V[D5] | API key U; no account login found U | `dsh --profile headless --json` V[D5] | MCP client config U | `--session-id` V[D5] | U |
| OpenCode | `opencode` V[OC3] | Provider keys and logins V[OC1] | `opencode run --format json` V[OC2] | `opencode mcp` V[OC2] | `--session` V[OC2] | Native zip; WSL recommended V[OC3][OC4] |

### 2b. Control and observe

`Roles` is The Hive inference from headless output, MCP and sandbox support (**U** for every row). It is not a provider claim, and terms in section 1 override it.

| Provider | Permission / sandbox flags | Login-status check | Quota machine-readable | Limit / quota signals | Model listing | Roles L/W/R (U) | Billing |
|---|---|---|---|---|---|---|---|
| Claude Code | `--permission-mode`, `--allowedTools`, `--disallowedTools` V[C5] | `claude auth status` (JSON, exit 0/1) V[C5] | Status-line `rate_limits` JSON V[C7]; in `-p` U | `api_retry` error `rate_limit`, `billing_error`, `overloaded` V[C4] | CLI list U; API `GET /v1/models` V[C8] | L W R | Plan limits or API tokens V[C1][C4] |
| Codex | `--sandbox read-only\|workspace-write\|danger-full-access` V[O2] | `codex login status` V[O1] | app-server `account/rateLimits/read` V[O3] (see verdict); `exec` U | `turn.failed`, `error` events V[O2]; `usageLimitExceeded` (app-server) V[O3] | app-server `model/list` V[O3]; API `GET /v1/models` V[O10] | L W R | ChatGPT plan or API tokens V[O1] |
| Gemini CLI | `--approval-mode`, `--yolo`, `--sandbox` V[G5] | U | `/stats` interactive V[G6]; machine form U | `error` object; exit 1, 42, 53 V[G4] | U; API models list U | W R (L) | Code Assist, API or Vertex V[G6] |
| Antigravity | `--mode`, `--sandbox`, `--dangerously-skip-permissions` V[A5][A6] | `agy login --status` V[A4] | `agy usage --json` V[A6] | `status: ERROR`, non-zero exit V[A5]; quota-specific code U | `agy models` V[A6] | L W R | Google plan, AI credits, or key V[A4][A6] |
| Kimi Code | `--yolo`, `--auto`, `--plan` (none combine with `-p`) V[K3] | U (`kimi login` exit code only) V[K3] | `/usage` interactive, console V[K5]; API U | HTTP 429 quota vs transient, 401, 403 V[K6] | `kimi provider list --json` V[K3] | W R (L); interactive only | Membership or platform API V[K1][K2] |
| Qwen Code | `--approval-mode`, `--yolo` (no sandbox) V[Q3] | `/doctor` in session V[Q2] | Console only (Coding Plan) V[Q4] | `terminal_reason: api_error`; exit 53, 55, 130 V[Q3]; plan quota-exceeded messages V[Q4] | U | W R (L) | Plan or API V[Q2] |
| ZCode | U | U | Claude Code plugin / billing page V[Z2]; plugin U (snippet) | HTTP 429 codes 1113, 1302, 1308, 1310, 1313 V[Z5] | U | U | Coding Plan or API V[Z1] |
| MiniMax Code | `--permission` (ask, auto, full) V[M4] | U | `GET /backend/account/token_plan/remains_percent`; `mmx quota` V[M2][M3] | 1002 rate, 1008 balance, 2056 usage limit (snippet, U) [M5] | U | W R (L) | M Plan, credits or pay-as-you-go V[M3] |
| DeepSeek | `--permission-mode`, `--approval-policy` V[D5] | U | `GET /user/balance` V[D3] | 402 balance, 429 rate (snippet) U [D6] | `GET /models` V[D4] | W R (L) | Usage-based balance V[D2][D3] |
| OpenCode | `--auto`; config rules V[OC2] | `opencode auth list --format json` V[OC2] | U | U | `opencode models` V[OC2] | L W R | Backing provider or OpenCode Go V[OC1] |

## 3. Providers

### 3.1 Anthropic Claude Code

- Install V[C3]: `curl -fsSL https://claude.ai/install.sh | bash`; Windows `irm https://claude.ai/install.ps1 | iex`; `npm install -g @anthropic-ai/claude-code`; Homebrew; WinGet.
- Also: `--json-schema`, `--session-id`, `--input-format stream-json` V[C4][C5].
- Security V[C4]: without `--bare`, `claude -p` runs project hooks and project MCP servers even in an untrusted folder. `--bare` does not use the subscription login. The Hive must handle this.
- Subscription use of `claude -p` still draws from plan limits; a separate-credit change was paused V[C9].

Sources: [C1] https://code.claude.com/docs/en/legal-and-compliance · [C2] https://code.claude.com/docs/en/agent-sdk/overview · [C3] https://code.claude.com/docs/en/setup · [C4] https://code.claude.com/docs/en/headless · [C5] https://code.claude.com/docs/en/cli-reference · [C6] https://code.claude.com/docs/en/mcp · [C7] https://code.claude.com/docs/en/statusline · [C8] https://platform.claude.com/docs/en/api/models/list · [C9] https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan

### 3.2 OpenAI Codex CLI

- Install V[O6]: `https://chatgpt.com/codex/install.sh` or `install.ps1`; `npm install -g @openai/codex`; `brew install --cask codex`.
- Also: `--output-schema`, `--ephemeral`, `--ignore-user-config`; default sandbox is read-only V[O2].
- Do not read or copy `~/.codex/auth.json` V[O1].

Sources: [O1] https://learn.chatgpt.com/docs/auth · [O2] https://learn.chatgpt.com/docs/non-interactive-mode · [O3] https://learn.chatgpt.com/docs/app-server · [O4] https://developers.openai.com/siwc/token-sharing-open-source · [O5] https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites · [O6] https://learn.chatgpt.com/docs/codex/cli.md · [O7] https://openai.com/policies/terms-of-use/ · [O8] https://learn.chatgpt.com/docs/extend/mcp · [O9] https://learn.chatgpt.com/docs/windows/windows-sandbox · [O10] https://developers.openai.com/api/reference/resources/models/methods/list

### 3.3 Google Gemini CLI

- Package `@google/gemini-cli`; also Homebrew, MacPorts, npx V[G1].
- README scope: Code Assist Standard/Enterprise, Code Assist for GitHub, paid API and Vertex keys; individual Free/Pro/Ultra moved to `agy`; not optimised for Gemini 4 models V[G1].
- Conflict: the quota and terms pages still list individual and AI Pro/Ultra accounts V[G2][G6]. Treat personal-account support as unavailable until tested.

Sources: [G1] https://github.com/google-gemini/gemini-cli/blob/main/README.md · [G2] https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/tos-privacy.md · [G3] https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/faq.md · [G4] https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/headless.md · [G5] https://github.com/google-gemini/gemini-cli/blob/main/docs/reference/configuration.md · [G6] https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/quota-and-pricing.md

### 3.4 Google Antigravity (IDE and CLI)

- Install V[A3]: `curl -fsSL https://antigravity.google/cli/install.sh | bash`; Windows `irm https://antigravity.google/cli/install.ps1 | iex`.
- Headless needs one earlier sign-in; actions needing approval are soft-denied and the run can still exit 0 V[A5]. Check denials, not only the exit code.
- `agy acp` (ACP server) exists V[A2].

Sources: [A1] https://antigravity.google/terms · [A2] https://antigravity.google/docs/faq · [A3] https://antigravity.google/docs/getting-started/?tab=cli · [A4] https://antigravity.google/docs/install/?tab=cli · [A5] https://antigravity.google/docs/cli/headless/ · [A6] https://antigravity.google/docs/cli/reference/ · [A7] https://antigravity.google/docs/models/

### 3.5 Gemini 4 model names

Carbon, Neon and Hydrogen exist in official docs V[G7][A7].

| Name | ID on Gemini API [G7] | Antigravity plans [A7] | Gemini CLI |
|---|---|---|---|
| Carbon | `gemini-4-carbon` V | AI Pro (paid), Ultra, Enterprise V | U; CLI not optimised for Gemini 4 [G1] |
| Neon | `gemini-4-neon` V | AI Pro (paid), Ultra, Enterprise V | U |
| Hydrogen | `gemini-4-hydrogen` V | All plans V | U |

Also listed: `gemini-helium` (all Antigravity plans) and `gemini-4-argon` (deprecated; existing projects route to Carbon) V[G7]. Official pages do not give the blueprint's role description for Hydrogen (U). Exact `agy` IDs for Carbon and Hydrogen: U; run `agy models`.

[G7] https://aistudio.google.com/docs/models

### 3.6 Moonshot Kimi Code

- Install V[K2]: `irm https://code.kimi.ai/kimi-code/install.ps1 | iex` or `npm install -g @moonshot-ai/kimi-code` (Node 22.19+). Repo https://github.com/MoonshotAI/kimi-code.
- Exit codes in `-p`: 0, 1, 4 V[K3].
- Membership quota and platform API billing are separate; keys and base URLs are not interchangeable V[K6].

Sources: [K1] https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html · [K2] https://www.kimi.com/code/docs/en/kimi-code-cli/guides/getting-started.html · [K3] https://moonshotai.github.io/kimi-code/en/reference/kimi-command.html · [K4] https://moonshotai.github.io/kimi-code/en/customization/mcp.html · [K5] https://www.kimi.com/code/docs/en/kimi-code/membership.html · [K6] https://www.kimi.com/code/docs/en/kimi-code/error-reference.html

### 3.7 Alibaba Qwen Code

- Package `@qwen-code/qwen-code` (Node 22+) or standalone installer V[Q1].
- `qwen auth` subcommand removed; use `/auth` and `/doctor` in session V[Q2].
- Coding Plan Lite can no longer be renewed or upgraded since 2026-04-13 V[Q4].
- Third-party sites say the free Qwen OAuth tier ended 2026-04-15 (U).

Sources: [Q1] https://github.com/QwenLM/qwen-code · [Q2] https://qwenlm.github.io/qwen-code-docs/en/users/configuration/auth/ · [Q3] https://qwenlm.github.io/qwen-code-docs/en/users/features/headless/ · [Q4] https://www.alibabacloud.com/help/en/model-studio/coding-plan-faq · [Q5] https://www.alibabacloud.com/help/en/model-studio/token-plan-faq · [Q6] https://qwenlm.github.io/qwen-code-docs/en/users/features/mcp/

### 3.8 Z.ai GLM / ZCode

- Coding Plan endpoints differ by protocol and from the general API; a wrong endpoint does not use plan quota V[Z3].
- ZCode headless use appears only in community wrappers (U). Do not build the adapter on them.

Sources: [Z1] https://docs.z.ai/legal-agreement/subscription-terms · [Z2] https://docs.z.ai/devpack/overview · [Z3] https://docs.z.ai/devpack/tool/others · [Z4] https://zcode.z.ai/en/docs/mcp-services · [Z5] https://docs.z.ai/api-reference/api-code

### 3.9 MiniMax Code / M Plan (Token Plan)

- Install V[M4]: `npm install -g @minimax-ai/code` or install script. Repo https://github.com/MiniMax-AI/minimax-code.
- Official docs now call the plan M Plan [M1]. Rename and end of Token Plan sales: third-party reports (U).

Sources: [M1] https://platform.minimax.io/docs/m-plan/intro · [M2] https://platform.minimax.io/docs/m-plan/usage-rules · [M3] https://platform.minimax.io/docs/m-plan/faq · [M4] https://github.com/MiniMax-AI/minimax-code · [M5] https://platform.minimax.io/docs/api-reference/errorcode

### 3.10 DeepSeek

- A first-party harness CLI `dsh` exists in the `deepseek-ai` organisation V[D5].
- The API also works in Claude Code, Codex, OpenCode and others through documented settings V[D1].

Sources: [D1] https://api-docs.deepseek.com/quick_start/agent_integrations/claude_code · [D2] https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html · [D3] https://api-docs.deepseek.com/api/get-user-balance · [D4] https://api-docs.deepseek.com/api/list-models · [D5] https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cli-help.md · [D6] https://api-docs.deepseek.com/quick_start/error_codes/

### 3.11 OpenCode

- Package `@opencode/cli`, install script, Homebrew and others V[OC3].
- Documents ChatGPT sign-in, a Claude Agent path that drives the local Claude Code login, and Google AI Ultra pilot sign-in V[OC1]. A third-party tool offering these does not extend the provider's permission to The Hive.

Sources: [OC1] https://opencode.ai/docs/providers/ · [OC2] https://dev.opencode.ai/v2/docs/cli/commands · [OC3] https://opencode.ai/docs/ · [OC4] https://opencode.ai/docs/windows-wsl/

## 4. Blueprint claims to correct

1. Sections 10.3 and 22.2: Gemini CLI is no longer the route for personal Google accounts (Free, AI Pro, Ultra); that is `agy` V[G1].
2. Section 10.4: Antigravity is not only an IDE. It has a CLI with headless JSON, MCP, resume and usage output, and its terms allow dispatch from another harness V[A1][A5][A6].
3. Sections 22.2 and 23.1: Kimi Code cannot be an automated worker on a membership login V[K1]. Alibaba plan keys are also limited to interactive use V[Q4]. Use pay-as-you-go API keys for automation.
4. Sections 22.2 and 23.2: DeepSeek does have a first-party CLI (`dsh`) V[D5]. No account login for it was found, so the warning against inventing one stands.
5. Section 22.2: MiniMax Token Plan is now documented as M Plan V[M1].
6. Section 10.3: the Gemini 4 names are correct but the list is incomplete (Helium; Argon deprecated) V[G7].

## 5. Could not verify

- Whether OpenAI permits a commercial desktop app to launch `codex exec` on a ChatGPT login. Ask OpenAI in writing.
- Whether Anthropic treats The Hive-orchestrated `claude -p` runs as ordinary individual use. Ask Anthropic sales.
- Whether launching a listed tool from The Hive is allowed under the GLM Coding Plan or MiniMax M Plan.
- Terms for Qwen account subscription OAuth; Token Plan terms read directly.
- ZCode official headless CLI, resume, permissions, login check, Windows.
- Login-status command for Gemini CLI, Kimi, MiniMax Code, DeepSeek Harness, ZCode.
- Model listing for Claude Code CLI, Gemini CLI, Qwen Code, MiniMax Code, ZCode.
- Whether Claude Code exposes subscription quota in `-p` mode outside retry events.
- DeepSeek Harness login, MCP client setup, Windows support; DeepSeek and MiniMax error pages read directly.
- OpenCode quota and error signals, licence.
- Gemini API `models.list` page.

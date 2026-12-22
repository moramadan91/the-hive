# Provider connections and adapters

Evidence, sources and dates: `../integrations/coding-providers.md`. Terms verdicts are an engineering reading, not legal advice.

## Starting position per method

Verdicts use the contract values. Everything is checked again just before its adapter is built.

| Provider | Method | Automation | Roles The Hive would offer |
|---|---|---|---|
| Claude Code | CLI login | `conditional`: unmodified CLI, user's own sign-in, all sign-in methods intact, vendor accepts Commercial Terms | Lead, Worker, Reviewer |
| Claude Code | API key | `allowed` | Lead, Worker, Reviewer |
| Codex app-server | **Sign in with ChatGPT**, open source flow | `conditional`: only while The Hive is open source and runs locally | Lead, Worker, Reviewer |
| Codex CLI | Existing ChatGPT login via `codex exec` | `unclear`: offered with acknowledgement, not the default | Lead, Worker, Reviewer |
| Codex CLI | API key | `allowed` | Lead, Worker, Reviewer |
| Codex app-server | Codex's own ChatGPT login | Not used: Sign in with ChatGPT replaces it | none |
| Antigravity CLI `agy` | Google login | `allowed` with limits | Lead, Worker, Reviewer |
| Gemini CLI | Google login | `unclear`, and personal plans moved to `agy` | Worker, Reviewer |
| Gemini CLI | API key or Vertex | `allowed` | Worker, Reviewer |
| Kimi Code | Membership | `prohibited`: interactive personal use only | User terminal only |
| Kimi | Platform API key | `unclear`: not researched separately | Worker, Reviewer |
| Qwen Code | Alibaba Coding Plan | `prohibited` | User terminal only |
| Qwen Code | Alibaba Token Plan | `prohibited` as a precaution: only a search excerpt was seen | User terminal only |
| Qwen Code | Qwen login | `unclear` | Worker, Reviewer |
| Qwen Code | Pay-as-you-go API key | `unclear`: not researched separately | Worker, Reviewer |
| GLM | Coding Plan | `prohibited` as a precaution: the terms do not say whether a launcher of a listed tool is fine | User terminal only |
| MiniMax Code | M Plan | `unclear` | Worker, Reviewer |
| DeepSeek | API key | `allowed` (inference) | Worker, Reviewer |
| OpenCode | Any | Follows the provider behind it, `unclear` if not known | Worker, Reviewer |

"User terminal only" means the user can run that CLI by hand in a Hive terminal, and the router never sees it.

Antigravity's consumer terms allow Google to use interactions, including human review, unless the user changes a setting. The connection screen must say this before the first run.

Role columns are The Hive's proposal from documented headless, MCP and sandbox features. None has been tested.

## CLI login lifecycle

1. **Detect** the executable at known paths and `PATH`. Save path and version. A path inside the project is refused.
2. **Check** login with the documented status command. Where none exists, the state is `unknown`, not `connected`.
3. **Sign in** by opening the provider's own login command in a visible terminal. The Hive does not read the output of that terminal.
4. **Use** the CLI, which reads its own session. The Hive never opens its credential files or keychain items.
5. **Recheck** at start, after an auth error, and when the version changes.
6. **Disconnect** removes The Hive's record. Signing out of the CLI is a separate, explicit choice, because the user also uses it outside The Hive.

Two accounts for one CLI are supported only if the CLI documents separate profile directories.

## API key lifecycle

1. The key is typed into a field in the desktop window, passed once to the runner, and written to the OS keychain. It is never logged, put in a URL, or passed as a process argument.
2. Validate with a free documented endpoint, such as model listing. If there is none, say the key is saved but not verified. Never validate with a paid call.
3. Show billing unit, official billing page and ceilings before the connection can be enabled for automatic routing.
4. `getSecret()` hands the key to the adapter at the moment of use.
5. Delete removes the keychain item. The Hive tells the user to revoke the key at the provider too.

## Keeping four things apart

| Thing | Where | Rule |
|---|---|---|
| Entitlement (may I use it) | `entitlement` | Only the provider's own answer makes it `verified` |
| Quota (how much is left) | usage `subscription_quota`, `rate_limit` | Official source or `unavailable` |
| Billing (who pays) | `billing.source`, usage `api_billing` | Never moves to a paid source without consent |
| The Hive-observed | usage `hive_observed` | Always labelled an estimate |

Spending ceilings are checked before a run against an estimate and during a run against observed use. The Hive cannot guarantee a hard limit at the provider, and says so. The user should also set a limit in the provider's console.

## Before building any adapter

- [ ] Re-read the legal and authentication pages directly, not through a summary, and save the URL and date.
- [ ] Automation under this exact login method is permitted. If not clear, there is a written answer or a user acknowledgement.
- [ ] Naming and logo rules checked.
- [ ] `--help` of the installed version matches the documented flags.
- [ ] Recorded output exists for success, rate limit, quota, expired login, refusal, cancel and crash.
- [ ] The default sandbox and permission flags are named. No bypass flag is used.
- [ ] macOS and Windows checked separately.
- [ ] Quota source is official or shown as unavailable.
- [ ] Billing source is visible before the first run.

## Creative Studio

Same connection model, separate adapter interface, separate workspace. A ChatGPT, Gemini or Meta AI subscription is never treated as API access. Each request needs a consent object that lists the provider, exactly which images leave the computer, and who pays; it is valid for that request only. Results stay local. Checklist for the three providers: `../integrations/image-providers.md`.
Job path: `queued`, `submitting`, `running`, `downloading`, then `succeeded`, `failed` or `cancelled`. `succeeded` requires a file that exists and was decoded.

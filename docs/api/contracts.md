# The Hive shared contracts, version 1

Status: Phase 0 definition. The Zod schemas in `packages/api-contracts/src` are the source of truth; this page explains them.
No router, adapter or transport is implemented yet.

## Rules for every contract

- Fields on the wire are `snake_case`, the same names as the database columns.
- IDs of records are UUIDs. `provider_id` and `agent_id` are slugs such as `claude-code` (`^[a-z0-9][a-z0-9-]{0,63}$`). Times are ISO 8601 UTC strings. Money is an integer number of micros plus an ISO currency code. Never floats, never negative.
- Anything that arrives from another process or device is parsed with a **strict** schema. Unknown keys are rejected, so a sender cannot smuggle a field past the desktop policy check.
- Text has a maximum length, and identifiers are never empty: model ids, commits, branches and versions 200, commands 2 000, provider codes 200. Titles 200, descriptions 20 000, summaries 4 000, log excerpts 8 000 characters.
- No contract has a field for a provider secret. Credentials are only ever referenced by an opaque local reference, and that reference is never in a cloud contract.
- `unknown` is a legal value wherever a provider may not tell us something. Missing data is never replaced by a guess.

## Files

| File | Contents |
|---|---|
| `common.ts` | id, timestamp, money, `PROTOCOL_VERSION = 1`, text limits, relative path |
| `connection.ts` | connection methods, provider connection, cloud projection, model catalog entry, capabilities, usage |
| `errors.ts` | normalized provider errors and what to do about each |
| `task.ts` | task, status machine, runs, checkpoint/handoff |
| `policy.ts` | policy levels, action kinds, approvals |
| `routing.ts` | classification, routing policy, decision, fallback machine, Lead configuration |
| `adapters.ts` | in-process TypeScript interfaces for CLI and API adapters, agent events |
| `remote.ts` | signed command envelope, commands, acknowledgements, events, pairing, version hello |
| `creative.ts` | image requests, results, jobs, assets, consent, image adapter interface |
| `index.ts` | re-exports everything |

## Connection model

A connection is one way for one user to reach one provider on one device. The same provider can have several.

`method`: `cli_login`, `subscription_oauth`, `coding_plan_key`, `api_key`, `cloud_project`, `local_endpoint`.

`runtime_kind`: `first_party_cli`, `third_party_agent`, `direct_api`, `local_model`.

The blueprint lists ten connection states that mix independent facts. We store four separate facts and derive the label:

| Fact | Values |
|---|---|
| `auth_state` | `not_connected`, `connected`, `expired`, `revoked`, `disconnected`, `unknown` |
| `entitlement` | `verified`, `unverified`, `action_required` |
| `availability.state` | `available`, `rate_limited`, `quota_exhausted`, `provider_unavailable`, `restricted` with `until` and `until_source` (`provider`, `user`), either both present or both absent, never null |
| `usage_visibility` | `official_api`, `official_cli`, `user_entered`, `unavailable` |

`connectionDisplayState(connection)` returns the first match, in this order:
`not_connected`, `disconnected`, `auth_expired` (expired or revoked), `restricted`, `action_required`, `provider_unavailable`, `quota_exhausted`, `rate_limited`, `entitlement_unknown` (unverified, or auth unknown), `usage_available` (official API or CLI), `connected_quota_not_exposed` (subscription, free tier or coding plan billing), `connected`.

A connection also has: `id`, `provider_id`, `device_id`, `account_label` (chosen by the user), `runtime_kind`, `runtime_version` (nullable), `enabled`, `enabled_roles` (subset of `lead`, `worker`, `reviewer`, `fallback`), `billing`, `terms`, `credential`, `last_checked_at` (nullable).

- `billing`: `source` is `subscription`, `free_tier`, `coding_plan`, `api_usage`, `cloud_project`, `local` or `unknown`. `isPaidPerUse(source)` is true for `api_usage`, `cloud_project` **and `unknown`**: an unknown bill is treated as a paid one.
- `terms`: whether The Hive may run this connection **as an automated worker**. `verdict` is `allowed`, `conditional`, `prohibited` or `unclear`, with nullable `evidence_url`, `verified_at` and `acknowledged_at`. `termsAllowAutomation(terms)` is true for `allowed`, true for `conditional` and `unclear` only once `acknowledged_at` is set, and always false for `prohibited`. Some plans document a headless flag and still forbid automation, so a CLI flag is never read as permission.
- `credential`: either `{kind: "provider_cli_session"}` (The Hive holds nothing) or `{kind: "os_keychain", ref}`.
- `CloudConnection` is the same object without `credential`. It is strict, so an object that still has `credential` fails to parse.

**Provider definition** (the registry): `id` (slug), `display_name`, `runtime_kind`, `docs_url`, `usage_url` (nullable), and `methods`. Each method has `method`, `billing_sources`, `terms`, `login_check` (`documented_command`, `none`), `quota_readable` (`yes`, `no`, `unknown`) and `platforms` (`macos`, `windows`). Exactly one entry per method. A provider or method that is not in the registry cannot be connected.

**Model catalog entry** = one model through one connection: `id`, `connection_id`, `model_id`, `display_name`, `quality_tier` (`economy`, `standard`, `strong`, `frontier`), `tier_source` (`hive_default`, `user`), `eligible_roles` (`lead`, `worker`, `reviewer`), `capabilities`, `estimated_price` (nullable input/output micros per million tokens plus currency), `verified_at`, `source_url` (nullable).
`capabilities`: `coding`, `tool_use`, `reasoning`, `vision`, `structured_output`, `mcp`, `session_resume`, each `yes`/`no`/`unknown`, and `context_tokens` (nullable).

**Usage snapshot**: `connection_id`, `kind` (`subscription_quota`, `api_billing`, `rate_limit`, `hive_observed`), `source` (`provider_api`, `provider_cli`, `user_entered`, `hive_observed`, `unavailable`), `confidence` (`verified`, `reported`, `estimated`, `unavailable`), nullable `used_percent`, `resets_at`, `amount`, and `captured_at`. Rule enforced by the schema: source `unavailable` carries no numbers, and source `hive_observed` always has confidence `estimated`.

## Errors

`ProviderError`: `category`, `message` (redacted, max 2 000), `retry_after_ms` (nullable), `resets_at` (nullable), `provider_code` (nullable), `occurred_at`.

| Category | Disposition |
|---|---|
| `rate_limit` | `retry_same` |
| `service_overloaded` | `retry_same` |
| `network` | `retry_same` |
| `quota_window_exhausted` | `fallback` |
| `quota_hard_exhausted` | `fallback` |
| `invalid_model` | `fallback` |
| `unsupported_capability` | `fallback` |
| `auth_failed` | `user_action` |
| `permission_denied` | `user_action` |
| `billing_required` | `user_action` |
| `runtime_failure` | `return_to_lead` |
| `code_failure` | `return_to_lead` |
| `provider_refusal` | `return_to_lead` |
| `cancelled` | `stop` |
| `unknown` | `return_to_lead` |

A provider refusal is never routed to another model automatically: that would be shopping around a safety decision.
`retry_same` is bounded to 3 attempts, then becomes `fallback`. Unknown errors are never read as quota exhaustion.

## Task lifecycle

Statuses are the thirteen in the blueprint, in upper case.

| From | To |
|---|---|
| `DRAFT` | `PLANNED`, `CANCELLED` |
| `PLANNED` | `WAITING_APPROVAL`, `QUEUED`, `CANCELLED` |
| `WAITING_APPROVAL` | `QUEUED`, `PLANNED`, `CANCELLED` |
| `QUEUED` | `PREPARING_WORKSPACE`, `BLOCKED`, `CANCELLED` |
| `PREPARING_WORKSPACE` | `RUNNING`, `FAILED`, `CANCELLED` |
| `RUNNING` | `VERIFYING`, `NEEDS_INPUT`, `BLOCKED`, `QUEUED`, `FAILED`, `CANCELLED` |
| `NEEDS_INPUT` | `RUNNING`, `QUEUED`, `FAILED`, `CANCELLED` |
| `BLOCKED` | `QUEUED`, `FAILED`, `CANCELLED` |
| `VERIFYING` | `REVIEW_REQUIRED`, `QUEUED`, `FAILED`, `CANCELLED` |
| `REVIEW_REQUIRED` | `COMPLETED`, `QUEUED`, `FAILED`, `CANCELLED` |
| `FAILED` | `QUEUED` |
| `COMPLETED`, `CANCELLED` | none |

- `RUNNING` to `QUEUED` is a fallback: the run ends, a checkpoint is written, a new run starts.
- An approval that comes up **during** a run is `NEEDS_INPUT` with `pending_approval_id`. `WAITING_APPROVAL` is only for approval before dispatch.
- Pause is `BLOCKED` with `blocked_reason: "user_paused"`. Other reasons: `dependency`, `quota`, `no_eligible_worker`, `consent_required`, `device_restarted`.
- There is no path to `COMPLETED` that skips `VERIFYING` and `REVIEW_REQUIRED`.

`Task`: `id`, `project_id`, `title`, `description`, `acceptance_criteria` (1 to 50 strings), `status`, `blocked_reason` (nullable, required exactly when `BLOCKED`), `pending_approval_id` (nullable), `depends_on` (task ids), `policy_level`, `created_by_device_id`, `created_at`, `updated_at`.

`TaskRun`: `id`, `task_id`, `attempt` (from 1), `model_entry_id`, `role`, `started_at`, `ended_at`, `exit_code`, `outcome` (`succeeded`, `failed`, `cancelled`, `handed_off`), the last four nullable where unfinished, and `error` (nullable `ProviderError`).

`Checkpoint` (the handoff between workers): `id`, `task_id`, `from_run_id`, `base_commit`, `head_commit` (every checkpoint commits the worktree to its own branch, so nothing uncommitted is lost), `branch`, `files_changed` (relative paths), `criteria` (each with `text` and `state`: `met`, `unmet`, `unverified`), `tests` (`command`, `exit_code`, `summary`), `work_done`, `remaining_work`, `reason` (`ProviderError` or null), `created_at`. It has no field for model reasoning or a provider session id, because neither can move between providers.

## Policy and approvals

Levels, in order: `read_only`, `standard`, `elevated`, `critical`.

| Action kind | Level |
|---|---|
| `read_project`, `read_status` | `read_only` |
| `run_agent`, `write_workspace`, `run_tests` | `standard` |
| `install_dependency`, `modify_environment`, `network_command`, `write_outside_worktree`, `enable_paid_billing` | `elevated` |
| `merge_protected_branch`, `push`, `deploy`, `delete_data`, `access_production` | `critical` |

`requiresApproval(action, granted_level)` is true for every critical action whatever the granted level, and for any action above the granted level.

`ApprovalRequest`: `id`, `task_id`, `run_id` (nullable), `action`, `level`, `summary`, `project_id`, `device_id`, `action_digest` (SHA-256 hex of the exact action), `created_at`, `expires_at`. Schema rules: `level` must equal the level in the table, and expiry is after creation.
`ApprovalDecision`: `approval_id`, `action_digest`, `decision` (`approve`, `reject`), `decided_at`. An approval is single use and only valid for the same digest.

## Routing

`TaskClassification`: `task_type` (`explanation`, `documentation`, `small_edit`, `bug_fix`, `test_writing`, `refactor`, `feature`, `architecture`, `security`, `performance`, `deployment`, `other`), `complexity` and `uncertainty` (`low`, `medium`, `high`), `context_tokens`, `required_capabilities` (names from the capability list), `action_kinds`, `risk` (`low`, `medium`, `high`), `reversible`, `latency` (`interactive`, `background`), `verification` (`run_tests`, `independent_review`, both booleans), `minimum_tier`. The acceptance criteria are on the `Task`. Rule: high risk or not reversible requires `independent_review`.

`RoutingPolicy`: `mode` (`automatic`, `manual`), `strategy` (`cost_first`, `quality_first`), `rules` (list of `task_types`, optional `minimum_tier`, `preferred_entry_ids`), `fallback_entry_ids`, `allow_provider_switch`, `paid_connection_ids` (connections the user allowed to spend money), `max_task_cost` and `max_session_cost` (nullable money), `max_parallel_workers` (1 to 8, default 2), `per_connection_limit` (default 1).

`RoutingDecision`: `id`, `task_id`, `dry_run`, `selected_entry_id` (nullable), `candidates` (each `entry_id`, `eligible`, `rejections`), `fallback_entry_ids`, `reason`, `billing_source` (nullable), `estimated_cost` (nullable), `override` (nullable: `by` `user` or `lead`, `reason`), `created_at`.
Rejections: `disabled`, `role_not_enabled`, `role_not_eligible`, `auth`, `entitlement`, `terms`, `unavailable`, `missing_capability`, `capability_unknown`, `context_too_small`, `tier_too_low`, `paid_not_allowed`, `over_budget`, `concurrency`, `provider_switch_disabled`.
Schema rules: the selected entry must be in `candidates` and eligible; an eligible candidate has no rejections and an ineligible one has at least one.

`LeadConfig`: `primary_entry_id`, `backup_entry_ids`, `automatic_failover`, `delegable_task_types`, `may_use_paid`, `may_run_parallel`, `max_task_cost`, `max_session_cost`.

Fallback machine states: `RUNNING`, `RETRY_WAIT`, `CHECKPOINTING`, `REROUTING`, `AWAITING_CONSENT`, `HANDED_OFF`, `STOPPED`.
`RUNNING` to `RETRY_WAIT`, `CHECKPOINTING`, `STOPPED`. `RETRY_WAIT` to `RUNNING`, `CHECKPOINTING`, `STOPPED`. `CHECKPOINTING` to `REROUTING`, `STOPPED`. `REROUTING` to `AWAITING_CONSENT`, `HANDED_OFF`, `STOPPED`. `AWAITING_CONSENT` to `HANDED_OFF`, `STOPPED`. `HANDED_OFF` and `STOPPED` are final for that run.

## Adapters (in-process, desktop only)

A CLI adapter is mostly pure functions. The process manager owns spawning, so an adapter can be tested with recorded output and cannot bypass limits.

- `CliAdapter`: `id`, `provider_id`, `detect()`, `checkAuth()`, `listModels()`, `buildInvocation(request)`, `parseLine(line, stream)`, `classifyExit(result)`.
- `CliInvocation` (schema): `executable` (absolute, POSIX or Windows), `args` (array, never a shell string), `cwd`, `env_allowlist` (names only), `stdin` (nullable), `timeout_ms` (positive).
- `ApiAdapter`: `id`, `provider_id`, `validateConnection()`, `listModels()`, `run(request, signal)` returning an async iterable of events. The key comes through a `getSecret()` function passed in at the call, never a stored value.
- `AgentRunRequest`: `run_id`, `task`, `model_id`, `role`, `worktree_path`, `policy_level`, `instructions`, `checkpoint` (nullable).
- `AgentEvent` (schema): `type` is `started`, `message`, `tool_call`, `output`, `file_changed`, `usage`, `approval_requested`, `needs_input`, `error`, `finished`, each with `run_id`, `seq`, `at` and its own data.

## Remote commands

The phone signs the exact bytes it sends. The cloud can store and route a command, but cannot create or change one.

`SignedCommand`: `payload` (JSON **string**, max 64 KB), `signature` (base64, Ed25519), `key_id` (sender device id). The size limit counts UTF-8 bytes. The signature covers `"hive-command-v1\n" + payload`. Signing the string avoids canonical JSON problems.

`CommandPayload` (what the string parses to): `protocol_version` (literal 1), `request_id`, `sender_device_id`, `target_device_id`, `issued_at`, `expires_at`, `command`. Schema rules: expiry is after issue and at most 24 hours later.

Commands, by `type`:

| Type | Data |
|---|---|
| `agent_task_request` | `project_id`, `agent_id` (nullable: null means the configured Lead), `task` (`title`, `description`, `acceptance_criteria`), `requested_policy` (`read_only`, `standard`, `elevated`) |
| `task_message` | `task_id`, `text` |
| `task_control` | `task_id`, `action` (`pause`, `resume`, `cancel`, `retry`) |
| `approval_decision` | `ApprovalDecision` |

There is no shell command type. `critical` cannot be requested up front.

`CommandAck`: `request_id`, `status` (`accepted`, `rejected`, `duplicate`, `expired`), `reason` (nullable: `bad_signature`, `unknown_device`, `revoked_device`, `wrong_target`, `unsupported_version`, `invalid_payload`, `project_not_allowed`, `policy_denied`, `stale`), `task_id` (nullable), `at`. Rule: `rejected` has a reason and every other status has null. `duplicate` returns the task id of the first delivery if that created one. A client shows "started" only after `accepted`.

`RemoteEvent` (desktop to phone): `event_id`, `device_id`, `project_id`, `task_id`, `seq`, `at`, `protocol_version`, `event`, where `event.type` is `task_status` (`status`), `progress` (`summary`), `log_excerpt` (`text`), `changes` (`files_changed`, `insertions`, `deletions`, `summary`), `verification` (`passed`, `summary`), `approval_requested` (`ApprovalRequest`), `run_assigned` (`provider_id`, `model_id`, `billing_source`, `fallback_reason` nullable).

Pairing:

- `PairingOffer` (in the QR): `version` 1, `pairing_id`, `secret` (32 bytes, base64url), `desktop_device_id`, `desktop_public_key`, `expires_at`.
- `PairingClaim` (phone to desktop through the cloud): `pairing_id`, `mobile_device_id`, `mobile_public_key`, `device_name`, `platform` (`ios`, `android`), `proof` (base64 HMAC-SHA256 with the QR secret over the pairing id and both keys).

Public keys are 32 raw bytes and signatures 64 raw bytes, both standard base64 with padding (44 and 88 characters). The proof is 32 bytes (44 characters).

`VersionHello`: `surface` (`desktop`, `mobile`, `website`), `app_version`, `min_protocol`, `max_protocol`. `negotiateProtocol(a, b)` returns the highest common version or null.

## Creative Studio

Separate from coding agents. Only shared primitives (`common.ts`, connection) are reused.

- `ImageModelCapabilities`: `model_id`, `text_to_image`, `edit`, `max_reference_images`, `aspect_ratios`, `sizes`, `formats`, `transparency`, `async_jobs`, `verified_at`, `source_url`. Unknown values are null.
- `ImageRequest`: `id`, `connection_id`, `model_id`, `operation` (`generate`, `edit`), `prompt`, `reference_asset_ids`, `output` (`aspect_ratio`, `size`, `format`, `count` 1 to 10), `project_id` (nullable), `consent`, `provider_options` (discriminated by `provider`: `openai`, `google`, `meta`; each `options` record for now). Rules: `edit` needs at least one reference, and the consent names the same provider as `provider_options`.
- `TransferConsent`: `provider_id`, `sends_prompt` (literal true), `asset_ids`, `billing_source`, `estimated_cost` (nullable), `confirmed_at`. Rule on the request: the consent asset ids equal the reference asset ids exactly.
- `MediaJob`: `id`, `request_id`, `status` (`queued`, `submitting`, `running`, `downloading`, `succeeded`, `failed`, `cancelled`), `progress_percent` (nullable), `asset_ids`, `error` (nullable), `created_at`, `updated_at`. Rule: `succeeded` needs at least one asset. The whole `MediaJob` is also the progress event.
- `Asset`: `id`, `project_id` (nullable), `relative_path`, `mime_type`, `bytes`, `sha256`, `width`, `height`, `origin` (`generated`, `imported`), `request_id` (nullable), `cloud_synced` (default false), `created_at`.
- `ImageProviderAdapter`: `validateConnection`, `listModels`, `getCapabilities`, `generateImage`, `editImage`, optional `getJobStatus`, `getUsage`.

## Versioning

`PROTOCOL_VERSION` goes up only for a breaking change. Because commands are strict, a **new field or command is a breaking change for commands**. Events may gain new types: a receiver ignores an event type it does not know, after checking the outer envelope. An event with a protocol version the receiver does not support is treated the same way. The desktop supports the current and previous protocol version.

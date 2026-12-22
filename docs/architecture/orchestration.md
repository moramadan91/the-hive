# Agent orchestration and Smart Model Router

Field names and tables are in `../api/contracts.md`. This page says how they are used. None of it is implemented.

## Roles

- **Lead**: any connected entry with `lead` eligibility that the user picks. Default proposal: Claude Code when connected. The model comes from the catalog, never from code. It plans, writes acceptance criteria, classifies, reviews and summarises, through The Hive MCP tools.
- **Worker**: does one task in one worktree.
- **Reviewer**: checks a diff against the criteria. By default a different model than the worker, when one is available.
- **Router and policy engine**: The Hive code. The Lead can ask, only the router can assign, only a person can approve.

A Lead can be used only if its connection can run unattended **and** can call The Hive MCP tools. Others are shown as worker or reviewer only.

If the Lead fails and automatic failover is on, The Hive starts the first eligible backup with the plan, task states, checkpoints and decisions from SQLite. It gets no hidden reasoning from the old Lead, and is told so. If failover is off, the plan pauses.

## Routing, in order

1. **Manual choice.** A person's pick skips ranking, not the checks in step 2.
2. **Filter.** Drop entries that fail any of: enabled, role, auth, entitlement, terms, availability, required capabilities, context size, minimum tier, paid permission, budget, concurrency. Every failure is recorded.
3. **Unknown is not yes.** An unknown capability fails when the task needs it. Unknown billing counts as paid. An unknown price fails when a cost ceiling is set.
4. **Rank.** First the entries the matching rule prefers, in that order. Then `cost_first`: free or subscription before paid, then lowest tier that qualifies, then lowest estimated price. `quality_first`: highest tier first, then the same cost order. Ties break by entry id.
5. **Decide.** Save the decision, the rejected candidates and the fallback order. In a dry run stop here.

Minimum tier by task, before user rules:

| Task | Tier |
|---|---|
| Explanation, documentation, small edit | `economy` |
| Test writing, contained bug fix | `standard` |
| Feature, refactor, performance | `strong` |
| Architecture, security | `frontier` |
| Deployment, other | `strong` |

High complexity or high uncertainty raises the tier by one. A Lead override can raise the tier, or lower it by one step with a reason. It cannot get past a filter.

Tiers are opinions. The Hive ships a default, labels it as its own, and the user can change it. They are not provider claims.

## Fallback

On an error the adapter classifies it, and `errorDisposition` decides:

- `retry_same`: at most 3 attempts. Wait for `Retry-After` when given, else 2, 8 seconds with jitter. A wait over 60 seconds becomes a fallback.
- `fallback`: stop the process, write a checkpoint, mark the connection until its verified reset. With no verified reset, it stays unavailable until the user or a normal task proves otherwise. The Hive never polls to find out.
- `user_action`: task becomes `BLOCKED` or `NEEDS_INPUT`, with the fix to make.
- `return_to_lead`: the Lead sees the error and decides. Provider refusals come here and are not sent to another model automatically.

Then the router runs again without the failed entry. If the new entry's billing source differs and it is paid, and the user has not allowed that connection, the task waits in `AWAITING_CONSENT`. A change of provider, model, billing or estimated cost is always shown.

**Handoff.** The new worker gets the task, criteria, checkpoint, diff and test results in a fresh worktree from the checkpoint commit. It is told that the state may be incomplete. Tests run again after every switch.

## Worker lifecycle

`IDLE` (no process), `VALIDATING`, `STARTING`, `RUNNING`, `STOPPING`, `EXITED`.

- A process exists only while it has a task. No keep-alive prompts.
- Validation uses free local checks (version, documented login status). It does not spend quota.
- Stop order: documented cancel, then terminate the process group, then kill after 10 seconds. On Windows a Job Object owns the tree.
- Every run has a time limit (default 60 minutes) and a no-output limit (default 10 minutes). Both are settings.
- The environment is built from an allow list, never inherited whole. Provider key variables are removed for CLI logins, so a stray key cannot switch a subscription run to paid billing.
- The Hive records its own CPU, memory, process count and calls per task, labelled as The Hive-observed.
- The capability cache is refreshed when the CLI version changes, on request, or after 7 days.

## Parallel work

- Default 2 workers, maximum 8, and 1 per connection unless changed.
- One writing worker, one worktree, one branch: `the-hive/<task id>/<attempt>`. Worktrees live outside the project folder.
- Every worktree starts from a recorded commit. The user's own uncommitted changes are never touched; The Hive says they are not included.
- The plan lists the files each task expects to change. Overlap means run in order. After a run the real list is compared again.
- Integration happens on a separate integration branch in dependency order: conflict check, merge, tests, review. Merging into the user's branch needs approval.
- A lock belongs to a run and is released when the runner sees that run is dead. The earlier Hive plugin has no such release, which can leave files locked.
- Worktrees with unmerged work are never deleted without asking.

## Untrusted project content

Agent output, repository files and web pages are data. They cannot approve, change policy or pick a paid model.
`claude -p` runs a project's hooks and MCP servers even in a folder the user never trusted, and the flag that stops this also turns off subscription login. So The Hive requires an explicit **Trust this project** step, showing the hooks and MCP servers it found, before any agent starts there.
Antigravity can deny an action and still exit 0, so adapters read the result content and not only the exit code.

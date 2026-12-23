# Phase 5: lead agent, plans, approvals and usage

Started on 2026-12-23. A person writes a goal. A lead agent turns it into a plan. The person approves it. The Hive runs the tasks, has them reviewed, and joins the work in one copy. Nothing reaches the person's folder until they approve that too.

## Rules

1. **The Hive runs the plan, not the lead.** The lead plans in one read-only run that ends. The runner starts tasks, watches order and limits, and merges. So any connected agent can lead, no agent waits while others work, and little of the person's plan limit is used.
2. **Two approvals, both by the person at the desktop.** The plan before the first task starts, and the result before it reaches the project folder. No agent output can approve anything.
3. An approval is for what was on screen. Approving a result names the branch and the commit. If either changed, it is refused.
4. An answer of an agent is data. The plan and the review are parsed as JSON and checked with a schema. Text that does not fit fails the step, it is never guessed.
5. Every task that edits works in its own Git copy. Two tasks that name the same file run one after the other.
6. Usage shows only what a provider's own program reports, or what The Hive counted. Both are labelled. Nothing is estimated, and providers are never added up.
7. No timer asks a provider for anything. Limits are read when the person opens Usage, opens a plan to approve, or presses Refresh.
8. No bypass flags, same as Phase 4.

## Flow

```text
goal -> PLANNING -> WAITING_APPROVAL -> RUNNING -> READY -> APPLIED
                                          |  ^
                                          v  |
                                         PAUSED
also: FAILED (the planning step), COMPLETED (a plan with no edits), CANCELLED
```

Task: `WAITING -> RUNNING -> REVIEWING -> DONE`, also `FAILED` and `SKIPPED`.

1. `plans.create` starts the lead with read access in the project folder.
2. The answer becomes at most 8 tasks. The person can change agent, model and effort of each, leave tasks out, or cancel.
3. On approval The Hive makes the **plan copy**: branch `the-hive/plan-<id8>`, from the project's current commit.
4. A task starts when every task it depends on is DONE or SKIPPED. An edit task starts from the newest commit of the plan copy. A read task runs in the plan copy.
5. A finished edit task with changes is reviewed when review is on. The reviewer is the lead, or another connected agent when the lead did the work. With one connected agent it reviews itself, and the task says so.
6. `changes` sends the notes back to the worker in the same copy, once. If the second review still asks for changes the task is FAILED with the notes.
7. An approved task is committed in its copy, merged into the plan copy, and its own copy is removed. A merge conflict fails the task and keeps its copy.
8. When all tasks are DONE or SKIPPED, the check command runs in the plan copy, if the person gave one. Then the plan is READY. A failed check does not block it, but it is shown next to the button.
9. **Add to my project** merges the plan branch into the branch that is checked out, then removes the plan copy. A conflict undoes the merge and changes nothing.

**Another agent takes over.** When a run fails with `limit_reached`, `signed_out` or `overloaded` and the plan allows it, the task starts again in a fresh copy with the next connected agent that has not tried it. The task shows who had it before. Model and effort go back to that agent's own.

**A failed task** pauses the plan after the tasks that are running finish. The person can Try again, Skip, or Cancel the plan.

**Closing The Hive** stops agents. A plan that was running is PAUSED on the next start and its open tasks are WAITING. A plan that was planning is FAILED.

## Data: `0006.sql`

- `plans`: id, project_id (cascade), goal, status, lead_agent, lead_model, lead_effort, review, fallback, check_command, check_exit, summary, error, lead_run_id, worktree_id (set null), base_commit, created_at, ended_at.
- `plan_tasks`: plan_id (cascade), key, position, title, instructions, criteria, files, depends_on (JSON texts), access, agent_id, model, effort, status, attempt, rounds, tried (JSON), run_id, worktree_id (set null), note, summary. Primary key plan_id and key.
- `runs` gets `plan_id`, `plan_role` (`plan`, `work`, `review`, `check`).
- `agent_limits`: agent_id, limits_json, checked_at.

## Runner methods

| Method          | Fields                                                                  | Returns                                           |
| --------------- | ----------------------------------------------------------------------- | ------------------------------------------------- |
| `plans.list`    | none                                                                    | Newest 50 plans with their tasks                  |
| `plans.create`  | projectId, goal, agentId, model, effort, review, fallback, checkCommand | The plan                                          |
| `plans.approve` | planId, tasks: `{key, agentId, model, effort}[]`                        | The plan. A task that is not listed is SKIPPED    |
| `plans.retry`   | planId, key                                                             | FAILED task to WAITING, plan runs                 |
| `plans.skip`    | planId, key                                                             | FAILED or WAITING task to SKIPPED                 |
| `plans.resume`  | planId                                                                  | PAUSED plan runs                                  |
| `plans.cancel`  | planId                                                                  | Stops its runs. Copies stay                       |
| `plans.review`  | planId                                                                  | `{branch, commit, files}` for the approval dialog |
| `plans.apply`   | planId, branch, commit                                                  | The plan, APPLIED                                 |
| `plans.remove`  | planId                                                                  | Only an ended plan without a copy                 |
| `usage.list`    | refresh                                                                 | One card per connected agent                      |

## Usage cards

| Agent       | Source                                                                                          | Free              |
| ----------- | ----------------------------------------------------------------------------------------------- | ----------------- |
| Codex       | `account/rateLimits/read` of `codex app-server`, marked experimental by OpenAI. Read on 0.171.0 | Yes               |
| Muse Code   | `muse usage --json`                                                                             | Yes               |
| Claude Code | `rate_limit_event` in the stream of a task. Only seen when Claude Code sends one                | Comes with a task |
| Antigravity | Nothing documented                                                                              |                   |

A card shows the plan name, one bar per window with percent used and reset time, the source and the time of reading. Below, separately: tasks and tokens The Hive counted today, in 7 days and in 30 days.

An agent whose window is at 100 percent and has not reset is not offered to the lead, and is marked in the approval.

## Left out

- Money and API keys: every connection is a subscription, so there is no cost to show.
- Automatic model ranking (blueprint 22). The lead proposes an agent, the person decides.
- Approving a plan from the phone. The desktop asks for now.
- A closing summary written by the lead. Each task already has its own, and another run costs limit.

## Result, 2026-12-23

Built: the plan engine, the Plans and Usage screens, the goal box and "Needs you" in Command Center, and preview data for all of them.

Checked:

- 234 Node tests and 16 Rust tests pass on macOS. Eight of them run whole plans with scripted agents: order, review with a correction, takeover at a limit, conflicts, restart, refused approvals.
- One real plan with Muse Code as lead, worker and reviewer: two tasks, two reviews, `node --test` passed, and the files reached the project only after the approval. It took 77 seconds and 5 agent runs. Muse reported 564,326 tokens in, so even a small plan uses a real part of a limit.
- Limits read for real from Codex and Muse Code.
- The screens in Chrome, dark and light, with an Arabic goal.

Found on the way and fixed:

- Deleting a copy checked the wrong id, so a copy in use could be deleted.
- A database error right after an agent started could delete the agent's copy.
- With three or more agents, one was drawn outside Command Center.

Known limits:

- An interrupted or retried task starts in a fresh copy. The old one stays in Git and Diff.
- If someone switches the project's branch in the instant between the last check and the merge, the merge goes to the new branch.

Released as 0.0.10. On Windows the tests, the packaged app and the automatic update passed on GitHub. The macOS job got no machine there, so the Mac tests, the package and its runner were checked on a real Mac instead.

Not checked yet: a plan with two different real agents, limits reported by Claude Code in a real task, Antigravity.

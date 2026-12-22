# Phase 7 report

Date: 2026-12-22. Status: **released as 0.0.6, an early preview, for Mac and Windows**. The cloud change `20261224000000_remote.sql` is applied to the live project.

## What was built

- Devices screen: pair a phone with a code, say yes or no to it, remove it, choose what phones may start, and choose the projects.
- The runner pairs phones, checks every signed command and starts, stops or retries tasks. The phone's key is saved on this computer only.
- Tasks of the chosen projects show their short title, status and answer in the cloud, for the phone. A project that is turned off is deleted there, also after a time offline.
- Task Queue shows which phone started a task.
- Claude Code tasks have a choice of model and effort.

The Pair button stays hidden in the app until the phone app exists (phase 8).

## A gap in the earlier design

The desktop was not allowed to read the pairing proof, so no phone could have paired. The new cloud change allows it, for the desktop's own pairings only. It also clears the text of a command as soon as it has an answer.

## Checks

| Check                                                        | Result     |
| ------------------------------------------------------------ | ---------- |
| All tests, with a simulated phone against the real cloud SQL | 186 of 186 |
| Rust tests                                                   | 11 of 11   |
| Types, formatting, app, tour and website builds              | Passed     |
| Devices screen in Chrome with sample data, 760, 960 and wide | Passed     |
| Review by a second agent                                     | 9 findings |

The review found these, all fixed: a command refused as too early could have run later; a slow save could bring back an old sign-in; work could continue under a new account after a switch; a deletion or a status could be lost in a crash; nudges from the cloud could make the runner ask without a pause; the pairing proof did not include the phone's id; folder paths could reach the cloud in a title or an answer.

## Threats

| #   | Where it is tested, or why not                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------ |
| 1   | Forged rows in `remote.test.ts`: unknown and removed phone, wrong signature, wrong target, replay                        |
| 2   | "a denied phone gets nothing", "another account cannot use it"; cloud rules in `schema.test.ts`                          |
| 3   | "a removed phone is out at once". Unlocking the phone belongs to phase 8. Approvals from a phone are always refused      |
| 4   | "a command runs once", and a command refused as too early stays refused                                                  |
| 5   | Expired code, used code, wrong secret and wrong proof tests                                                              |
| 6   | `schema.test.ts`, on every table                                                                                         |
| 7   | `schema.test.ts`: session and device checks. The cached channel only carries nudges, so nothing more is tested           |
| 8   | The policy tests: a phone cannot approve, and cannot get more than the person's setting. Bad code still needs a review   |
| 9   | Not tested: The Hive does not list hooks before the first run yet. Phone tasks run only in projects the person turned on |
| 10  | Agent discovery tests                                                                                                    |
| 11  | Agent adapter tests: arguments are lists, and the task text goes through stdin                                           |
| 12  | "a secret in the title or the answer is removed", "folder paths stay on this computer". Logs are never sent              |
| 13  | Runner tests: token and permissions of the socket                                                                        |
| 14  | Rust test of the list of allowed calls                                                                                   |
| 15  | Signed updates since 0.0.3. No Apple notarization yet                                                                    |
| 16  | Not in this phase: usage and cost come in phase 5                                                                        |
| 17  | `schema.test.ts`: 30 commands a minute. The runner looks at most once a second                                           |
| 18  | Workspace tests                                                                                                          |

## Known limits

- A person who turns a project off while offline and then signs in with another account leaves the old copy in the first account's cloud.
- A title or an answer can name a file, such as `src/app.ts`, or quote code. The screen says so. Full folder paths are removed.
- A folder name with spaces, outside the project, can be removed only in part.

## Not tested yet

- The whole path between a real phone and the live cloud. The pairing, command and task statements ran on the live database in one transaction that was rolled back, and passed. The live Realtime channel refused a stranger. A signed-in join was not tried.
- Windows on a real PC, and automatic updates on Windows.
- Phases 5 and 6 are not built. The owner chose to do this phase first.

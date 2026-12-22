# Phase 3 report

Date: 2026-12-22. Status: **finished on the `phase-3` branch, not released**. The next app version is 0.0.4.

## What was built

- Projects: folder picker, Git branch, shortcuts to the terminal and the changes, remove.
- Task Queue: run a command in the project or in its own Git worktree, with a live log, limits, stop, run again and delete.
- Terminal: real shells in tabs.
- Git and Diff: changed files and their diff, for the project folder or for a copy.
- Agent Manager: finds installed agent programs and their version. It does not read any login.
- Settings for runs, and logs with secrets cut out.
- Every page shows the dot grid of the Command Center. Empty pages also show a glass emblem built around the logo.
- Website: the live window shows the new app, and the page describes 0.0.4.

## Checks

| Check                                                | Result                                      |
| ---------------------------------------------------- | ------------------------------------------- |
| Tests                                                | 136 of 136                                  |
| Tests with Git 2.33 and Git 2.56 on the path         | Passed with both                            |
| Rust tests                                           | 11 of 11                                    |
| Types, formatting, app build, website build          | Passed                                      |
| Typing in a terminal                                 | Worked, real interface and runner in Chrome |
| Run in a separate copy, live log, stop, view changes | Worked, same setup                          |
| Delete a copy with changes                           | Asked first, then deleted the copy          |
| Delete a run, remove a project                       | Worked, same setup                          |
| Website window                                       | Played from start to end and started again  |

## Bugs found by using it

- Deleting a copy failed with Git older than 2.36, which does not have `git worktree list -z`. Fixed.
- The log of a finished run looked empty when it was selected again. Fixed.

## Not tested yet

- These new pages in a packaged 0.0.4 app, on Mac or Windows.
- The Windows build in CI with this code. The branch has not been pushed.
- The last CI run on `main` failed only because GitHub had no free macOS machine.

## Before release

`apps/website/src/lib/release.ts` already says 0.0.4, but its sizes and checksums still belong to 0.0.3. **Do not deploy the website before they are replaced**: the 0.0.4 files do not exist yet, so the download buttons would fail.

1. Push the branch and wait for CI on both systems.
2. Build and sign 0.0.4 as described in the Phase 2 report, then open the packaged app once.
3. Publish the release, then update `release.ts` and `latest.json`.
4. Deploy the website. This also starts the automatic update.

# Phase 3 report

Date: 2026-12-22. Status: **released as 0.0.4 on 2026-12-22** for Mac and Windows.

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

## The packaged app

- Mac: opened on data from 0.0.3 and upgraded it. Adding a project, opening a terminal, a run in its own copy and agent detection worked. No process stayed after quitting.
- Windows: tests and the automatic start test passed in CI.

## Not tested yet

- The new pages on a real Windows PC, and automatic updates on Windows.
- The macOS job in CI. GitHub had no free macOS machine; the same tests pass on a Mac here.

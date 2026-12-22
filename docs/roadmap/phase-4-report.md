# Phase 4 report

Date: 2026-12-22. Status: **released as 0.0.5, an early preview, for Mac and Windows**.

## What was built

- Agent Manager: connect Codex CLI and Claude Code in four steps (install, sign in, read the terms, test). The sign-in runs in the provider's own program.
- Gemini CLI, Antigravity, OpenCode and Muse Code are found and shown as not supported yet.
- Task Queue: give a connected agent a task, with its answer, log, tokens, stop and run again. An agent can read by default. It changes files only when the person allows it, and only in a separate Git copy.
- Hive MCP: Claude Code can hand a task to another connected agent. A run gets its own token, which stops working when the run ends.
- Command Center: connected agents are linked to this computer.
- The dots behind text fade when the pointer is near it.

## Checks

| Check                                           | Result                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| Tests, with fake agent programs                 | 161 of 161                                                          |
| Rust tests                                      | 11 of 11                                                            |
| Types, formatting, app, tour and website builds | Passed                                                              |
| Real Codex task, packaged Mac runner            | Fixed one line in the copy in 12 seconds. The project was untouched |
| Connect flow, tasks, Command Center in Chrome   | Worked with sample data                                             |
| Independent review by Codex                     | One defect, fixed                                                   |
| New screens in the packaged app window          | Agent Manager, connect steps, task report                           |
| Upgrade from 0.0.4                              | On a copy of real data, plus a project and a run: nothing was lost  |
| Tests and app start on Windows, in CI           | Passed                                                              |

## Bugs found on the way

- Stop pressed while an agent was starting did not stop it. Fixed, with a test.
- The new Task Queue had lost delete, copy report and error messages, and choosing a project allowed file changes. Fixed.
- On Windows the sign-in terminal could not start an agent installed as a `.cmd` file, which is how npm installs them. The Windows tests found it. Fixed.
- In a window of the default size the Connect button was cut off. Seen in the packaged app, fixed for every width from 760.

## Not tested yet

- Claude Code handing a task to the real Codex. Claude Code is signed out on this Mac.
- Windows on a real PC, and automatic updates on Windows.

The user guide and the video come at the end of the whole project.

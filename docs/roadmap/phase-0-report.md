# Phase 0 report

Date: 2026-12-22. Status: complete and approved. Recommendations 1 to 3 were accepted, and The Hive is a free open source project, so decision 1 became decision 16 in `../architecture/decisions.md`.

Source of truth: `../product/blueprint-v3.3.md`. The request named `Hive_Dashboard_v1.md`; no such file was found, so the attached v3.3 blueprint was used. Its header says 3.2, and it has two sections numbered 20 and two numbered 21.

## Delivered

| Required                                   | Where                                                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Environment inspection                     | `../integrations/local-cli-inspection.md`                                                                       |
| System architecture and dashboard map      | `../architecture/system.md`, `../architecture/decisions.md`                                                     |
| Monorepo                                   | `../architecture/monorepo.md`, folders in place                                                                 |
| API contracts                              | `../api/contracts.md`, `packages/api-contracts`, tested                                                         |
| Database and access rules                  | `../architecture/database.md`, `../../supabase/migrations/20261222000000_init.sql`, tested on embedded Postgres |
| Security and threat model                  | `../security/security-architecture.md`                                                                          |
| Orchestration, router, fallback, worktrees | `../architecture/orchestration.md`                                                                              |
| Provider connections and adapter contracts | `../architecture/connections.md`, `../integrations/coding-providers.md`                                         |
| Creative Studio contracts and checklist    | `../api/contracts.md`, `../integrations/image-providers.md`                                                     |
| Phase 1 roadmap                            | `phase-1.md`                                                                                                    |

Not done, on purpose: no application, router, adapter, UI, provider call, sign-in, cloud project or commit.

## Environment

macOS 27.3 on Apple silicon, with Node 26.10, Rust 1.99, Xcode 27.3, Claude Code 2.1.330, Codex 0.171 and Muse 1.5.1. No Hive repository existed, so `~/hive` was created.
Missing for Phase 1: a container runtime, a Developer ID certificate, a JDK and Android tools. Gemini CLI and Antigravity are not installed. There is no Windows machine here, so nothing was checked on Windows.

## Where the blueprint is out of date

- Personal Google plans moved from Gemini CLI to Antigravity's CLI, `agy`.
- Antigravity has a headless CLI, and its terms allow another harness to call it. It can be a normal worker, not only an IDE handoff.
- Kimi membership and the Alibaba Coding Plan forbid automated use. They cannot be router workers on a plan login.
- DeepSeek now has its own CLI, `dsh`. No account login was found for it.
- MiniMax Token Plan is now documented as M Plan.

## Risks

| Risk                                                                                                                                                                                                                | Level  | Response                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------ |
| OpenAI's terms for running Codex on a ChatGPT login inside a commercial app are unclear. OpenAI points commercial apps to Sign in with ChatGPT, which has a partner waitlist, and to API keys for programmatic use  | High   | Decision 1                                                               |
| Claude Code may be run by a product only under conditions: unmodified, user's own sign-in, Commercial Terms accepted. Plan limits assume ordinary individual use, and it is not stated whether orchestration counts | High   | Ask Anthropic before public release                                      |
| Signing and notarizing Node inside a Tauri app may fail (open Tauri bug)                                                                                                                                            | High   | First task of Phase 1, Electron as fallback                              |
| Agents run on the user's machine and can be misled by project content                                                                                                                                               | High   | Trust step, provider sandbox, worktrees, approvals. Reduced, not removed |
| Provider commands, plans and terms change often                                                                                                                                                                     | Medium | Adapters, recorded output, recheck list before each build                |
| The scope is very large for one team                                                                                                                                                                                | Medium | macOS first; decision 3                                                  |
| `node:sqlite` is a release candidate                                                                                                                                                                                | Low    | Isolated in one package, Node pinned                                     |

## What the checks do not prove

- Realtime rules in the SQL file have never run, and locks were not tested with real parallel connections. Both are in step 1.3.
- Most provider pages were read through a summarising tool. The Claude Code legal page, Antigravity terms, and the Codex authentication and app-server pages were also checked directly.
- Verdicts on terms are an engineering reading, not legal advice.
- Whether the name The Hive is free as a trademark, domain or store name was not researched.

## Decisions for you

| #   | Question                                                                     | Recommendation                                                                                                                                 |
| --- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Is The Hive commercial, or for your own use first? How should Codex connect? | Plan as commercial. Use the ChatGPT login only in your private builds until OpenAI answers in writing. Support API keys for the public release |
| 2   | Tauri with a Node runner, Electron if packaging fails?                       | Yes                                                                                                                                            |
| 3   | Mobile shell in Phase 1, or later with pairing?                              | Later. The macOS product comes sooner and nothing depends on it                                                                                |
| 4   | May the cloud store readable task titles and short summaries?                | Yes for the alpha, only for projects with remote access on. Decide on end-to-end encryption before the mobile release                          |
| 5   | Retention defaults in `database.md`?                                         | Accept                                                                                                                                         |
| 6   | Critical approvals from the phone off by default?                            | Yes                                                                                                                                            |
| 7   | Is the name The Hive final?                                                  | Check the trademark and domain before the public website                                                                                       |

Only 1, 2 and 3 block the start of Phase 1.

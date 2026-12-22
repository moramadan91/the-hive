# Monorepo

A folder with a README and no `package.json` is **reserved**: its purpose is fixed, its code starts in the phase shown.

| Path | Purpose | Phase |
|---|---|---|
| `packages/api-contracts` | Domain types, wire schemas, adapter interfaces, state tables | 0, exists |
| `packages/auth` | The Hive sign-in shared by the clients | 1 |
| `packages/ui` | Design tokens, and components used by two or more web surfaces | 1 |
| `packages/database` | Local SQLite schema and access | 1 |
| `packages/security` | Policy checks, signing, verification, redaction, digests | 3 |
| `packages/terminal` | PTY and process manager | 3 |
| `packages/git-workspaces` | Worktrees, checkpoints, conflict checks | 3 |
| `packages/provider-registry` | Connections, catalog, capability cache | 4 |
| `packages/mcp` | The Hive MCP server | 4 |
| `packages/orchestrator` | Task lifecycle, router, fallback, usage | 5 |
| `packages/creative-studio` | Image jobs and assets | 10 |
| `apps/runner` | Local core process | 1 |
| `apps/desktop` | Tauri window | 1 |
| `apps/website` | Next.js site and account portal | 1 |
| `apps/mobile` | Expo app | 1 |
| `integrations/codex-cli`, `claude-code`, `muse-code`, `antigravity` | One adapter each | 4, 8 |
| `supabase` | Migrations, functions, seed | 1 |
| `tests` | Tests that cross packages, including database access rules | 0, exists |

## Dependency rules

1. `api-contracts` depends only on Zod.
2. `packages/*` never import from `apps/*` or `integrations/*`.
3. `integrations/*` import `api-contracts` only. They do not import each other or the process manager.
4. `website` and `mobile` may use only `api-contracts`, `auth` and `ui`. Anything that touches files, processes or keys is desktop only.
5. The desktop webview imports `api-contracts`, `ui` and `auth`. It reaches the runner through messages.
6. One React version for the workspaces. `apps/mobile` is outside them, with its own lock file, because React Native needs its exact React.

## Differences from the blueprint tree

- `core` and `agent-sdk` are inside `api-contracts`. They would be the same types split in three.
- `apps/cloud-api` is replaced by `supabase/functions` and Postgres functions. There is no separate server.
- `usage` is inside `orchestrator`. `notifications` is a Supabase function.
- `image-provider-sdk`, `media-jobs` and `asset-library` are inside `creative-studio` until something else needs them. Its adapters get folders when they are started.
- `openhands`, `goose`, `cline`, `aider` and the section 22 providers get a folder when their adapter starts.

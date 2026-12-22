# Database architecture

Status: Phase 0 definition. The cloud schema is the first Supabase migration at `supabase/migrations/20261222000000_init.sql`. It has not been applied to any project yet.

## Two databases, one owner

|               | Local (desktop)                                                                                                                                                 | Cloud (Supabase Postgres)                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Purpose       | Source of truth for execution                                                                                                                                   | Projection for account, pairing and remote view. An approval or task row here is a display copy; the desktop decides from its own database |
| Holds         | Projects with paths, tasks, runs, full events, logs, worktrees, checkpoints, routing decisions, connections with keychain references, usage, media jobs, assets | Profiles, devices, pairings, project display names, task titles and status, short events, approvals, commands, notifications, audit        |
| Never holds   | Raw secrets                                                                                                                                                     | Raw secrets, source code, local paths, environment values, full terminal history, keychain references                                      |
| Engine        | SQLite, WAL mode, one writer process (`apps/runner`)                                                                                                            | Postgres with RLS on every table                                                                                                           |
| Works offline | Yes                                                                                                                                                             | No                                                                                                                                         |

The runner writes a local change and an `outbox` row in the same SQLite transaction. A sync loop sends outbox rows to the cloud, idempotent by primary key. Execution never waits for it. If the two disagree about a task, local wins. Nothing is mirrored for a project until the user turns on remote access for it.

## Local tables

`projects` (id, name, root_path, default_branch, remote_enabled), `connections`, `model_entries`, `tasks`, `task_dependencies`, `task_runs`, `task_events` (append only, unique `run_id, seq`), `checkpoints`, `worktrees` (path, branch, task_id, state), `approvals`, `routing_policies`, `routing_decisions`, `lead_config`, `usage_snapshots`, `paired_devices` (public key, revoked_at), `seen_requests` (request_id, expires_at, for replay protection), `outbox`, `audit_events`, `media_jobs`, `assets`, `settings`.

JSON columns hold objects that already have a contract schema. Columns that are filtered or joined are real columns. Migrations are numbered SQL files, applied in a transaction at start, after a file copy backup.

## Cloud tables

| Table                                                      | Who writes                                                    | Notes                                                                                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `profiles`, `user_preferences`                             | owner                                                         | Created by a trigger on `auth.users`                                                                               |
| `devices`                                                  | functions only                                                | Name, platform, Ed25519 public key, `last_seen_at`, `revoked_at`. The key never changes: a new key is a new device |
| `device_sessions`                                          | functions only                                                | Maps the Auth `session_id` to a device, so a revoked device loses access at once                                   |
| `device_pairings`                                          | functions only                                                | Stores the hash of the secret, never the secret. Single use, five minutes                                          |
| `device_links`                                             | functions only                                                | Which phone may command which desktop. Revocable                                                                   |
| `projects`                                                 | the desktop that owns it                                      | Display name only                                                                                                  |
| `project_devices`                                          | the desktop                                                   | Which desktops have the project                                                                                    |
| `provider_connections`                                     | the desktop                                                   | Contract type `CloudConnection`. No credential column                                                              |
| `provider_usage_snapshots`                                 | the desktop                                                   |                                                                                                                    |
| `tasks`, `task_runs`, `task_events`, `task_artifacts`      | the desktop                                                   | Events are insert only. Phones read. They change a task only through a command                                     |
| `task_approvals`                                           | the desktop creates; the decision arrives as a signed command |                                                                                                                    |
| `remote_commands`                                          | `submit_command` function                                     | Signed envelope, `status`, `expires_at`, `ack`                                                                     |
| `notifications`, `notification_preferences`, `push_tokens` | functions, owner for preferences and own token                |                                                                                                                    |
| `audit_events`                                             | functions only                                                | Append only                                                                                                        |

Changes from the blueprint list, and why:

- Added `device_links`, `remote_commands`, `push_tokens`. The blueprint flow needs them but does not name them.
- `device_capabilities` is a JSON column on `devices`, and `device_events` is part of `audit_events`. Neither is queried on its own.
- `provider_capabilities` and `model_catalog` stay on the desktop. Entitlement is per connection per device, so a shared cloud catalog would be wrong. A signed static catalog file can come with app updates.
- `task_dependencies` stays local until the phone shows a graph.
- `organizations`, `organization_members` and `project_members` are left out until multi-user work in Phase 11. Every row has `user_id`, and every policy goes through a small set of helper functions, so membership is added in one place.

## Access rules

1. RLS is enabled and forced on every table. No policy means no access. `anon` has no grants.
2. Every owned row has `user_id`, and foreign keys between owned rows are **composite** (`(project_id, user_id)`), so a row can never point at another user's parent even if a policy is wrong.
3. A signed-in user session is not enough. `current_device_id()` maps the JWT `session_id` claim to a live device. Desktop writes require it to be a desktop that is not revoked.
4. The website account page has a session without a device. It can read the profile, preferences, devices and audit log, change the profile and preferences, and revoke devices. It cannot read projects, tasks, connections or usage: a stolen password should not show the user's work. A later web dashboard would need its own decision. It cannot send commands, because it has no signing key.
5. `SECURITY DEFINER` functions set `search_path = ''`, check `auth.uid()` themselves, and have `EXECUTE` revoked from `public` and `anon`.
6. Clients get the publishable key only. The secret key exists only inside Edge Functions.

## Functions

| Function                                                    | Does                                                                                                                                                                                                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `register_device(name, platform, public_key, capabilities)` | Creates the device and binds the current session. Refused if the session was ever bound to a device, so a revoked device cannot re-register itself with a token that is still valid. Platforms: `macos`, `windows`, `ios`, `android` |
| `create_pairing(secret_hash)`                               | Desktop only. Five-minute row. The hash is lower-case SHA-256 hex of the 32 secret bytes                                                                                                                                             |
| `claim_pairing(pairing_id, secret_hash, proof)`             | Phone only, same account. Five wrong tries closes the pairing                                                                                                                                                                        |
| `confirm_pairing(pairing_id, accept)`                       | The offering desktop only. Creates the `device_links` row                                                                                                                                                                            |
| `revoke_device(device_id)`                                  | Any session of the owner. Revokes links, ends the device session, expires pending commands                                                                                                                                           |
| `submit_command(target_device_id, payload, signature)`      | Phone with a live link. Checks issue time (not more than 2 minutes ahead), request id is new, size, expiry (at most 24 hours from issue **and** from now), rate limit of 30 per minute                                               |
| `ack_command(request_id, status, reason, task_id)`          | Target desktop only. One way: a final status never changes                                                                                                                                                                           |
| `record_heartbeat()`                                        | Updates `last_seen_at`                                                                                                                                                                                                               |

The cloud checks identity, link, size, expiry and rate. It does **not** verify the Ed25519 signature: the desktop does, and the desktop is the authority.

## Realtime

One private channel per desktop: `device:<desktop id>`. Only that desktop may send on it. That desktop, and phones with a live link to it, may listen.

A broadcast is only a nudge: a table name and a row id. The receiver then reads the row through RLS. Supabase checks channel access when a client joins and caches the result until the token is refreshed, so a revoked phone could stay on a channel for a while. With nudges it learns nothing it can use, because the row read is refused at once. `submit_command` sends the nudge that wakes the desktop. The desktop also polls for pending commands on reconnect, so a lost nudge is harmless.

## Before Phase 1 applies this

- `FORCE ROW LEVEL SECURITY` also applies to a table owner. The functions depend on their owner having `BYPASSRLS`, which must be confirmed on the real project.
- The block after `-- SUPABASE ONLY` has never run. Test it on a real Supabase stack.
- The embedded test database has one connection, so row locks are not tested under real concurrency.

## Retention

| Data                                                                                        | Kept                                                                                     |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `remote_commands` payload                                                                   | Cleared when the command gets its answer. Unanswered rows: 7 days after the final status |
| `task_events`                                                                               | 30 days                                                                                  |
| `device_pairings`                                                                           | 24 hours                                                                                 |
| `notifications`                                                                             | 30 days                                                                                  |
| `audit_events`                                                                              | 1 year                                                                                   |
| Everything of a deleted account (`delete_account`, needs a sign-in of the last ten minutes) | Removed by cascade; audit rows for that user go too                                      |

These are defaults for approval, listed in the Phase 0 report.

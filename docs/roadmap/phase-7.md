# Phase 7: device pairing and remote control

Approved on 2026-12-22. A phone on the same account can be paired with a desktop, ask it for a task, stop a task and follow its status. The desktop decides everything. The phone app itself is Phase 8, so this phase tests with a simulated phone.

The security design is `../security/security-architecture.md`. The wire format is `packages/api-contracts/src/remote.ts`. Both stay as they are. This file only says what to build.

## Rules

1. Remote access is off for every project until the person turns it on. Remote tasks may only read until the person allows changes. Changes always happen in a separate Git copy.
2. Nothing is sent to the cloud for a project without remote access, or when no phone is paired.
3. The cloud never gets the task text, paths, code or logs. It gets the project name, a short task title, the status and the redacted answer.
4. A failed check never starts anything, and the payload of a command with a bad signature is never logged.
5. The runner opens no port. It polls and listens over an outbound connection.

## Bytes

- Command signature: Ed25519 over the UTF-8 bytes of `"hive-command-v1\n" + payload`.
- Pairing proof: HMAC-SHA256, key = the 32 secret bytes, message = `"hive-pairing-v1\n" + pairing_id + "\n" + desktop_public_key + "\n" + mobile_device_id + "\n" + mobile_public_key`, as standard base64.
- `secret_hash`: lower-case SHA-256 hex of the 32 secret bytes.

## Cloud: `supabase/migrations/20261224000000_remote.sql`

1. `grant select (proof) on public.device_pairings to authenticated`. Without it the desktop cannot check the proof. Row level security already limits the row to the two devices.
2. A `before update` trigger on `remote_commands`: when `ack_at` becomes set, `payload` becomes `'{}'`. The text is not needed after the answer.

## Local: `0005.sql`

- `paired_devices(id TEXT PRIMARY KEY, desktop_device_id TEXT NOT NULL, name TEXT NOT NULL, platform TEXT NOT NULL, public_key TEXT NOT NULL, paired_at TEXT NOT NULL default now, revoked_at TEXT)`
- `seen_requests(request_id TEXT PRIMARY KEY, expires_at TEXT NOT NULL, status TEXT, reason TEXT, task_id TEXT)`
- `runs` gets `remote_device_id TEXT`, `cloud_status TEXT`, `cloud_seq INTEGER NOT NULL DEFAULT 0`.
- A setting `remote_policy`: `read_only` (default) or `standard`.

`request_id` is saved **before** the task starts. After a crash between the two, the command is not run again. That is the safe side.

## Runner: `apps/runner/src/remote.ts`

`account.ts` gives it the signed-in session: device id, public key, and a `call(method, path, body)` that uses a fresh access token. Tokens and the private key stay inside `account.ts`.

**Loop.** It runs only while signed in and with a live paired phone or an open pairing. It reads pending commands for this device every 30 seconds, every 2 seconds while a pairing is open, and at once after a Realtime nudge. The WebSocket is Node's own, private channel `device:<id>`, with a heartbeat, a new access token before the old one ends, and reconnect with growing waits up to 60 seconds. A lost socket only means slower. While phones are paired, the device heartbeat runs every 60 seconds, so a phone can show the desktop as online.

**Commands**, oldest first, one at a time. Checks in the order of the security document. Reasons: 1 `unknown_device` or `revoked_device`, 2 `bad_signature`, 3 `unsupported_version` or `invalid_payload`, 4 `wrong_target`, 5 `stale` or status `expired`, 6 the saved answer again, 7 `project_not_allowed`, 8 `policy_denied`.

| Command                                                | Result                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent_task_request`                                   | A normal agent run. `read_only` reads, `standard` edits in a copy, `elevated` is always `policy_denied`. `agent_id` null means Claude Code if connected, else the first connected agent. An agent that is not connected is `policy_denied`. Never may delegate. The prompt is title, description and criteria |
| `task_control` `cancel`, `retry`                       | Only for agent runs in a project with remote access. Retry follows the policy again and is refused when the text was redacted                                                                                                                                                                                 |
| `pause`, `resume`, `task_message`, `approval_decision` | `policy_denied`. The runner has no such feature yet                                                                                                                                                                                                                                                           |

A command that expired while the desktop was off gets status `expired`.

**Status to the cloud.** Agent runs of remote projects created after remote access was turned on: a `tasks` row with the run id, title = first line of the task, redacted, 200 characters, and one `task_events` row of type `task_status` per change, with the redacted answer as `summary` at the end. The runner compares `status` with `cloud_status`, so a crash or an offline time only delays it. The `outbox` table is not needed for this. Turning remote access off deletes the project row in the cloud, and its tasks with it.

**Unpairing.** Remove on the desktop sets `revoked_at` locally first, then calls `revoke_device`. The local copy decides, also without internet. Signing out ends every pairing, because the device id is new after the next sign-in. A phone that was revoked on the website is marked revoked here at the next poll.

## Runner methods

Added to `protocol.ts` and to `RUNNER_METHODS` in `apps/desktop/src-tauri/src/main.rs`.

| Method                | Fields               | Returns                                                                    |
| --------------------- | -------------------- | -------------------------------------------------------------------------- |
| `remote.status`       |                      | see below                                                                  |
| `remote.pair_start`   |                      | status. Error `SIGNED_OUT` without an account, `OFFLINE` without the cloud |
| `remote.pair_answer`  | `accept: boolean`    | status                                                                     |
| `remote.pair_cancel`  |                      | status                                                                     |
| `remote.remove_phone` | `phoneId`            | status                                                                     |
| `remote.set_policy`   | `policy`             | status                                                                     |
| `remote.set_project`  | `projectId, enabled` | status                                                                     |

```ts
type RemoteStatus = {
  signed_in: boolean;
  device: string | null;
  connected: boolean; // the last request to the cloud worked
  policy: "read_only" | "standard";
  phones: {
    id: string;
    name: string;
    platform: "ios" | "android";
    paired_at: string;
  }[];
  projects: { id: string; name: string; enabled: boolean }[];
  pairing: null | {
    state: "waiting" | "confirm" | "failed";
    offer: string | null; // JSON of PairingOffer for the QR code, only while waiting
    expires_at: string;
    phone: { name: string; platform: "ios" | "android" } | null; // only in confirm
    error: "expired" | "wrong_proof" | "offline" | null;
  };
};
```

A finished pairing gives `pairing: null` and the phone in `phones`. The secret lives only in memory.

## Screen: Devices

Signed out: a short line and the way to sign in. Signed in:

1. **Pair a phone.** QR code on white, time left, Cancel. Then: phone name and platform, "Allow this phone?", buttons **Don't allow** (focused) and **Allow**. A failure says what happened and offers a new code.
2. **Phones.** Name, platform, date, Remove with a short confirmation.
3. **What phones may do.** Read only, or also change files in a separate copy.
4. **Projects phones can use.** One switch per project, all off. The line above says what the cloud then gets.

A run that came from a phone says "From <phone name>" in Task Queue.

## Done when

1. A simulated phone pairs, starts a read task, starts an edit task after it is allowed, cancels, and sees each status. This runs against the real SQL of the migrations, not a mock of it.
2. Every numbered check above has a test that sends the bad command and shows that nothing started.
3. Every row of the threat table has a test or a written reason in the report.
4. Tests on macOS and Windows pass. One full run against the live cloud, after the owner approves the migration.

Not in this phase: the phone app, push notifications, approvals from the phone, logs and diffs on the phone, follow-up messages, pause.

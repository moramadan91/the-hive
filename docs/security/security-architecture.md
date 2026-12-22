# Security architecture and remote control threat model

## What we protect, in order

1. The user's computer: no one else runs anything on it.
2. Provider sessions and API keys.
3. Source code and local files.
4. The user's money at providers.
5. Account and activity data in the cloud.

## Five identities, never mixed

| Identity | Proof |
|---|---|
| The Hive account | Supabase session |
| Device | Ed25519 key made on that device, plus the session bound to it |
| Provider account | Held by the provider CLI or an API key in the OS keychain |
| Operating system user | Permissions on the local socket and data directory |
| Project access | Local allow list of approved roots, and per-project remote access |

A stolen The Hive session alone cannot run anything: commands need a paired phone's private key.

## Pairing

1. The desktop makes a 32-byte secret and shows a QR code (`PairingOffer`). The cloud stores only a hash of the secret, with a five-minute expiry.
2. The phone, signed in to the same account, scans it. It now has the desktop's public key **from the screen**, not from the cloud.
3. The phone sends its public key and an HMAC made with the QR secret. A cloud that swaps the phone's key cannot make this HMAC.
4. The desktop calculates the HMAC again from its own copy of the secret, the pairing id and both public keys, and compares it in constant time. If it differs, the pairing ends without asking the user. If it matches, it shows the phone's name and platform, and asks. Default is No.
5. On Yes, the desktop saves the phone's public key locally. This local copy is what counts from now on.

The secret is single use, and five wrong tries close the pairing. Phones that cannot scan can type the full secret as grouped text. A short 6-digit code is not offered: the cloud could guess it, which would defeat step 3.

Private keys: desktop in the OS keychain, phone in Expo SecureStore. The phone does not keep the Supabase session and the key in the same item, because SecureStore can refuse values over about 2 KB.

## What the desktop checks on every command, in order

1. `key_id` is a phone in the **local** paired list and not revoked.
2. The signature is valid over the exact payload string. Nothing is parsed before this.
3. The payload matches the strict schema and a supported protocol version.
4. Sender equals `key_id`, and target equals this desktop.
5. Issue time is not more than 2 minutes in the future, and the command is not expired.
6. `request_id` was not seen before. It is saved in the same transaction that creates the task, and kept until after expiry.
7. The project exists, is trusted, and has remote access on.
8. The requested policy is not above what the user allows for remote work. The desktop can lower it, never raise it.
9. For approvals: the approval is open, unexpired, unused, and the digest is the same as the action that would run **now**.

Any failure gives a signed-off reason code to the phone and a local audit entry. The phone never sees more detail than the reason code.

## Approvals

- Levels and actions are in `../api/contracts.md`. Critical actions always ask.
- The digest covers project, command arguments, branch, commit and target. If any of them changes, the approval is void.
- Push, merge, deploy, delete and paid billing are done **by The Hive after approval**, not by the agent, wherever The Hive can take that step over.
- An agent may still try such a command itself. The Hive runs agents with the provider's own sandbox and permission flags and without bypass flags. That is a strong barrier, not a perfect one, and the documentation for users must say so.
- Phone approval of critical actions requires device unlock at that moment, and is off until the user turns it on. There is also a setting to require the desktop for all writes.

## Threats

| # | Threat | Defence | What remains |
|---|---|---|---|
| 1 | Cloud or its operator is compromised and sends commands | Phone signature checked locally | It can drop or delay commands, and read titles and summaries |
| 2 | The Hive account is stolen | Pairing needs the desktop's screen and a Yes on the desktop | The thief reads the device list, can revoke devices, and can register a fake device. A fake device sees and can falsify synced metadata, but no paired desktop obeys it. New devices are shown and notified |
| 3 | Phone is stolen | Device unlock, revoke from website or desktop, critical approvals off by default | Standard tasks until revoked, if the phone is unlocked |
| 4 | Replay or reordering | `request_id` saved, short expiry, one target | None known |
| 5 | QR photographed | Single use, 5 minutes, same account, desktop confirmation | User approves the wrong phone |
| 6 | Another user guesses ids | RLS, composite keys, functions that check ownership | Depends on tests staying in CI |
| 7 | Revoked device still has a valid token | Session bound to device; checked on every row read | A cached Realtime channel leaks row ids until token refresh |
| 8 | Prompt injection in a repository or web page | Agents cannot approve; project trust step; worktree; no secrets in the environment | An agent can write bad code. Review is the defence |
| 9 | Malicious project hooks or MCP config | Trust step lists them before first run | User trusts a bad project |
| 10 | Fake CLI earlier in `PATH` or in the project | Absolute path saved, project paths refused, change of path asks again | A computer that is already compromised |
| 11 | Argument or shell injection | Argument arrays, no shell, text goes through stdin or after `--` | Bugs in the CLI itself |
| 12 | Secrets in logs sent to the cloud | Redaction before saving, only short excerpts sync, log sync is off by default | Unknown secret formats. Redaction is best effort |
| 13 | Another local program uses the socket | Owner-only directory, per-connection token, peer user check | Malware running as the same user is out of scope |
| 14 | Webview is compromised | Strict CSP, no remote content, no keys, small list of Tauri commands | It can request actions, which still need policy |
| 15 | Bad update | Signed updates, signed and notarized builds, protected release key | Theft of the signing key |
| 16 | Surprise costs | Unknown billing is paid, consent on change, ceilings, key variables removed | Estimates can be wrong |
| 17 | Flooding | 30 commands per minute per phone, size limits, Supabase limits | Cloud cost during an attack |
| 18 | Symlink or path tricks leave the worktree | Resolve real paths before The Hive file operations, relative paths in contracts | Agents have their own file access, limited by their sandbox |

## Rules for code

- Strict schema at every boundary. Text limits everywhere.
- Never log a payload that failed a signature check.
- No secret key or signing key in any client bundle. CI checks this.
- Every new cloud table comes with RLS and a cross-user test in the same change.
- Remote control does not ship until every row above has a test or a written reason why not.

## Audit

Pair, revoke, command accepted or rejected, approval, policy change, connection change, trust change, paid run. Local first, a short copy in the cloud. No prompt text and no code.

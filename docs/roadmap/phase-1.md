# Phase 1 roadmap: shared foundation

Starts only after approval. Phase 1 gives a runnable but nearly empty product on every surface: sign in, see your account, see your device. No agents, terminal, router or remote commands.

Time is not estimated, because it depends on the decisions in the Phase 0 report and on certificate and account setup.

## Needed from you first

| Item                                                                                      | For                 |
| ----------------------------------------------------------------------------------------- | ------------------- |
| Answers to the open decisions in `phase-0-report.md`                                      | Everything          |
| A container runtime (OrbStack or Docker) allowed on this Mac                              | Local Supabase, 1.2 |
| A Supabase project you create                                                             | 1.3 and later       |
| A Developer ID Application certificate. This Mac has development and App Store types only | 1.1                 |
| A Google OAuth client                                                                     | 1.3                 |
| A second Mac or a clean macOS virtual machine                                             | 1.1                 |
| Android Studio with an emulator and a JDK, or agreement to test iOS only for now          | 1.7                 |

I create the updater signing key in 1.1 and you store the backup. The update test uses a local file server, so no hosting is needed yet.

## Steps

### 1.1 Prove the desktop packaging (gate)

A throwaway build: Tauri 2, bundled Node 26, `node-pty`, `node:sqlite` and `@napi-rs/keyring`, talking over a local socket.
Done when: a signed and notarized DMG opens on a Mac that has never seen it; one terminal command, one SQLite write and one keychain round trip work; closing the window keeps the runner alive; quitting leaves no process behind; an update from version A to B installs.
If the certificate is not ready, do everything but notarization and keep the gate open.
If it fails after the time box you set, switch to Electron (decision 2).

### 1.2 Tooling and CI

GitHub Actions on macOS and Windows: typecheck, tests, formatting, secret scan, dependency rules from `monorepo.md`. Local Supabase through its CLI.
Done when: a pull request that breaks a type, a test or a dependency rule is red.

### 1.3 Cloud schema and sign-in

The cloud schema is now the first migration at `supabase/migrations/20261222000000_init.sql` (not applied to any project yet). Port the access tests to the real stack and add the Realtime tests and concurrent pairing and acknowledgement. Email and password with verification, Google, reset, sign out. `packages/auth`.
Done when: all access tests pass on real Supabase, including `BYPASSRLS` on the function owner; the advisor shows no security warning.

### 1.4 Runner and local database

`apps/runner` with the socket, version hello, SQLite migrations, outbox and clean shutdown. `packages/database`.
Done when: killing it in the middle of a write loses nothing already confirmed; the socket refuses a client without a token; no TCP port is open.

### 1.5 Desktop shell

Window, navigation from the dashboard map with honest empty states, sign-in through the system browser with PKCE and deep link, device registration, link to the runner. Only the runner refreshes the Supabase session.
Done when: a new user can sign in and see this computer on the account page, and a revoked computer is signed out.

### 1.6 Website shell

Home, download page that says no release yet, login, signup, account with devices and revoke, draft privacy and terms pages marked as draft.
Done when: account routes are refused on the server without a session.

### 1.7 Mobile shell (postponed to the pairing phase)

Expo development build: sign in, list devices, sign out. No commands and no pairing.
Done when: it runs on the iOS simulator and an Android emulator, and the session survives a restart.

### 1.8 Review

Security review of auth, RLS and the socket. Contract changes written down. Demo, then stop for approval.

## Order

1.1 and 1.2 can run together. 1.3 needs 1.2. 1.4 needs 1.1. 1.5 needs 1.3 and 1.4. 1.6 and 1.7 need 1.3 and can run together. 1.8 is last.

## Moved from the blueprint order

- Phase 1 "auth flows" and Phase 2 "email, Google, reset" overlap. Working sign-in is here. Phase 2 keeps profile and settings screens, session management and passkey evaluation.
- The mobile shell is in Phase 1 as the blueprint says, but it is the first thing to postpone if you want the macOS MVP sooner.

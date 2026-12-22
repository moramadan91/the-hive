# Architecture decisions

Date: 2026-12-22. Approved on the same day with the Phase 0 recommendations, plus decision 16.
Facts about tools come from `platform-verification.md` and `../integrations/coding-providers.md`.

## 1. New repository, npm workspaces, no build orchestrator

The Hive lives in its own repository. npm workspaces, TypeScript, Zod 4, the Node test runner. No pnpm, Turborepo or Nx.
Why: npm is installed and Expo supports it. Add a task runner when CI is measurably slow.

## 2. Desktop is a Tauri 2 window over a separate Node process

- `apps/desktop`: the window. React in the webview, a small Rust layer for tray, updater, deep links and starting the runner.
- `apps/runner`: the local The Hive core. It owns SQLite, terminals, agent processes, git, the router, policy checks and the cloud connection.

Why: the shared logic is TypeScript, and the runner must keep working when the window is closed, because a phone may be using it. Tauri keeps the window light and its updater always checks signatures.
Cost: a Node binary and native modules must be signed and notarized inside the app. Tauri has an open bug here (#11992).
**Gate:** the first Phase 1 task proves this on a signed, notarized build. If it cannot be made to work in the time box, use Electron with the same runner. Nothing else in the design changes.
Rejected: everything in Rust (duplicates every contract), Electron from the start (heavier, but the named fallback).

## 3. Node 26 is pinned and shipped as a normal binary

Ship the official `node` executable plus built JavaScript, not a single-executable build, which is still in development and does not cover Intel macOS. `node:sqlite` is a release candidate, so it stays behind the `database` package.

## 4. Local processes talk over a Unix socket or named pipe

The runner opens no TCP port. The socket is in a directory only the user can read. Rust forwards messages between the webview and the socket. The MCP server is a small stdio program that Claude Code starts, and it connects to the same socket with a token limited to one run.

## 5. The desktop is the source of truth, the cloud is a projection

See `database.md`. Local work never waits for the cloud.

## 6. Remote control uses Postgres rows plus Realtime nudges, no custom relay

A command is a durable signed row. Realtime only says "look again". That gives offline queueing, expiry and audit without running a server.
Not supported on purpose: live terminal streaming to the phone. The phone gets excerpts.
Revisit if the 95th percentile from phone submit to desktop acknowledgement is over 2 seconds.

## 7. Commands are signed by the phone and verified by the desktop

Ed25519, over the exact bytes. A cloud breach can then delay or drop commands but not create them. Details in `../security/security-architecture.md`.

## 8. Contracts are Zod schemas in one package

`packages/api-contracts` holds domain types, wire formats and adapter interfaces. Other languages get generated JSON Schema when one needs it.

## 9. CLI adapters are pure, one process manager spawns

An adapter builds arguments and parses lines. It cannot start a process. So limits, environment filtering, timeouts and audit are in one place, and adapters are tested with recorded output.

## 10. The router is deterministic code, not a model

The Lead proposes a classification. The router filters and ranks with fixed rules, and explains itself. The same input gives the same decision, so it can be tested and dry-run. See `orchestration.md`.

## 11. Terms of service are routing data

Every connection stores whether automation is allowed. `prohibited` can never be dispatched. `conditional` and `unclear` need a one-time user acknowledgement that shows the source. A CLI having a headless flag is not permission.

## 12. The Hive never signs in to a provider for the user

The provider's own unmodified CLI does the sign-in, in a visible terminal. The Hive does not use the Claude Agent SDK with a subscription login, because its documentation excludes that. The one exception is Sign in with ChatGPT, see decision 16.

## 13. API keys live in the OS keychain, reached only by the runner

`@napi-rs/keyring`. The webview never receives a key. SQLite holds only a reference.

## 14. Supabase, with publishable and secret keys only

The older `anon` and `service_role` keys are being retired in early 2027, so they are never used. Server code is Postgres functions first, Edge Functions only for calls to the outside (push, email).

## 15. Creative Studio is separate and later

Own adapter interface, own workspace, own consent step. Only shared primitives are reused.

## 16. The Hive is free, open source and non-commercial

Apache License 2.0. Users bring their own accounts. The public text is `../policy/open-source-and-provider-accounts.md`.

This changes the Codex plan. OpenAI documents Sign in with ChatGPT for open source and locally hosted apps, and shows how to run Codex app-server with the token it returns. That is The Hive's main way to use a ChatGPT plan. The Hive then holds an OAuth token that OpenAI issued **to The Hive** for this purpose. It goes in the OS keychain, is refreshed only by the runner, and reaches app-server through its environment as OpenAI documents. The Hive still never touches the Codex CLI's own login files.

Limits in the preview: no hosted Responses tools such as image generation, and app-server must be restarted when the token is renewed. If The Hive is ever sold or hosted, this path must be reviewed first.

## 17. Windows uses a named pipe

The runner listens on `\\.\pipe\the-hive-runner-<user>`. The desktop app checks that the server process belongs to the same Windows user before it sends the token.

Known limit: Node creates the pipe with default permissions, so other users on the same PC can open it for reading. They cannot complete the hello step, because they do not have the token.

## 18. The desktop app updates itself

The app asks `https://thehive-app.vercel.app/updates/latest.json` 15 seconds after it starts and every 6 hours. It downloads a newer version in the background and installs it when the user quits, or at once with "Restart to update". The user can turn the automatic part off. No account data is sent.

Every update is signed with The Hive's own key, separate from Apple and Windows signing. The app refuses a file whose signature or signed version does not match. The private key and its password stay on the owner's Mac. They are not in the repository or in GitHub. If the key is lost, installed apps can no longer update themselves and users must install by hand.

## 19. An ended session loses access at once

Supabase access tokens stay valid until they expire, even after a sign-out. Database rules therefore also check that the session still exists. This costs one indexed lookup.

## 20. No passkeys yet

Supabase passkeys are in beta, and a passkey is bound to the site's domain. Changing the domain makes every passkey useless. Decide again when The Hive has its final domain.

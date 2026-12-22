# Phase 1 report

Date: 2026-12-22. Status: **partly complete**. Everything that needs no outside account is built. The table shows the state when the report was first written. Later work is under "Update" at the end.

| Step                          | State                         | Evidence or what is missing                                                        |
| ----------------------------- | ----------------------------- | ---------------------------------------------------------------------------------- |
| 1.1 Packaging proof           | **Gate open**                 | See below                                                                          |
| 1.2 CI and rules              | Written, never run on GitHub  | There is no remote yet. The dependency and secret checks run locally in `npm test` |
| 1.3 Cloud schema, sign-in     | Migration ready, not applied  | Needs a Supabase project, a container runtime and a Google OAuth client            |
| 1.4 Runner and local database | Done on macOS                 | Killed during writes: nothing confirmed was lost. Token needed. No TCP port        |
| 1.5 Desktop shell             | Works without sign-in         | Sign-in and device registration need 1.3                                           |
| 1.6 Website shell             | Built and opened locally      | Sign-in, reset and device pages never ran against real Supabase                    |
| 1.7 Mobile shell              | Postponed                     | Decision 3                                                                         |
| 1.8 Review                    | Done for the code that exists | Repeat for auth and RLS after 1.3                                                  |

## Packaging proof

Proven on this Mac with an ad-hoc signed app:

- the bundled official Node 26.15.1 (checksum verified) runs under the hardened runtime
- one terminal command, one SQLite write and one keychain round trip from inside the app
- closing the window keeps the runner; quitting stops app and runner; if the app is killed, the runner stops itself
- a killed runner comes back within a second, with its data
- a DMG of 45 MB is produced

Not proven: Developer ID signing, notarization, opening on another Mac, an update from version A to B, Windows, Intel Macs.

**Finding:** Tauri re-signs `externalBin` files with the app's own entitlements. Node then loses `allow-jit` and crashes at start. Node therefore ships as a resource that `prepare-runner.mjs` signs itself.

## Known gaps

- `main.rs` is dense and unformatted, because `rustfmt` is not installed. Format and split it before inviting contributors.
- The website CSP allows inline scripts, which Next.js needs without nonces. Move to nonces before accounts open.
- The privacy and terms pages are drafts.

## Needed from the project owner

1. Developer ID Application certificate, and a second Mac or a clean virtual machine
2. A Supabase project, and OrbStack or Docker on this Mac
3. A Google OAuth client
4. A public repository, so CI can run and the provider messages in `../policy/provider-letters.md` have a link

## Update, 2026-12-22

- Developer ID Application certificate created and installed (expires 2028-01-21). The app and its runner sign with it and start on this Mac. They are not notarized yet.
- Private repository created: `moramadan91/the-hive`. CI passes on macOS.
- Windows: the runner uses a named pipe there. The tests pass, the installer builds, and the installed app starts and reaches its runner on GitHub Windows machines. It is unsigned and has not been tried on a real Windows PC.
- New brand and interface: logo and pattern as vectors in `brand/`, dark and light themes, and a Command Center that draws the runner and projects as a live network in the shape of the brand pattern. It shows real runner data only.
- Supabase project created and the first migration applied: 20 tables, all with row level security. `tests/database/live-rls-check.sql` passed 17 of 17 checks on the live project: two users, a linked phone, the website session, a revoked desktop and the realtime channel. Users and sessions were simulated in SQL and rolled back.
- An anonymous client was refused on 5 tables and on a private device channel.
- A new project has no realtime message partitions until the first client connects. Before that, realtime notifications are lost.
- Google sign-in works on the local website. Email sign-up and password reset are not tested on the live project.
- Website redesigned and published at https://thehive-app.vercel.app. Repository made public with the owner's approval.
- Preview v0.0.1 published for Mac (signed, not notarized) and Windows (unsigned). Checksums are on the download page.
- Sign-in works inside the desktop app. Preview v0.0.2 published.

# Platform verification

Access date for every source: 2026-12-22.

**VERIFIED** = read on the linked official page or official source repository (through a page-summarising fetch tool, so re-read exact strings before pinning them).
**UNVERIFIED** = search excerpt only, third-party source, inference, or not found.
`v2.tauri.app` did not answer, so Tauri docs were read from the official docs source repo.

## Verdict

The stack is buildable. Nothing verified rules it out. The weak point is packaging a Node runtime plus native addons as a signed macOS sidecar.

### Design consequences (inferences, not vendor statements)

1. Ship the official `node` binary, built JS and `node_modules` as resources. Do not use Node SEA. Do not use `externalBin` for Node: tested 2026-12-22, Tauri re-signs it without `allow-jit` and it crashes.
2. Sign every `.node` file and `spawn-helper` yourself before bundling.
3. Give Node at least the `allow-jit` entitlement.
4. Let exactly one process own the Supabase session and refresh it. Two refreshers can trigger reuse detection and end the session.
5. Pin one Node major (26) for the sidecar. `node:sqlite` names differ between 24 and 26.
6. Prototype the signed and notarized sidecar first, before product code.

## 1. Tauri 2

| Fact | Status | Source |
|---|---|---|
| Latest stable `tauri` crate is 2.13.1 (crate updated 2026-12-13). Tauri 3 is in alpha. | VERIFIED | https://crates.io/api/v1/crates/tauri ; https://github.com/tauri-apps/tauri/releases |
| Sidecars use `bundle.externalBin`; each file needs a `-<target-triple>` suffix. | VERIFIED | https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/develop/sidecar.mdx |
| macOS: outside the App Store use a Developer ID Application certificate plus notarization; paid Apple Developer account (99 USD/year). The page says nothing about sidecars or entitlements. | VERIFIED | https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/Sign/macos.mdx |
| Bundler source: external binaries are added to the signing list and get the same entitlements as the app; hardened runtime applies to executables when enabled. | VERIFIED for `dev` branch; UNVERIFIED for 2.13.1 (`dev` may be 3.x) | https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-bundler/src/bundle/macos/app.rs ; .../macos/sign.rs |
| Bundler source: `.node` files in resources are not added to the macOS signing list. | Same caveat | same `app.rs` |
| Open bug: notarization rejects a bundle once `externalBin` sidecars are added (reporter's workaround is a keychain trust change, not confirmed by maintainers). | VERIFIED that the issue is open | https://github.com/tauri-apps/tauri/issues/11992 |
| Windows signing: OV certificate thumbprint (only certificates obtained before 2023-06-01), Azure Key Vault, Azure Artifact Signing, or custom `signCommand`. EV no longer gives instant SmartScreen reputation. | VERIFIED | https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/Sign/windows.mdx |
| Bundler source: unsigned sidecars are signed on Windows when signing is configured; only `.exe` and `.dll` qualify, so `.node` files stay unsigned. | VERIFIED for `dev` branch; UNVERIFIED for 2.13.1 | https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-bundler/src/bundle.rs ; .../bundle/windows/sign.rs |
| Whether you (as individual or company, in your country) can get an Azure Artifact Signing or OV certificate. | UNVERIFIED (not researched) | - |
| Updater plugin requires a signature check; it cannot be disabled. | VERIFIED | https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/plugin/updater.mdx |
| Deep links: on Windows/Linux they arrive as arguments to a new process; macOS cannot register at runtime, so test with the app installed in `/Applications`. | VERIFIED | https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/plugin/deep-linking.mdx |
| Single-instance plugin (desktop) has a `deep-link` feature; register it first. | VERIFIED | same page; https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/plugin/single-instance.mdx |
| Windows ARM64 builds with target `aarch64-pc-windows-msvc`; the NSIS installer itself is x86 under emulation. | VERIFIED | https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/windows-installer.mdx |

## 2. Node.js

| Fact | Status | Source |
|---|---|---|
| v26 entered LTS 2026-10-28 (ends 2029-04-30). v24 in maintenance since 2026-10-20 (ends 2028-04-30). v22 ends 2027-04-30. v27 is alpha; no line is "Current" today. | VERIFIED | https://github.com/nodejs/Release/blob/main/schedule.json ; https://nodejs.org/en/about/previous-releases |
| Latest v26 release shown: 26.15.1. | VERIFIED | https://nodejs.org/en/about/previous-releases |
| `node:sqlite` is Stability 1.2 (release candidate), not stable, on both 24 (since 24.15.0) and 26. No flag needed. | VERIFIED | https://nodejs.org/api/sqlite.html ; https://nodejs.org/docs/latest-v24.x/api/sqlite.html |
| In 26, `DatabaseSync`/`StatementSync` are deprecated aliases of `Database`/`Statement`. | VERIFIED | https://nodejs.org/api/sqlite.html |
| Type stripping is stable. Erasable syntax only (no `enum`, parameter properties), `tsconfig` ignored, no `.tsx`, refuses `.ts` inside `node_modules`. Build to JS for release. | VERIFIED | https://nodejs.org/api/typescript.html |
| Single executable applications are Stability 1.1 (active development). macOS x64 is not supported/tested. Native addons must be written to disk and `dlopen`ed. | VERIFIED | https://nodejs.org/api/single-executable-applications.html |
| Node's own macOS entitlements include `allow-jit`, `allow-unsigned-executable-memory`, `disable-executable-page-protection`, `allow-dyld-environment-variables`, `disable-library-validation`, `get-task-allow`. | VERIFIED | https://github.com/nodejs/node/blob/main/tools/osx-entitlements.plist |
| Minimum set that passes notarization for your app (`get-task-allow` is not suitable for release). | UNVERIFIED | needs a real notarization run |

## 3. node-pty

| Fact | Status | Source |
|---|---|---|
| Stable `latest` is 1.1.0; 1.2.0 is still beta (beta.19). Maintained by Microsoft, active betas. | VERIFIED | https://registry.npmjs.org/node-pty ; https://github.com/microsoft/node-pty/releases |
| 1.1.0 ships prebuilds for darwin-arm64, darwin-x64 (`pty.node`, `spawn-helper`), win32-x64, win32-arm64. No Linux prebuilds (compiles from source). | VERIFIED | https://unpkg.com/node-pty@1.1.0/?meta ; https://registry.npmjs.org/node-pty/1.1.0 |
| Windows needs 10 version 1809 or later; winpty support removed per README (1.1.0 package still contains winpty files). README pairs 1809 with build 18309, but 1809 is usually given as build 17763. | VERIFIED (README, main branch); build number UNVERIFIED | https://github.com/microsoft/node-pty |
| 1.1.0 behaves correctly with Node 26. | UNVERIFIED | test |

## 4. OS credential storage

| Fact | Status | Source |
|---|---|---|
| `@napi-rs/keyring` 2.1.3, released 2026-12-14; binaries for darwin x64/arm64 and win32 x64/arm64 (and Linux). | VERIFIED | https://registry.npmjs.org/@napi-rs/keyring/latest ; https://github.com/Brooooooklyn/keyring-node/releases |
| On Linux it uses Secret Service and silently falls back to kernel keyutils (not persistent storage in the same sense). | VERIFIED fallback; persistence note UNVERIFIED | https://github.com/Brooooooklyn/keyring-node |
| `keytar` repository archived 2022-12-15. Do not use. | VERIFIED | https://github.com/atom/node-keytar |
| Windows credential size limit is enough for your stored session. | UNVERIFIED | test |

## 5. Supabase

| Fact | Status | Source |
|---|---|---|
| Broadcast and Presence support private channels authorised by RLS on `realtime.messages`. Checks run at join and are cached; revocation waits for JWT expiry or refresh. | VERIFIED | https://supabase.com/docs/guides/realtime/authorization |
| Free / Pro limits: connections 200 / 10,000; messages per second 100 / 2,500; broadcast payload 256 KB / 3,000 KB; presence messages per second 20 / 1,000; 100 channels per connection. | VERIFIED | https://supabase.com/docs/guides/realtime/limits |
| Monthly quotas Free: 200 peak connections, 2M messages. Pro: 500 peak connections, 5M messages included (different from the hard limits above). | VERIFIED | https://supabase.com/pricing |
| Free: 500 MB database, 50,000 MAU, 5 GB egress, 1 GB storage, 2 active projects, pauses after 1 week inactive. Pro from 25 USD/month. | VERIFIED | https://supabase.com/pricing |
| Google sign-in with PKCE; desktop returns through a deep link (documented for Flutter desktop, not Tauri). | VERIFIED | https://supabase.com/docs/guides/auth/social-login/auth-google |
| PKCE code is single-use, valid 5 minutes, exchanged where the verifier was created. | VERIFIED | https://supabase.com/docs/guides/auth/sessions/pkce-flow |
| Custom-scheme redirects go in the Redirect URLs allow list. | VERIFIED | https://supabase.com/docs/guides/auth/redirect-urls ; https://supabase.com/docs/guides/auth/native-mobile-deep-linking |
| `session_id` is a required JWT claim. | VERIFIED | https://supabase.com/docs/guides/auth/jwt-fields |
| Refresh tokens rotate (single use, 10 s reuse window); reuse outside it revokes the session. | VERIFIED | https://supabase.com/docs/guides/auth/sessions |
| Asymmetric signing keys: ES256 preferred, RS256 supported, HS256 not recommended. | VERIFIED | https://supabase.com/docs/guides/auth/signing-keys |
| New projects default to ES256. | UNVERIFIED (search excerpt) | https://supabase.com/blog/post-quantum-cryptography-and-your-supabase-project |
| Use `sb_publishable_` / `sb_secret_` keys; `anon` and `service_role` are being deprecated in early 2027. | VERIFIED | https://supabase.com/docs/guides/api/api-keys |
| Full local stack needs a container runtime (OrbStack recommended on macOS). An experimental native runtime exists for sandbox/CI. CLI installs through npm (Node 20+). | VERIFIED | https://supabase.com/docs/guides/local-development/cli/getting-started |
| SQL tests use pgTAP via `supabase test db`. | VERIFIED | https://supabase.com/docs/guides/database/testing |

## 6. Expo

| Fact | Status | Source |
|---|---|---|
| SDK 58 (2026-10-15), React Native 0.88, Node 22.13+. | VERIFIED | https://docs.expo.dev/versions/latest/ ; https://expo.dev/changelog/sdk-58 |
| npm workspaces supported; Metro auto-configured since SDK 52. Duplicate React / React Native / native modules break builds, so keep one React version across desktop and mobile. | VERIFIED (version alignment with desktop is inference) | https://docs.expo.dev/guides/monorepos/ |
| `expo-secure-store` on Android/iOS/tvOS; some older iOS versions reject values above about 2048 bytes. A Supabase session may exceed that. | VERIFIED limit; session size UNVERIFIED | https://docs.expo.dev/versions/latest/sdk/securestore/ |
| Expo push service wraps FCM and APNs. | VERIFIED | https://docs.expo.dev/push-notifications/overview/ |
| Remote push needs a development build since SDK 53 (Expo Go removed it; reference page states it for Android, FAQ generally). | VERIFIED | https://docs.expo.dev/versions/latest/sdk/notifications/ ; https://github.com/expo/expo/blob/main/docs/pages/push-notifications/faq.mdx |
| `expo-camera` scans QR codes and works in Expo Go. | VERIFIED | https://docs.expo.dev/versions/latest/sdk/camera/ |

## 7. MCP

| Fact | Status | Source |
|---|---|---|
| Current spec revision 2026-07-28. Each request carries its protocol version (no handshake); older clients (2025-11-25 and earlier) need the backward-compatibility path. | VERIFIED | https://modelcontextprotocol.io/specification/versioning |
| TypeScript SDK v2: `@modelcontextprotocol/server` and `/client`; server package 2.6.0, Node >= 20, depends on `zod ^4.2.0`. | VERIFIED | https://github.com/modelcontextprotocol/typescript-sdk ; https://registry.npmjs.org/@modelcontextprotocol/server/latest |
| Legacy `@modelcontextprotocol/sdk` 1.32.3 gets fixes for at least six months after 2026-07-27. | VERIFIED | same repo ; https://registry.npmjs.org/@modelcontextprotocol/sdk/latest |
| stdio transport is supported (`@modelcontextprotocol/server/stdio`). | VERIFIED | https://github.com/modelcontextprotocol/typescript-sdk |
| Which revision each target MCP client speaks today. | UNVERIFIED | - |

## 8. Zod

| Fact | Status | Source |
|---|---|---|
| Latest is 4.6.7 (major 4). | VERIFIED | https://registry.npmjs.org/zod/latest |
| Built-in `z.toJSONSchema()`. | VERIFIED | https://zod.dev/json-schema |

# HIVE --- Unified Product & Platform Blueprint

## Website · Desktop · Mobile · Cloud Backend · Multi-Agent Orchestration

**Document type:** Product Requirements Document (PRD) + System
Architecture + Security Model + Delivery Roadmap\
**Product:** HIVE\
**Version:** 3.2 --- Unified Cross-Platform Platform Blueprint\
**Date:** December 2026\
**Primary desktop platforms:** macOS and Windows\
**Mobile platforms:** iOS and Android\
**Web surfaces:** Public marketing website, authenticated account
portal, optional remote dashboard\
**Default lead agent:** Claude Code (user-configurable)\
**Initial agent integrations:** Claude Code, OpenAI Codex CLI, Google
Gemini CLI, Google Antigravity, and extensible third-party agents\
**Cloud foundation candidate:** Supabase\
**Core product principle:** One HIVE identity, securely connected
personal AI providers, and a local execution environment controlled by
the user.

------------------------------------------------------------------------

# 1. Executive vision

Build **HIVE** as an independent, premium, cross-platform AI development
and orchestration platform.

HIVE brings together AI coding agents, provider accounts, models,
project workspaces, terminals, task orchestration, usage information,
and remote project control in one coordinated experience.

The product consists of four connected surfaces:

1.  **HIVE Website** --- public product website, landing page,
    documentation, account entry points, download center, release notes,
    and product information.
2.  **HIVE Desktop** --- installable macOS and Windows application where
    local projects, terminals, coding agents, processes, files, and
    builds actually run.
3.  **HIVE Mobile** --- iOS and Android companion application for
    monitoring work, sending tasks, receiving updates, approving
    actions, and remotely controlling a paired desktop environment.
4.  **HIVE Cloud Backend** --- account identity, device pairing, project
    metadata, secure message routing, notifications, settings sync,
    entitlements, and coordination services.

The desktop app is the trusted execution environment. The mobile app is
a remote control and monitoring client. The cloud backend securely
connects authenticated clients and paired devices but does not
automatically receive project source code or provider credentials.

## Product positioning

**HIVE --- Your AI Development Command Center.**

Suggested tagline:

**One Workspace. Every Agent. Your Workflow.**

HIVE is not a reseller of AI subscriptions and does not merge provider
balances. Users connect their own provider accounts using each
provider's supported authentication and usage mechanisms. All provider
terms, limits, and billing remain separate.

------------------------------------------------------------------------

# 2. Product goals

## 2.1 Primary goals

-   Build an installable desktop application for macOS and Windows.
-   Build companion mobile apps for iOS and Android.
-   Build a public website with a product landing page and download
    center.
-   Provide a HIVE account with email/password and Google sign-in.
-   Use Supabase as the initial candidate for authentication, database,
    realtime messaging, and storage where appropriate.
-   Allow each HIVE user to connect their own AI provider accounts.
-   Keep provider authentication separate from HIVE identity.
-   Support local CLI authentication and official OAuth/API methods
    where providers support them.
-   Make Claude Code the default lead orchestrator.
-   Support Codex CLI as a coding worker, reusing an existing local CLI
    login.
-   Support Gemini CLI as a first-class coding worker.
-   Integrate Google Antigravity through documented and verified
    capabilities.
-   Provide an integrated desktop terminal and process manager.
-   Support multi-agent task planning, delegation, execution, review,
    and approval.
-   Let users monitor and control paired desktop sessions from mobile.
-   Show usage and quota data only when obtained through supported,
    verifiable methods.
-   Keep local source code and terminal execution on the user's computer
    by default.
-   Support a future self-hosted/web control experience without exposing
    local machines directly to the public internet.

## 2.2 Non-goals and constraints

-   HIVE does not bypass provider usage limits or subscriptions.
-   HIVE does not merge Claude, OpenAI, and Google billing into a single
    provider balance.
-   HIVE does not scrape browser cookies or extract private CLI
    credentials.
-   HIVE does not claim that every model in a consumer app is available
    through CLI or API.
-   HIVE does not expose an unrestricted public terminal.
-   HIVE does not run arbitrary remote commands without authorization
    and policy checks.
-   HIVE does not upload full project source code to Supabase by
    default.
-   HIVE does not assume an IDE can be remotely controlled unless a
    documented interface exists.
-   HIVE is not a full video editor in the first release; it
    orchestrates creative coding and rendering workflows.

------------------------------------------------------------------------

# 3. Product ecosystem

``` text
                       HIVE WEBSITE
            Landing Page / Downloads / Docs / Account
                             |
                             v
                       HIVE CLOUD
       Identity / Database / Device Pairing / Realtime
         Notifications / Settings / Access Policies
                    /                 \
                   /                   \
                  v                     v
          HIVE DESKTOP             HIVE MOBILE
          macOS / Windows          iOS / Android
          Local execution          Remote control
          Local projects           Task requests
          Local terminal           Status and approvals
          AI agent adapters        Notifications
          Git / builds             Activity and logs
                  |
                  v
           LOCAL HIVE CORE
      Orchestrator / Process Manager
      Agent Adapters / Workspace Manager
      Terminal / Git / Local Artifacts
                  |
          +-------+--------+
          |       |        |
          v       v        v
        Claude  Codex    Gemini
          |
          +------ Antigravity / other agents
```

The HIVE Cloud backend is the coordination and identity layer. HIVE
Desktop is the local execution authority.

------------------------------------------------------------------------

# 4. HIVE identity and connected provider accounts

This is a foundational architecture requirement.

## 4.1 One HIVE account

Every user must sign in to HIVE before using account-based features.

Supported initial sign-in methods: - Email and password. - Google
sign-in through Supabase Auth. - Email verification. - Password reset. -
Optional passkeys or other identity providers in a later release.

The HIVE account represents the user's identity inside the HIVE
platform. It is not the user's Claude, OpenAI, or Google AI account.

## 4.2 Connected AI accounts

After signing in to HIVE, the user can open **Connections** and connect
provider services individually.

Examples: - Claude Code / Anthropic. - OpenAI Codex CLI. - Google Gemini
CLI. - Google Gemini API / AI Studio. - Google Vertex AI. - Google
Antigravity. - Other supported coding agents and local runtimes.

For each connection, show: - Provider name. - Connection method. -
Connected / disconnected / expired / unknown. - Device where the
connection exists. - Last health check. - Capabilities available through
this connection. - Usage data availability. - Reconnect instructions.

A HIVE account can have multiple paired devices. A local provider CLI
session on one desktop is not automatically transferred to another
desktop.

## 4.3 Authentication separation

Keep these identities separate:

1.  HIVE account identity.
2.  Provider account identity.
3.  Local operating-system user identity.
4.  Paired desktop/device identity.
5.  Project/workspace authorization.

Do not use the HIVE login token as a provider credential. Do not send
provider tokens to the mobile app unless a provider officially requires
a secure OAuth flow and the security architecture has explicitly
approved it.

## 4.4 Local CLI authentication

For local CLI integrations, the user authenticates using the provider's
official CLI on the desktop.

Example: - User signs into Codex CLI once on their Mac. - HIVE detects
the installed Codex CLI and checks its supported login status. - HIVE
runs Codex through the CLI in the user's local session. - HIVE never
reads, copies, exports, or displays the private authentication files.

This preserves the user's existing successful Claude Code → Codex CLI
workflow.

------------------------------------------------------------------------

# 5. HIVE Website

The website is the public home of the product and the entry point for
downloads and account creation.

## 5.1 Website objectives

-   Explain what HIVE does.
-   Demonstrate the product with screenshots and video.
-   Explain the multi-agent workflow.
-   Present supported providers and integrations accurately.
-   Provide macOS and Windows downloads.
-   Provide iOS and Android app links when available.
-   Allow users to create or sign into a HIVE account.
-   Host documentation, changelog, release notes, support, and status.
-   Explain privacy, security, and data handling.
-   Present pricing/plan information if HIVE introduces paid features
    later.

## 5.2 Suggested landing page sections

1.  Hero section: HIVE headline, product description, primary download
    CTA.
2.  Product preview: desktop dashboard screenshots or video.
3.  How HIVE works: connect accounts, choose lead agent, delegate tasks,
    review output.
4.  Multi-agent ecosystem: Claude, Codex, Gemini, Antigravity, and
    additional adapters.
5.  Desktop experience: terminal, projects, agent manager, task queue.
6.  Mobile companion: monitor and control desktop projects remotely.
7.  Security and privacy: local execution, device pairing, approval
    controls.
8.  Platform downloads: macOS and Windows.
9.  Mobile availability: App Store and Google Play when released.
10. Documentation and integrations.
11. FAQ.
12. Footer: company/product details, contact, privacy, terms, status.

## 5.3 Download center

The website must detect or allow selection of: - macOS Apple Silicon. -
macOS Intel, if supported by the release. - Windows x64. - Windows
ARM64, if supported by the release.

Each release should include: - Version. - Release date. - Supported OS
versions. - Installer/package. - File checksum. - Digital
signature/notarization status. - Release notes. - Minimum requirements.

Never serve an unsigned or unverified binary as an official production
release. Sign and notarize macOS releases and sign Windows installers as
part of the release pipeline.

## 5.4 Suggested website routes

``` text
/
 /features
 /how-it-works
 /integrations
 /download
 /download/macos
 /download/windows
 /mobile
 /pricing
 /docs
 /docs/getting-started
 /docs/integrations
 /docs/security
 /changelog
 /status
 /support
 /login
 /signup
 /account
 /privacy
 /terms
```

Authenticated account routes must enforce server-side authorization.
Hiding UI elements is not access control.

------------------------------------------------------------------------

# 6. HIVE Desktop

HIVE Desktop is the main execution environment.

## 6.1 Platforms

-   macOS Apple Silicon.
-   macOS Intel if supported by dependencies and build pipeline.
-   Windows 10/11 x64.
-   Windows ARM64 as a separately verified target.

Do not assume the same terminal, process, path, or credential APIs
behave identically across operating systems.

## 6.2 Core desktop areas

-   Command Center.
-   Projects.
-   Agent Manager.
-   Task Queue.
-   Integrated Terminal.
-   Git and Diff Viewer.
-   Browser/Preview.
-   Usage.
-   Integrations.
-   Device and Remote Access.
-   Settings.

## 6.3 Desktop responsibilities

-   Local filesystem access within approved roots.
-   Local project and Git operations.
-   Agent CLI execution.
-   Interactive terminal sessions.
-   Build and test processes.
-   Local browser preview.
-   Worktree isolation.
-   Local logs and artifacts.
-   Secure provider CLI session usage.
-   Outbound secure connection to HIVE Cloud when remote features are
    enabled.

The desktop application must remain useful when offline. Local tasks
should not require a live HIVE Cloud connection unless they specifically
need cloud coordination.

------------------------------------------------------------------------

# 7. HIVE Mobile --- Remote Companion App

The mobile app is a companion controller for HIVE Desktop, not a full
replacement for a desktop development environment.

## 7.1 Primary purpose

The user can leave their Mac or Windows computer running with HIVE
Desktop open and control or monitor project work from an iPhone or
Android phone.

Example: 1. User opens HIVE Mobile while away from the computer. 2. User
signs in to their HIVE account. 3. User selects a paired desktop. 4.
User sees whether the desktop is online and HIVE is running. 5. User
selects a project. 6. User sends a new task or instruction. 7. HIVE
Cloud securely routes the command to the paired desktop. 8. Desktop
checks authorization and task policy. 9. Desktop runs the approved
agent/CLI locally. 10. Mobile receives task progress, logs summaries,
results, and approval requests.

## 7.2 Mobile features

### Dashboard

-   Paired devices.
-   Online/offline state.
-   Active project.
-   Running tasks.
-   Agent status.
-   Pending approvals.
-   Recent activity.

### Remote task control

-   Create a task.
-   Send follow-up instructions.
-   Ask the lead agent to continue work.
-   Start a supported task.
-   Pause/cancel where supported.
-   Retry failed work.
-   Select a project and worker agent.
-   View task plan and acceptance criteria.

### Monitoring

-   Live task status.
-   Progress events.
-   Agent messages and summaries.
-   Terminal output excerpts.
-   Build/test status.
-   Changed files.
-   Diff summaries.
-   Render job status.
-   Desktop connectivity.

### Approvals

-   Approve or reject a proposed task.
-   Approve or reject a merge/push/deploy request according to policy.
-   Review the action summary before approval.
-   Show what device and project the action affects.

### Notifications

-   Task started.
-   Task completed.
-   Task failed.
-   Agent needs input.
-   Approval required.
-   Desktop disconnected.
-   Render/build completed.

## 7.3 Mobile UX limitations

-   Large code diffs should be summarized first, with an option to
    inspect details.
-   Do not expose a full unrestricted shell to mobile by default.
-   High-risk commands require explicit approval and clear descriptions.
-   The phone should be able to send instructions while the desktop is
    online, but actual execution remains on the desktop.
-   If the desktop is offline, queue a permitted task request or show
    that it cannot be executed until the device reconnects.
-   Do not claim a task has started until the desktop acknowledges it.

## 7.4 Mobile technology

Evaluate a cross-platform framework such as React Native with Expo for
iOS and Android. Confirm native requirements for push notifications,
secure storage, background behavior, and realtime connections.

Mobile app authentication should use the same HIVE identity provider as
the website and desktop.

------------------------------------------------------------------------

# 8. Secure remote control architecture

This is one of the most important parts of HIVE.

## 8.1 Core rule

**HIVE Cloud routes authorized commands; HIVE Desktop executes them
locally.**

The cloud must not expose the user's desktop terminal as a public
internet endpoint.

## 8.2 Recommended connection flow

1.  Desktop signs in to HIVE.
2.  Desktop creates or registers a device identity.
3.  User pairs the phone with the desktop using a short-lived QR code or
    pairing code.
4.  Pairing requires the same HIVE account and explicit confirmation on
    the desktop.
5.  Desktop establishes an outbound authenticated connection to HIVE
    Cloud.
6.  Mobile signs in and selects the paired device.
7.  Mobile sends a typed task request to the cloud.
8.  Cloud validates HIVE user identity, device pairing, project
    permission, and request policy.
9.  Cloud sends the request over the desktop's authenticated outbound
    connection.
10. Desktop validates the message again locally.
11. Desktop checks project access, task policy, and approval
    requirements.
12. Desktop executes through the appropriate local agent adapter.
13. Desktop sends structured progress events and results back through
    the authenticated connection.
14. Mobile receives updates and notifications.

## 8.3 Transport options

Evaluate: - Supabase Realtime for task status, presence, and lightweight
events. - A secure WebSocket or persistent outbound connection for
desktop Runner command delivery. - HTTPS APIs for task creation,
metadata, and approvals. - Push notification services for mobile
notifications.

Do not assume Supabase Realtime alone is the ideal transport for
high-volume terminal streaming or long-lived command execution.
Benchmark and choose the correct transport.

## 8.4 Pairing and device security

-   Use short-lived, single-use pairing codes.
-   Display the device name and OS during pairing.
-   Require explicit desktop confirmation.
-   Bind device identity to the HIVE user and device record.
-   Use revocable device credentials.
-   Rotate credentials securely.
-   Enforce expiration and revocation.
-   Require re-authentication for sensitive actions.
-   Log pairing and revocation events.
-   Allow the user to disconnect a device remotely.
-   Do not rely on a QR code as permanent authentication.

## 8.5 Remote command model

Never send arbitrary shell text directly from mobile into a public
terminal endpoint.

Use typed task messages such as:

``` json
{
  "type": "agent_task_request",
  "request_id": "unique-request-id",
  "device_id": "paired-device-id",
  "project_id": "authorized-project-id",
  "agent_id": "claude-code",
  "task": {
    "title": "Build the pricing page",
    "description": "Implement a responsive pricing page using the existing design system.",
    "acceptance_criteria": [
      "Responsive on desktop and mobile",
      "Uses existing components",
      "Tests pass"
    ]
  },
  "requested_policy": "standard"
}
```

The desktop validates the schema and permissions, converts the request
into a local task, and asks the lead agent to plan or execute it.

This is a conceptual payload. Define and version the final protocol
using runtime schemas.

## 8.6 Approval levels

Define policies such as:

-   **Read-only:** inspect project, status, logs, and summaries.
-   **Standard:** create and run bounded tasks in approved workspaces.
-   **Elevated:** install dependencies, modify environment settings, or
    run commands with broader access.
-   **Critical:** merge to protected branch, push, deploy, delete data,
    or access production.

Critical actions require explicit approval. Elevated actions should be
configurable. The user can require desktop confirmation for all write
tasks if desired.

## 8.7 Desktop offline behavior

-   Show device offline status.
-   Do not claim remote execution started.
-   Permit a queued request only if user policy allows it.
-   Expire stale queued requests.
-   Revalidate authorization and policy when the desktop reconnects.
-   Require fresh approval if the request is stale or materially
    changed.

------------------------------------------------------------------------

# 9. HIVE Cloud Backend and Supabase

Supabase is the initial preferred backend candidate. Verify current
product capabilities, limits, pricing, and security requirements before
production adoption.

## 9.1 Supabase services

Potential use: - Supabase Auth for HIVE account identity. - PostgreSQL
for account, device, project metadata, task metadata, and settings. -
Row Level Security (RLS) for user and organization isolation. - Realtime
for status, presence, and event updates. - Storage for user-authorized
artifacts or screenshots when needed. - Edge Functions for narrowly
scoped server-side actions. - Database migrations and generated types.

Supabase should not become a place where every local project file is
uploaded automatically.

## 9.2 Proposed data model

Core tables:

### Identity

-   `profiles`
-   `user_preferences`
-   `organizations` (future)
-   `organization_members` (future)

### Devices

-   `devices`
-   `device_pairings`
-   `device_sessions`
-   `device_capabilities`
-   `device_events`

### Provider connections

-   `provider_connections`
-   `provider_capabilities`
-   `provider_usage_snapshots`
-   `model_catalog`

Store only safe metadata and supported secure references. Do not put raw
provider CLI tokens or passwords in these tables.

### Projects and tasks

-   `projects`
-   `project_members`
-   `project_devices`
-   `tasks`
-   `task_dependencies`
-   `task_runs`
-   `task_events`
-   `task_approvals`
-   `task_artifacts`

### Notifications and audit

-   `notifications`
-   `notification_preferences`
-   `audit_events`

## 9.3 RLS policies

Every user-owned record must be protected by Row Level Security.

Examples: - Users can read/update their own profile. - Users can read
only their own paired devices. - Users can access only projects they own
or have explicit membership in. - Users can access only tasks belonging
to authorized projects. - Device events must be tied to a paired device
and authorized user. - A user must not be able to guess another user's
device ID and send commands to it. - Server-side service credentials
must never be embedded in desktop or mobile client bundles.

Test RLS with multiple test users and unauthorized access attempts.

## 9.4 Secrets and provider credentials

Preferred default: - Local CLI credentials remain in the provider's own
supported local secure store. - HIVE stores a local reference/status,
not the raw credential. - HIVE-managed API keys use OS secure storage on
desktop and platform secure storage on mobile where appropriate. - If a
provider officially requires a cloud OAuth token, use a dedicated secure
token-vault design with encryption, access restrictions, refresh
handling, and revocation. - Never store raw provider tokens in ordinary
Supabase rows. - Never expose Supabase service-role keys to clients.

## 9.5 Data minimization

By default, cloud metadata may include: - Project display name. - Device
name and OS. - Task title and status. - Agent ID. - Timestamps. - Short
progress summaries. - Approval state.

By default, do not sync: - Entire source repositories. - Full
environment variables. - Provider credentials. - Private local files. -
Full terminal history.

Allow users to explicitly opt into syncing selected artifacts or logs.

------------------------------------------------------------------------

# 10. Agent ecosystem and provider integrations

HIVE must distinguish provider, model, CLI/runtime, agent, and IDE.

## 10.1 Claude Code

Default lead agent.

Responsibilities: - Plan tasks. - Decompose requests. - Delegate via
HIVE MCP. - Review worker results. - Coordinate iterations. - Report
status to the user.

Integration: - Detect installed CLI and version. - Reuse supported local
authentication. - Register HIVE MCP tools. - Preserve provider
permission controls. - Consider the official Agent SDK for future
embedded lead-agent execution only after evaluating authentication and
billing.

## 10.2 OpenAI Codex CLI

Primary coding worker.

Existing workflow to preserve: 1. User signs into Codex CLI once. 2.
Claude Code invokes Codex CLI from its integrated terminal. 3. Codex
uses the existing local authenticated session. 4. Codex executes and
returns results. 5. Claude reviews and continues.

Requirements: - Detect executable and version. - Reuse existing login. -
Never inspect/export/copy credentials. - Inspect `codex exec --help`. -
Use supported non-interactive execution. - Capture logs, exit code,
duration, changed files, tests. - Separate authentication state from
execution availability. - Classify quota, billing, network, auth,
process, and code failures. - Use isolated worktrees. - Never use unsafe
sandbox/approval bypass flags by default.

## 10.3 Google Gemini CLI

First-class worker adapter.

Requirements: - Detect official CLI and version. - Inspect
`gemini --help`. - Use documented authentication. - Reuse supported
cached sign-in where possible. - Support headless execution only where
documented. - Capture structured JSON/JSONL output if supported. -
Detect model availability per access path. - Do not hard-code model
availability. - Distinguish Google account, Gemini CLI, AI Studio API,
and Vertex AI access.

### Gemini 4 models

The product requirements refer to Gemini 4 Carbon, Neon, and Hydrogen.
Model IDs and availability must be verified against current official
documentation and the exact access path.

-   Carbon: advanced and long-horizon coding/analysis.
-   Neon: high-performance coding, multi-step reasoning, multimodal
    agentic workflows.
-   Hydrogen: faster everyday coding and worker tasks.

Do not assume that a consumer Gemini Tasks subscription automatically
grants CLI/API access to these models.

## 10.4 Google Antigravity

Treat as an IDE/agent environment, not the same thing as Gemini CLI.

Integration: - Detect app and version. - Verify CLI capabilities. -
Configure HIVE MCP through documented supported configuration. - Open
project/worktree through a verified method. - Provide visual QA
handoff. - Automate dispatch only if a documented API/CLI supports it.

Do not scrape UI or browser sessions.

## 10.5 Additional open-source agents

Optional adapters: - OpenHands. - Goose. - Cline. - Aider. - OpenCode. -
Ollama or LM Studio-backed workflows where supported.

HIVE must be built independently and must not depend on any one external
orchestration platform.

------------------------------------------------------------------------

# 11. Usage and quota dashboard

The user wants a usage counter for connected services. HIVE must show
only verified information.

Usage data levels: 1. Official provider API. 2. Official CLI
status/output. 3. User-entered plan details. 4. Unavailable.

Each usage card should show: - Provider. - Account label. - Plan label
if known. - Usage/remaining quota if officially exposed. - Reset time if
officially exposed. - Source. - Last updated. -
Verified/reported/estimated status.

Distinguish: - Subscription quota. - API billing. - Rate limits. - Model
context window. - HIVE's own estimated usage.

Never fabricate a remaining balance. Do not combine providers into a
misleading unified balance.

------------------------------------------------------------------------

# 12. HIVE Desktop terminal and process manager

Requirements: - Multiple terminal tabs per project. - macOS zsh/bash
support. - Windows PowerShell/cmd and optional WSL. - Correct
project/worktree working directory. - Interactive PTY sessions. -
Managed agent process sessions. - stdout/stderr streaming. -
Cancellation and termination. - Process status and exit codes. - Secret
redaction. - Configurable history retention. - Exportable run reports.

Keep interactive user terminal sessions distinct from agent-managed
processes.

Do not expose unrestricted terminal access through the public cloud or
mobile client.

------------------------------------------------------------------------

# 13. HIVE project workspace and orchestration

Project view: - File explorer. - Git status. - Diff viewer. - Agent
panel. - Task queue. - Preview panel. - Terminal. - Logs and
artifacts. - Project instructions.

Task lifecycle:

``` text
DRAFT
 -> PLANNED
 -> WAITING_APPROVAL
 -> QUEUED
 -> PREPARING_WORKSPACE
 -> RUNNING
 -> VERIFYING
 -> REVIEW_REQUIRED
 -> COMPLETED

Other states:
FAILED
CANCELLED
BLOCKED
NEEDS_INPUT
```

Parallel execution: - Start with two workers. - Use isolated Git
worktrees. - Detect overlapping files and merge conflicts. - Do not
auto-merge. - Lead agent reviews changes. - User approves consequential
operations.

------------------------------------------------------------------------

# 14. Motion and creative coding workflows

HIVE should support creative coding workflows in addition to
conventional software development.

Potential integrations: - Remotion. - FFmpeg. - Blender Python. -
Lottie. - React/SVG animation. - Browser-based rendering. - Local render
queues.

The mobile app can: - Start an approved render task. - Monitor render
progress. - Receive completion/failure notification. - Preview a
generated output if the artifact is made available safely.

Do not claim a video was rendered unless a real render process completed
and the output file was verified.

------------------------------------------------------------------------

# 15. Recommended technology architecture

Choose technologies based on verified cross-platform process, terminal,
security, and packaging support.

## Website

-   Next.js or another maintained React framework.
-   TypeScript.
-   Shared UI/design tokens with desktop where practical.
-   SEO, metadata, analytics with privacy controls.
-   Supabase Auth integration.

## Desktop

-   Tauri 2 candidate.
-   React + TypeScript + Vite.
-   Native Rust commands for OS-specific functionality where useful.
-   Local orchestration runtime.
-   SQLite local database.
-   OS secure credential storage.
-   Cross-platform PTY/process layer.

## Mobile

-   React Native + Expo candidate.
-   TypeScript.
-   Supabase Auth.
-   Secure device storage.
-   Push notifications.
-   Realtime status updates.
-   Typed remote command API.

## Cloud

-   Supabase Auth.
-   Supabase PostgreSQL.
-   RLS.
-   Realtime for presence and status.
-   Edge Functions for narrowly scoped server operations.
-   Object Storage only for explicitly selected artifacts.
-   Secure WebSocket/Runner transport where required.

## Shared packages

-   Domain types.
-   API contracts.
-   Runtime schemas.
-   Provider/agent interfaces.
-   Task state machine.
-   UI tokens/components.
-   Security policy types.
-   Event protocol.

## Monorepo proposal

``` text
hive/
  apps/
    website/                 # Public landing page + account portal
    desktop/                 # Tauri macOS/Windows app
    mobile/                  # React Native iOS/Android app
    cloud-api/               # Server-side APIs / functions
    runner/                  # Desktop device connection/runtime
  packages/
    core/                    # Domain types and business rules
    api-contracts/           # Typed API and event schemas
    ui/                      # Shared UI components/tokens
    auth/                    # HIVE identity integration
    provider-registry/       # Provider and model catalog
    agent-sdk/               # Agent adapter interfaces
    orchestrator/            # Task graph and lifecycle
    terminal/                # PTY and process abstractions
    git-workspaces/          # Git and worktree manager
    mcp/                     # HIVE MCP server
    usage/                   # Usage interfaces and snapshots
    security/                # Permissions and audit
    database/                # Migrations and repositories
    notifications/           # Push and in-app notifications
  integrations/
    claude-code/
    codex-cli/
    gemini-cli/
    antigravity/
    openhands/
    goose/
    cline/
    aider/
  supabase/
    migrations/
    functions/
    seed/
  docs/
    product/
    architecture/
    security/
    integrations/
    api/
    release/
  scripts/
  tests/
```

The final structure may be adjusted after repository discovery. Maintain
clear separation between cloud, desktop, mobile, and shared domain
packages.

------------------------------------------------------------------------

# 16. Cross-platform and mobile security

## Desktop

-   Localhost-only services by default.
-   OS credential storage.
-   Approved workspace roots.
-   Safe child-process execution.
-   Minimal environment variables.
-   Timeouts and cancellation.
-   Audit logs.
-   Explicit approval for risky actions.

## Mobile

-   Secure storage for HIVE session tokens.
-   Device biometrics as an optional local unlock layer.
-   Short-lived access tokens and refresh-token rotation where
    supported.
-   No provider CLI credentials stored on mobile.
-   No unrestricted shell command interface.
-   Clear device identity and pairing state.

## Cloud

-   RLS on all user-owned tables.
-   Server-side authorization for every device/task operation.
-   No service-role key in client apps.
-   Rate limits and abuse protection.
-   Secure pairing and revocation.
-   Audit trail.
-   TLS.
-   Data minimization.
-   Explicit retention policies.

## Remote runner

-   Outbound authenticated connection only.
-   Short-lived pairing and revocable credentials.
-   Signed/validated command envelopes.
-   Replay protection using request IDs/nonces and timestamps.
-   Per-device authorization.
-   Project allowlists.
-   Policy enforcement on the desktop.
-   Desktop-side revalidation before execution.
-   No direct public inbound terminal port.

------------------------------------------------------------------------

# 17. Website, desktop, and mobile release lifecycle

## Website

-   Public landing page.
-   Documentation.
-   Download links.
-   Release notes.
-   Privacy/terms.
-   Support and status.

## Desktop release

-   Build pipeline for macOS and Windows.
-   Versioned releases.
-   Signed/notarized packages.
-   Checksums.
-   Auto-update manifest and secure update verification.
-   Rollback strategy.
-   Release notes.

## Mobile release

-   iOS App Store distribution.
-   Android Google Play distribution.
-   TestFlight and internal testing tracks.
-   Push notification configuration.
-   Version compatibility with desktop and cloud protocol.

## Version compatibility

Define API and event protocol versions. A mobile app must not send
unsupported commands to an older desktop version. The cloud should
detect compatibility and provide upgrade instructions.

------------------------------------------------------------------------

# 18. Delivery roadmap

## Phase 0 --- Architecture and discovery

-   Inspect repository and development environment.
-   Verify current provider CLIs and MCP capabilities.
-   Decide exact desktop/runtime architecture.
-   Define API/event protocol.
-   Define Supabase schema and RLS.
-   Define device pairing and threat model.
-   Produce architecture decision records.
-   No broad implementation before review.

## Phase 1 --- Shared foundation

-   Monorepo.
-   Shared TypeScript domain packages.
-   API contracts.
-   Supabase project and migrations.
-   Auth flows.
-   Website shell.
-   Desktop shell.
-   Mobile shell.

## Phase 2 --- HIVE identity and account system

-   Email/password signup/login.
-   Google sign-in.
-   Email verification.
-   Password reset.
-   Profiles and settings.
-   RLS tests.
-   Secure session management.

## Phase 3 --- Desktop local execution

-   Project registration.
-   Agent detection.
-   Integrated terminal.
-   Process manager.
-   Local SQLite.
-   Local logs/artifacts.
-   Git/worktree isolation.

## Phase 4 --- Agent integrations

1.  Codex CLI, reusing existing login.
2.  Claude Code and HIVE MCP.
3.  Gemini CLI.
4.  Antigravity MCP and project handoff.
5.  Optional open-source agents.

## Phase 5 --- Orchestrator and dashboard

-   Lead agent.
-   Task planning.
-   Delegation.
-   Worker execution.
-   Parallel tasks.
-   Review.
-   Approvals.
-   Usage cards.

## Phase 6 --- Website and public download center

-   Landing page.
-   Feature pages.
-   Integrations.
-   Documentation.
-   Download center.
-   Release notes.
-   Account entry points.
-   Domain and deployment.

## Phase 7 --- Device pairing and remote control

-   Desktop device registration.
-   Pairing QR/code.
-   Secure outbound Runner connection.
-   Mobile device list.
-   Remote task request protocol.
-   Desktop policy enforcement.
-   Realtime status.
-   Revocation.

## Phase 8 --- Mobile companion

-   iOS/Android app.
-   HIVE authentication.
-   Device selection.
-   Task creation.
-   Monitoring.
-   Notifications.
-   Approvals.
-   Reconnection/offline handling.

## Phase 9 --- Windows and macOS hardening

-   Process/PTY tests.
-   Credential storage.
-   Packaging and signing.
-   Auto-update.
-   Cross-platform integration tests.

## Phase 10 --- Creative workflows

-   Remotion.
-   FFmpeg.
-   Blender.
-   Render queue.
-   Mobile render monitoring.

## Phase 11 --- Optional self-hosted deployment

-   Self-hosted backend.
-   HIVE Runner pairing.
-   Remote web control.
-   Multi-user/organization support.
-   Billing/entitlements if needed.

------------------------------------------------------------------------

# 19. MVP definition

Do not attempt to build every surface fully in one release.

Recommended first public alpha:

1.  HIVE account system.
2.  Public landing page with download waitlist/early access.
3.  macOS desktop app.
4.  Local project workspace.
5.  Integrated terminal.
6.  Codex CLI adapter reusing existing login.
7.  Claude Code MCP integration.
8.  Basic task orchestration.
9.  Supabase-backed account and device metadata.
10. Secure desktop device pairing foundation.

Then add: - Gemini CLI. - Antigravity integration. - Windows release. -
Mobile companion. - Usage dashboard. - Self-hosted/web control.

The mobile app must not be released as a remote terminal controller
until device pairing, authorization, replay protection, and desktop
policy enforcement pass security tests.

------------------------------------------------------------------------

# 20. Acceptance criteria

## Identity

-   User can register with email/password.
-   User can sign in with Google.
-   User can reset password.
-   User can sign out and revoke sessions.
-   RLS prevents cross-user data access.

## Desktop

-   Runs on supported macOS.
-   Registers local projects.
-   Detects agent installations.
-   Opens integrated terminal.
-   Runs a bounded task in a Git worktree.
-   Captures logs and results.
-   Reuses Codex CLI login.

## Agents

-   Claude can call HIVE MCP.
-   Claude can dispatch a Codex task.
-   Gemini CLI capability is accurately detected.
-   Antigravity capabilities are accurately reported.
-   Unsupported integrations are not faked.

## Website

-   Public landing page loads.
-   Product explanation is clear.
-   Download center lists only verified releases.
-   Account routes require authentication.
-   Privacy and terms are published before public release.

## Remote control

-   User pairs a mobile device with a desktop.
-   Pairing requires confirmation.
-   Mobile can see desktop online/offline state.
-   Mobile can submit a typed task request.
-   Cloud authorizes the request.
-   Desktop revalidates and executes according to policy.
-   Mobile receives task status.
-   User can revoke a paired device.
-   Offline requests are handled safely.

## Security

-   No provider credentials leak to cloud or mobile.
-   No public terminal endpoint.
-   RLS is tested.
-   Remote requests are authenticated and replay-protected.
-   Destructive/critical actions require approval.
-   Audit events are recorded.

------------------------------------------------------------------------

# 21. Operating instructions for Claude Code

You are the principal architect and implementation engineer for HIVE.

Build HIVE as an independent, cross-platform product. Do not simply wrap
or rebrand an existing agent platform.

Before coding: 1. Inspect the repository and environment. 2. Read this
complete document. 3. Identify existing files and preserve them. 4.
Verify current official docs for Supabase, Tauri, React Native/Expo,
Claude Code, Codex CLI, Gemini CLI, Antigravity, MCP, and push
notifications. 5. Confirm platform support and authentication
constraints. 6. Produce architecture decision records. 7. Design the
shared API/event contracts. 8. Design Supabase schema and RLS. 9.
Produce a security threat model for remote control. 10. Present phased
milestones and unresolved questions.

During implementation: - Keep website, desktop, mobile, and cloud
responsibilities separate. - Share domain types and API contracts. -
Keep all provider integrations behind adapters. - Reuse the user's
existing Codex CLI login. - Do not read private provider token files. -
Do not invent model access or quota endpoints. - Keep local execution
local. - Use outbound authenticated desktop connections. - Enforce
permissions on both cloud and desktop. - Do not expose unrestricted
remote shell. - Require approval for critical actions. - Test RLS and
cross-user isolation. - Test on macOS and Windows. - Keep the system
runnable at each milestone. - Do not begin a giant one-shot
implementation.

First response expected: - Repository/environment discovery. -
Recommended monorepo and runtime architecture. - Supabase schema/RLS
proposal. - HIVE account and provider connection model. - Remote control
threat model. - Verified provider integration capabilities. - Phased
build plan. - Risks and decisions requiring user approval.

Start with Phase 0 only.

------------------------------------------------------------------------

# 22. Official documentation starting points

Verify current docs and exact installed-version behavior before
implementation.

## HIVE identity and backend

-   Supabase: https://supabase.com/docs
-   Supabase Auth: https://supabase.com/docs/guides/auth
-   Supabase Row Level Security:
    https://supabase.com/docs/guides/database/postgres/row-level-security
-   Supabase Realtime: https://supabase.com/docs/guides/realtime
-   Supabase Edge Functions: https://supabase.com/docs/guides/functions

## Desktop and mobile

-   Tauri: https://tauri.app/
-   Tauri plugins: https://v2.tauri.app/plugin/
-   React Native: https://reactnative.dev/
-   Expo: https://docs.expo.dev/
-   xterm.js: https://xtermjs.org/

## AI agents

-   Claude Code: https://code.claude.com/docs/
-   Claude Code MCP: https://code.claude.com/docs/en/mcp
-   Claude Agent SDK: https://docs.claude.com/en/api/agent-sdk/overview
-   OpenAI Codex: https://developers.openai.com/codex/
-   Codex CLI: https://developers.openai.com/codex/cli/
-   Gemini CLI: https://github.com/google-gemini/gemini-cli
-   Gemini CLI docs: https://geminicli.com/docs/
-   Google Antigravity: https://antigravity.google/
-   Antigravity MCP: https://antigravity.google/docs/mcp/
-   Model Context Protocol: https://modelcontextprotocol.io/

## Creative workflows

-   Remotion: https://www.remotion.dev/
-   FFmpeg: https://ffmpeg.org/
-   Blender: https://www.blender.org/

------------------------------------------------------------------------

# Final mission statement

Build HIVE as a premium, secure, independent AI development platform
with a public website, cross-platform desktop app, mobile companion, and
cloud coordination backend.

The HIVE account is the user's identity inside the platform. Their AI
provider accounts remain separate and are connected through each
provider's supported authentication method.

HIVE Desktop is the local execution authority for projects, terminals,
agents, and files. HIVE Mobile is a secure remote controller that sends
authorized task requests and monitors work on paired desktop devices.
HIVE Cloud provides identity, metadata, device pairing, secure message
routing, and notifications without becoming a public terminal or
automatically storing source code.

Claude Code is the default lead agent. Codex CLI and Gemini CLI are
independent workers. Antigravity is an integrated visual development
environment. Additional agents can be connected through modular
adapters.

Build the shared architecture correctly first, deliver a useful desktop
MVP, and expand to Windows, mobile, and self-hosted/web capabilities
without rewriting the core.

**One Workspace. Every Agent. Your Workflow.**


------------------------------------------------------------------------

# 20. Optional AI Creative Studio and image-model integrations

## 20.1 Product intent and priority

HIVE should include a dedicated **AI Creative Studio** area inside the
Desktop dashboard, with a corresponding optional capability surface in
the web account portal where appropriate.

This is a supporting capability, not the core product workflow and not
a replacement for the coding-agent orchestrator. Its purpose is to let
users call image-generation and image-editing models when they need
visual assets for product design, website mockups, UI concepts, brand
exploration, patterns, color directions, illustrations, posters,
backgrounds, and other creative work.

The feature must remain modular and optional. HIVE must still be fully
useful as an AI development command center when no image provider is
connected.

## 20.2 Initial image provider families

The provider registry should support these model families:

| Provider | Model family | Initial integration target | Primary use |
|---|---|---|---|
| OpenAI | GPT Image | Current GPT Image models supported by the official OpenAI API | Image generation, editing, visual assets, iterative creative workflows |
| Google | Gemini image generation / Nano Banana | Current Nano Banana models exposed through the official Gemini API or Google Cloud Vertex AI | Image generation, editing, reference-based composition, design exploration |
| Meta | Muse Image | Muse Image models exposed through the official Meta Model API | Image generation, editing, multi-reference composition, posters and graphics |

Model IDs, supported inputs, output formats, dimensions, limits, and
availability must be discovered from current official provider
documentation or capability responses. Do not hardcode assumptions
based on model nicknames or marketing names. Store model metadata in a
versioned provider catalog so model updates do not require redesigning
the HIVE dashboard.

## 20.3 Provider access, subscriptions, and billing rules

HIVE must distinguish clearly between:

1. A consumer subscription in a provider's own app or website.
2. A provider's developer API account, API key, organization, or cloud
   project.
3. A local CLI or desktop session authenticated through an official
   supported login.
4. A model entitlement or usage allowance that the provider explicitly
   exposes to third-party applications.

A consumer subscription must **not** be assumed to grant API access,
API credits, or permission to use a model through HIVE. For example,
being subscribed to ChatGPT, Gemini, or Meta AI does not automatically
mean that the corresponding developer API is included. HIVE must use
the provider's documented authentication and billing path and explain
any separate API billing or eligibility requirements before a user
starts a generation.

Where a provider officially supports an eligible account-based
connection, HIVE may offer it. Otherwise, use an API key or supported
developer credential. Never scrape provider websites, reuse browser
cookies, extract private app tokens, or impersonate a first-party
consumer app.

The dashboard should show an explicit connection state for each
provider:

- Not connected
- Connected — API access verified
- Connected — account detected, API entitlement not verified
- Action required — billing, organization verification, region, or
  permission
- Temporarily unavailable
- Disconnected

Do not claim a subscription is eligible until the provider's official
mechanism confirms it. Do not invent balances, quotas, or remaining
credits. Display usage only where the provider exposes reliable usage
data; otherwise show "Usage data unavailable" and link to the provider's
own usage console.

## 20.4 Dashboard information architecture

Add a first-class **Creative Studio** entry to the HIVE Desktop
navigation and dashboard. It should include:

- Model selector grouped by provider: OpenAI, Google, Meta.
- Provider connection and entitlement status.
- Text-to-image generation.
- Image editing using user-selected input images.
- Multiple reference-image input where supported by the selected model.
- Prompt composer with reusable prompt presets and aspect-ratio/output
  controls based on actual model capabilities.
- Generation queue and job status.
- Results gallery with preview, compare, download, copy, and
  save-to-project actions.
- Per-generation provider/model, timestamp, parameters, and cost/usage
  metadata when available.
- Clear warnings before sending images or prompts to an external
  provider.
- Optional project-level asset organization; never upload a complete
  project or repository automatically.

Creative Studio should be visually integrated with HIVE's premium
dashboard but remain a distinct workspace from Terminal, Projects, and
Agent Tasks. Do not clutter the main coding-agent dashboard with image
controls.

## 20.5 Provider adapter architecture

Implement image providers as adapters behind a shared interface. The
interface should normalize common operations without hiding provider
differences:

- `listModels()` — return only models currently available to the
  connected credential.
- `getCapabilities(modelId)` — input types, image count, editing,
  aspect ratios, output sizes, formats, transparency, and other
  documented features.
- `generateImage(request)` — text-to-image.
- `editImage(request)` — image editing and reference composition where
  supported.
- `getJobStatus(jobId)` — only for providers whose generation workflow
  is asynchronous.
- `getUsage()` — optional; return an explicit unsupported state when
  unavailable.
- `validateConnection()` — verify credentials and required permissions.

Use a common request envelope for prompt, selected model, references,
requested output settings, project destination, and user consent. Keep
provider-specific options in a typed extension object so HIVE does not
reduce every model to the lowest common denominator.

Initial adapter packages:

```text
integrations/
  openai-image/
  google-gemini-image/
  meta-muse-image/

packages/
  creative-studio/
  image-provider-sdk/
  media-jobs/
  asset-library/
```

These adapters must be independent of the coding-agent Provider Adapter
interface where their capabilities differ. They may share authentication
utilities, secure storage, telemetry conventions, and UI components.

## 20.6 Security, privacy, and local asset handling

- Store API credentials in the operating system's secure credential
  store (macOS Keychain / Windows Credential Manager), not plaintext
  database rows.
- Do not send images, prompts, project files, or brand assets to a
  provider without an explicit user action.
- Show which provider receives the prompt and input images before
  submission.
- Keep generated assets local by default. Sync or cloud-store them only
  when the user explicitly chooses to do so.
- Do not send source-code repositories or unrelated project files as
  image context.
- Respect provider safety rules, usage terms, rate limits, and output
  restrictions.
- Keep a local generation history and allow users to remove local
  history and generated files independently.

## 20.7 Implementation priority

Creative Studio is a later optional capability, after HIVE's core
architecture, shared contracts, identity/security foundation, desktop
runtime, and primary coding-agent workflow have been established.

Phase 0 must define its contracts and integration boundaries, but must
not implement the UI, call paid APIs, or build the adapters. The
implementation roadmap should schedule the first usable Creative Studio
after the core Desktop foundation and initial agent integrations are
stable.

## 20.8 Official documentation starting points

The implementation team must re-check these sources immediately before
coding because model names, access, and API capabilities can change:

- OpenAI Image Generation guide:
  https://developers.openai.com/api/docs/guides/image-generation
- Google Gemini Nano Banana model documentation:
  https://docs.cloud.google.com/gemini/platform/models
- Meta Model API — Models:
  https://dev.meta.ai/docs/models
- Meta Muse Image guide:
  https://dev.meta.ai/docs/muse-image

The existence of a model in a consumer application is not sufficient
evidence that it is available through a third-party API. Use only
documented developer access.

------------------------------------------------------------------------

# 21. Phase 0 requirements update — creative capability contracts

During Phase 0, include the Creative Studio in the system architecture
and define, without implementing:

1. Shared image-generation request and response contracts.
2. Image-provider adapter interfaces and capability-discovery schema.
3. Provider connection, entitlement, and billing-state types.
4. Media job lifecycle and progress-event schemas.
5. Asset metadata and local project association contracts.
6. User consent and external data-transfer boundaries.
7. Dashboard navigation placement and separation from coding-agent
   workflows.
8. A verification checklist for OpenAI GPT Image, Google Nano Banana,
   and Meta Muse Image official API access.

Do not build the Creative Studio UI, execute image generations, or
integrate paid provider APIs during Phase 0. The objective is to make
the architecture ready for a clean future implementation without
expanding the initial MVP scope.


------------------------------------------------------------------------

# 22. Intelligent Agent Orchestration and Smart Model Router

## 22.1 Product objective

HIVE must support a provider-neutral orchestration layer that can assign
each coding task to the most cost-effective eligible model capable of
completing it to the required quality and safety standard.

The user must be able to connect multiple AI coding providers and
accounts through either an officially supported CLI account-login flow
(including eligible free-tier accounts) or a separately billed API
credential, enable or disable each connection, define preferences and
fallback chains, and choose whether HIVE uses automatic routing or
manual model selection. The Lead Orchestrator must be user-selectable.

The default leadership pattern is:

- A configurable Lead Orchestrator (initially the strongest eligible
  Claude model selected by the user) interprets the goal, plans the work,
  breaks it into tasks, assigns tasks, evaluates results, and decides
  when escalation is needed.
- Worker agents execute scoped tasks through provider adapters.
- A reviewer / verifier checks tests, diffs, and task acceptance criteria.
- The orchestrator retains final responsibility for task completion and
  reports which provider/model performed each task.

Do not hardcode a specific model version such as "Opus 5.5". Resolve
current model IDs from provider catalogs and user entitlements.

## 22.2 Provider and CLI integration registry

Build a first-class provider registry that can represent multiple
connection types rather than assuming every model has a standalone
official CLI.

Initial providers and access modes to investigate/support:

| Provider | Preferred access path | HIVE integration classification |
|---|---|---|
| Anthropic Claude Code | Official CLI and supported subscription or API authentication | Native CLI worker / Lead Orchestrator |
| OpenAI Codex | Official Codex CLI and supported ChatGPT sign-in or API key | Native CLI worker |
| Google Gemini CLI | Official CLI and supported Google account, Code Assist, Gemini API, or Vertex AI auth | Native CLI worker |
| Moonshot Kimi Code | Official Kimi Code CLI with Kimi Code OAuth or supported Coding API key | Native CLI worker |
| Alibaba Qwen Code | Official Qwen Code CLI with Qwen subscription OAuth, QwenCloud, or supported API providers | Native CLI worker |
| Z.ai / GLM | ZCode and supported GLM Coding Plan account/key or official API | Native CLI / compatible provider |
| MiniMax | MiniMax Code / Token Plan and supported key-based coding integrations | Native CLI / compatible provider |
| DeepSeek | Official DeepSeek API through supported coding clients and compatible adapters | API worker; do not represent it as a first-party subscription CLI |
| OpenCode | Optional multi-provider coding agent with supported account connections | Optional agent runtime / adapter |
| Other providers | Pluggable official CLI, SDK, or documented compatible API | Extensible adapter |

The provider catalog must distinguish:
- First-party official CLI.
- Third-party coding agent using a provider's API.
- Subscription OAuth / account entitlement.
- Coding-specific plan key or endpoint.
- General developer API key with usage-based billing.
- Local/self-hosted model endpoint.

A model being listed in a third-party tool does not mean its provider
officially supports subscription OAuth for arbitrary applications.

## 22.3 Subscription and quota policy

HIVE must never assume that a consumer subscription grants general API
access. Each provider adapter must declare the authentication method,
supported client/tool scope, billing source, terms constraints, and
whether usage or quota data is officially readable.

Important examples:

- Kimi Code membership and Moonshot Open Platform API billing are
  separate access paths.
- Qwen Code subscription OAuth is distinct from QwenCloud or Alibaba
  Model Studio API billing.
- GLM Coding Plan endpoints are distinct from general GLM API endpoints.
- MiniMax Token Plan / coding credentials must be used only through
  permitted tools and endpoints.
- DeepSeek API usage is usage-based unless a separately documented
  entitlement is available.
- Gemini CLI account quotas depend on the Google authentication and
  subscription type.
- Codex and Claude Code subscription usage remains governed by their
  respective plan limits and terms.

For any coding plan whose terms restrict use to named coding tools,
HIVE must invoke the permitted supported tool or use an explicitly
authorized integration path. Do not proxy restricted plan credentials
through HIVE's generic backend or treat them as unrestricted public API
keys.

Each connection should expose a verified state:
- Not connected.
- Connected and validated.
- Connected, entitlement unknown.
- Subscription active; quota not exposed programmatically.
- Usage data available from an official source.
- Rate limited / temporary quota exhausted.
- Hard quota exhausted until reset.
- Authentication expired or revoked.
- Provider unavailable.
- Restricted integration path; user action required.

Do not fabricate exact remaining quotas or reset times. If the provider
does not expose usage programmatically, show "Usage not available via
provider integration" and link to its official usage page. HIVE may
track its own observed requests and errors, but must label those as
HIVE-observed estimates rather than provider-reported quota.

## 22.4 Task classification and model selection

Before dispatch, the Lead Orchestrator should classify each task using
a structured task envelope:

- Task type: explanation, documentation, small edit, bug fix, test
  writing, refactor, feature implementation, architecture, security,
  performance, deployment, or other.
- Complexity and uncertainty.
- Required context size.
- Required tool capabilities.
- Required model capabilities (reasoning, coding, vision, long context,
  structured output, etc.).
- Risk level and reversibility.
- Expected cost / latency constraints.
- Acceptance criteria and verification requirements.

The Smart Model Router should select the least expensive eligible
worker that meets the task's minimum quality and capability threshold.
It must not simply choose the cheapest model, nor automatically send
every task to the strongest model.

Illustrative routing policy:

| Task class | Default routing behavior |
|---|---|
| Simple copy, comments, formatting, small documentation edits | Lowest-cost eligible worker |
| Small isolated code change or simple test | Economical coding worker |
| Routine bug fix or contained feature | Mid-tier coding worker |
| Cross-file refactor or complex implementation | Strong coding/reasoning worker |
| Architecture, security-sensitive work, difficult debugging | Lead Orchestrator or strongest eligible specialist |
| Independent verification / code review | Separate reviewer model when worthwhile |
| Production, deployment, destructive, or irreversible action | Require explicit policy approval; model strength does not replace approval |

The Lead Orchestrator may override the default route when task context
shows that a cheaper worker is likely to fail. Record the reason for
the override.

## 22.5 Dynamic fallback and quota-aware routing

Users may configure fallback behavior at several levels:

1. Preferred model order within a provider.
2. Preferred providers within a quality tier.
3. A quality-first fallback chain.
4. A cost-first fallback chain.
5. A custom task-specific routing policy.
6. A manual-only mode with no automatic provider switching.

When a provider returns a verified quota/rate-limit error, the router
should classify the condition and select the next eligible worker
according to the configured policy.

Do not treat all errors as quota exhaustion. Distinguish:
- Per-minute rate limit.
- Temporary service overload.
- Rolling-window quota exhaustion.
- Daily, weekly, or monthly hard quota exhaustion.
- Authentication or permission failure.
- Invalid model / unsupported capability.
- Network interruption.
- Tool/runtime failure.

Fallback behavior:
- Retry transient network or service errors only within a bounded
  retry policy.
- Respect provider `Retry-After` or documented reset metadata.
- Do not endlessly retry authentication failures or unsupported model
  errors.
- On hard quota exhaustion, mark the connection unavailable until a
  verified reset or user action.
- Preserve the task state, worktree, logs, files changed, and
  acceptance criteria.
- Resume through a new worker using a structured handoff/checkpoint;
  never assume a different model can recover hidden internal reasoning
  or a provider's private session.
- Re-run relevant tests and review the diff after switching workers.
- Notify the user when a task changes provider, model, billing source,
  or estimated cost.

A fallback must never silently increase spending or move from a
subscription quota to paid API billing unless the user has explicitly
enabled that billing path.

## 22.6 Resource efficiency and worker lifecycle

HIVE must not keep every agent or model active continuously.

- Use on-demand process creation for CLI workers by default.
- Start a worker only after a task has been assigned and its provider
  connection has passed validation.
- Reuse a process/session only when it materially reduces overhead and
  the provider supports safe session reuse.
- Stop idle workers and release PTYs, file watchers, and temporary
  resources.
- Do not send periodic prompts merely to keep a model active.
- Do not pre-consume quota by polling model endpoints unnecessarily.
- Cache provider capability metadata with a refresh policy; do not
  repeatedly query every provider on every task.
- Track HIVE runtime CPU, memory, process count, and per-task provider
  calls separately from provider-reported usage.

## 22.7 Parallel execution and workspace isolation

Parallel agents may be used only when tasks are independent and the
user's policy allows it.

- Give each concurrent code-writing worker an isolated Git worktree or
  equivalent workspace.
- Avoid multiple agents editing the same files concurrently.
- Define task dependencies and merge order.
- Run tests and conflict checks before integrating worker changes.
- Keep the Lead Orchestrator responsible for integration and final
  acceptance.
- Limit concurrency based on user settings, machine resources, provider
  limits, and task risk.

## 22.8 Dashboard requirements

Add a dedicated **AI Providers / Model Router** area to HIVE Desktop:

- Connect, disconnect, validate, enable, and disable providers.
- Detect installed official CLIs and report versions.
- Distinguish CLI login, subscription OAuth, API key, coding plan, and
  local endpoint.
- Show the connected account label without exposing secrets.
- Show model catalog and verified capabilities.
- Display provider-reported quota only when officially available.
- Display HIVE-observed usage separately.
- Configure preferred models, task routing rules, and fallback chains.
- Set a maximum cost policy for API-billed providers.
- Set concurrency and per-provider task limits.
- View task-to-model assignment history and fallback reasons.
- Provide a "dry run / explain routing" mode that shows which model
  would be selected without executing the task.
- Allow manual override for any task.
- Clearly disclose when a task will use paid API billing.

## 22.9 Phase 0 requirements

During Phase 0, define and document only:

1. Provider registry and normalized provider capability schema.
2. CLI adapter contract and API adapter contract.
3. Authentication and entitlement classification.
4. Quota/error normalization schema.
5. Task classification envelope and routing decision schema.
6. Fallback state machine and checkpoint/handoff contract.
7. Worker lifecycle and resource management model.
8. Git worktree isolation and parallel execution policy.
9. Dashboard information architecture for providers and routing.
10. Official capability and terms verification matrix for each initial
    provider.

Do not implement the router, install all CLIs, connect accounts, run
provider calls, or consume subscription/API quota during Phase 0.
Implementation belongs to later approved phases.


------------------------------------------------------------------------

# 23. Dual Connection Modes and User-Selectable Lead Orchestrator

## 23.1 Two connection options per provider/model

Every supported provider entry in HIVE must expose the connection methods
that are officially supported for that provider. The user should be able
to choose the connection method independently for each provider account.

### Mode A — CLI / Account Login

- Detect the provider's official CLI where available.
- Allow the user to install or locate the CLI and authenticate using
  the provider's official login flow (browser OAuth, device code, or
  another documented method).
- Support eligible free-tier, trial, and paid subscription accounts
  when the provider officially permits use through that CLI.
- Use the account's actual entitlement and quota, including free-tier
  limits, without implying that free access is unlimited.
- Reuse the official local CLI session and secure credential store.
  Do not extract, copy, decrypt, or repurpose private provider tokens.
- Run tasks through the CLI's documented command interface and
  supported automation/headless mode.
- Show the user which account, plan type (when available), CLI version,
  and connection status are active.
- If the CLI does not expose exact quota data, report that limitation
  and use observed task outcomes only as HIVE-side telemetry.

### Mode B — API Connection

- Allow the user to connect with a provider API key or supported
  organization/project credential.
- Explain whether the provider bills per token, request, image, or
  another usage unit, and link to the provider's official billing and
  usage pages.
- Validate the key and available model access without exposing secrets.
- Store credentials only in the OS secure credential store.
- Let the user configure per-provider spending limits, per-task
  ceilings where supported, and whether paid API fallback is allowed.
- Display HIVE-observed estimated cost separately from provider-
  reported billing. Never represent an estimate as an official balance.

The CLI and API options must be clearly separated in the UI because
they may use different account entitlements, quotas, billing rules,
model availability, and terms of service.

## 23.2 Per-provider connection choice

The provider settings UI should let the user choose among the available
official methods, for example:

- Kimi: Kimi Code CLI account login, or Moonshot API key.
- Qwen: Qwen Code supported account login, or QwenCloud / Model Studio
  API credential.
- GLM / Z.ai: ZCode / supported Coding Plan login or credential, or
  general API key where applicable.
- MiniMax: MiniMax Code / supported Token Plan method, or API
  credential.
- DeepSeek: supported third-party coding client configured with the
  official DeepSeek API, or another officially documented method if
  introduced later. Do not invent a first-party DeepSeek CLI login.
- Gemini: Gemini CLI account login, Gemini API key, or Vertex AI
  project authentication, each treated as a separate connection type.
- OpenAI: Codex CLI supported ChatGPT login, or OpenAI API key.
- Anthropic: Claude Code supported account login, or Anthropic API
  credential.

This list is an initial architecture target, not a guarantee that every
provider currently offers all listed methods. The adapter must expose
only methods verified in current official documentation and permitted
by the provider's terms.

## 23.3 User-selectable Lead Orchestrator

The user must be able to select the main / Lead Orchestrator from the
eligible connected models and agents, rather than HIVE permanently
hardcoding Claude as the only leader.

The initial default may be Claude Code when available, but the user can
choose another capable provider/model as the primary orchestrator.

The selected Lead Orchestrator is responsible for:
- Understanding the user's goal and repository context.
- Planning and decomposing work into tasks.
- Defining task acceptance criteria.
- Selecting or requesting HIVE Smart Router to select suitable workers.
- Coordinating dependencies and parallel work.
- Reviewing worker output and requesting corrections.
- Deciding whether to escalate a task to a stronger model.
- Producing the final user-facing summary.

HIVE's routing engine remains provider-neutral and is responsible for
enforcing user policies, provider eligibility, quota state, cost
ceilings, fallback rules, concurrency, and execution permissions.

The user may configure:
- Primary Lead Orchestrator.
- Backup Lead Orchestrator(s).
- Whether automatic Lead failover is enabled.
- Whether a Lead can delegate all task categories or only selected
  categories.
- Whether the Lead may use paid API connections.
- Whether the Lead can authorize parallel workers.
- Maximum task budget and total session budget.

A Lead change must preserve task state and the structured project/task
handoff. It must not depend on transferring hidden model reasoning or
private session state between providers.

## 23.4 Unified model catalog with connection-aware entries

A model must not be represented as one generic item when it is
accessible through different connection methods.

Represent each eligible model connection as a distinct capability
entry containing:

- Provider and model identity.
- Connection method (CLI login, API key, cloud project, local endpoint).
- Account / workspace label.
- Subscription or billing classification, if verifiable.
- Model capabilities and context limits, from official metadata.
- Tool-use and coding-agent support.
- Availability and quota confidence.
- Rate-limit and reset metadata, if officially exposed.
- Estimated cost data for API connections, where available.
- Allowed use / terms constraints.
- Whether it can serve as Lead, Worker, Reviewer, or some subset.

This avoids incorrectly treating a free CLI entitlement as equivalent
to paid API access to the same model family.

## 23.5 User experience

In the provider connection screen, show two clear actions whenever
supported:

1. **Connect with CLI / Sign in** — use the provider's official
   account-login flow and its eligible free or paid allowance.
2. **Connect with API Key** — use a developer API credential and its
   separate billing model.

After connecting, let the user enable or disable that connection for:
- Lead Orchestrator.
- Coding worker.
- Reviewer.
- Fallback provider.

The user can keep multiple connections for one provider if they
represent different accounts or billing methods, provided the provider
permits this and the integration can isolate them safely.

## 23.6 Phase 0 additions

During Phase 0, document:
- A connection-method registry and provider-specific authentication
  capability matrix.
- The CLI login lifecycle and safe local-session reuse contract.
- API key validation and secure credential storage contract.
- Separate quota, entitlement, billing, and usage schemas for CLI and
  API connections.
- User-selectable Lead Orchestrator configuration and failover policy.
- Role eligibility (Lead / Worker / Reviewer) per model connection.
- Provider terms and allowed-tool verification checklist.

Do not authenticate accounts, store real credentials, make paid API
calls, or implement the connection UI during Phase 0.

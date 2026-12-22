# System architecture

```mermaid
flowchart LR
  subgraph Computer["User's computer (executes)"]
    UI[Desktop window<br/>React webview] --> Shell[Tauri shell<br/>Rust]
    Shell -- local socket --> Runner[Runner<br/>Node 26]
    MCP[The Hive MCP<br/>stdio] -- local socket --> Runner
    Runner --> DB[(SQLite)]
    Runner --> Keys[OS keychain]
    Runner --> PTY[User terminals]
    Runner --> CLI[Agent CLIs<br/>one worktree each]
    CLI -. Lead calls tools .-> MCP
  end
  subgraph Cloud["The Hive Cloud (routes)"]
    Auth[Supabase Auth]
    PG[(Postgres + RLS)]
    RT[Realtime nudges]
    Push[Push function]
  end
  Phone[Phone] --> Auth
  Phone -- signed command --> PG
  PG --> RT
  Runner -- outbound only --> PG
  RT --> Runner
  RT --> Phone
  Push --> Phone
  Web[Website] --> Auth
  Web --> PG
  CLI --> Providers[AI providers]
```

## Who may do what

| Part | Does | Never does |
|---|---|---|
| Desktop window | Shows state, asks for approvals | Reads files, keys or processes directly |
| Tauri shell | Window, tray, updates, deep links, starts and watches the runner | Business rules |
| Runner | Everything local, policy, router, cloud sync | Listen on a network port |
| The Hive MCP | Gives the Lead tools: plan, dispatch, status, checkpoint, finish | Approve anything. Approval needs a person |
| Cloud | Identity, pairing, routing, notifications | Hold source code or provider credentials, or start work |
| Phone | Sends typed signed commands, approves, watches | Send shell text |
| Website | Public pages, downloads, account, device revocation | Send commands |

## Life of a remote task

1. The phone signs `agent_task_request` and calls `submit_command`. It shows **Sent**.
2. The cloud checks user, link, size, expiry and rate, stores the row, and nudges the desktop.
3. The runner reads the row and runs every check in `../security/security-architecture.md`. It writes `accepted` or `rejected`. Only now does the phone show the task as accepted.
4. The runner creates the task locally. The Lead plans. The router picks workers.
5. Progress goes into SQLite, then through the outbox to the cloud, with secrets redacted.
6. A critical action stops the task and asks. The phone or desktop approves that exact action.
7. Tests run, the Lead or a separate reviewer checks the diff, and the user accepts. Nothing is merged automatically.

## Offline

Local work continues without the cloud. A command waits until its expiry, at most 24 hours, and is checked again from the start when the desktop returns. After an unclean stop the runner marks running tasks `BLOCKED` with `device_restarted`, stops leftover child processes it can prove are its own, and does not resume by itself.

## Dashboard map

| Group | Areas |
|---|---|
| Work | Command Center, Projects, Task Queue, Terminal, Git and Diff, Preview |
| Agents | Agent Manager, **AI Providers and Model Router**, Usage |
| Create | **Creative Studio**, hidden until an image connection exists or the user turns it on |
| System | Integrations, Devices and Remote Access, Settings |

**AI Providers and Model Router** has four views:

- *Connections*: one card per connection with label, method, version, state, billing source, terms verdict, roles, and enable switch. Two separate buttons: **Sign in with CLI** and **Add API key**, shown only where verified.
- *Models*: the catalog per connection, with capabilities and "unknown" shown as unknown.
- *Routing*: Lead and backups, rules, fallback chain, paid connections and ceilings, parallel limits, and **Explain** (dry run).
- *History*: which model did which task, why, and any fallback.

Provider-reported usage and The Hive-observed usage are always separate rows with their source and time. There is no combined balance.

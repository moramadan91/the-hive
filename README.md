# The Hive

One workspace. Every agent. Your workflow.

The Hive is a free, open source desktop app for working with several AI coding agents. You connect your own accounts, and everything runs on your computer. It is not commercial and not affiliated with any AI provider. See [how accounts work](docs/policy/open-source-and-provider-accounts.md).

It is in early development: Phase 1, shared foundation. Early preview builds for Mac and Windows are on the [website](https://thehive-app.vercel.app/download) and in [Releases](https://github.com/moramadan91/the-hive/releases). They cannot connect AI agents yet.

```bash
npm install
npm run typecheck
npm test
```

Needs Node 24 or newer. The shipped runner will use Node 26.

| Read | For |
|---|---|
| [Phase 0 report](docs/roadmap/phase-0-report.md) | Status, risks, decisions to make |
| [Phase 1 roadmap](docs/roadmap/phase-1.md) | What happens next |
| [Decisions](docs/architecture/decisions.md) | What was chosen and why |
| [System](docs/architecture/system.md) | The parts and how a task moves |
| [Orchestration](docs/architecture/orchestration.md) | Lead, router, fallback, worktrees |
| [Connections](docs/architecture/connections.md) | Providers, sign-in, keys, terms |
| [Database](docs/architecture/database.md) | Local and cloud data, access rules |
| [Security](docs/security/security-architecture.md) | Threat model, pairing, approvals |
| [Contracts](docs/api/contracts.md) | Shared schemas |
| [Monorepo](docs/architecture/monorepo.md) | Folders and dependency rules |
| [Blueprint](docs/product/blueprint-v3.3.md) | Product source of truth |
| [Phase 1 report](docs/roadmap/phase-1-report.md) | What works today and what is open |

License: [Apache 2.0](LICENSE)

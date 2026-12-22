# Open source, free, and your own accounts

The Hive is a free, open source, non-commercial project under the Apache License 2.0. It has no paid plan, no ads, no resale of AI usage and no revenue from providers.

## How connections work

- You connect **your own** accounts, subscriptions or API keys. The Hive does not supply, share, pool or sell access.
- Sign-in happens with the provider, in its own CLI or its own browser page. The Hive never asks for your provider password.
- Everything runs on your computer. The Hive servers never receive provider credentials.
- Usage counts against your own plan or bill. The Hive shows which connection each task will use, and asks before anything moves from a plan to paid usage.

## Who is responsible for what

**You** are responsible for following the terms of each provider you connect, for the use made of your accounts, for your usage and costs, and for reviewing what agents do on your computer.

**The Hive project** is responsible for the software doing what these documents say: not bypassing limits, not reading or copying provider tokens, and not offering a connection we know a provider forbids. The software comes without warranty, as the license says.

This page explains the project. It is not legal advice, and it does not replace any provider's terms.

## Being free does not lift provider rules

| Provider                             | What being open source changes                                                                                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI                               | **A lot.** OpenAI documents a way for open source and locally hosted apps to use a person's ChatGPT plan through Sign in with ChatGPT, including with Codex app-server. The Hive will use that way |
| Anthropic Claude Code                | Little. The conditions apply to any product that runs it: unmodified, each person signs in to it with their own account, no reselling, and no Claude names or logos in The Hive's own name         |
| Google Antigravity                   | Little. Its terms already allow the unmodified CLI to be called from another tool. Using its tokens elsewhere, or sharing accounts, is forbidden                                                   |
| Gemini                               | API key or Vertex is the documented way for other tools                                                                                                                                            |
| Kimi membership, Alibaba Coding Plan | Nothing. They forbid automated use whoever makes the tool. In The Hive you can run these CLIs by hand in a terminal, but the router will not use them                                              |
| Others                               | See `../architecture/connections.md`                                                                                                                                                               |

## No endorsement

Claude, Claude Code, ChatGPT, Codex, Gemini, Antigravity and the other names belong to their owners. They are used only to say what The Hive can work with. The Hive is not made, approved or sponsored by any of them.

## If you are a provider

If a connection here goes against your terms, or there is a better supported way, please open an issue in the repository. We will correct it or remove the connection.

## Copies of The Hive

Anyone may change and share The Hive under the license. A person who sells a modified version, or runs it as a hosted service, has a different relationship with the providers and must check the terms again. OpenAI, for example, treats paid and remotely hosted apps separately.

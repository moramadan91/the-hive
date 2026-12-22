# Draft messages to providers

Not sent. Replace the parts in brackets once the repository is public.

## Anthropic

Subject: Open source desktop app that runs the Claude Code CLI

Hello,

The Hive is a free, open source desktop app (Apache 2.0, no revenue): [repository link]. It runs the unmodified `claude` binary that the user installed, on the user's own computer. The user signs in through Claude Code itself with their own account. The Hive does not read, store or pass on Claude credentials, and does not resell usage.

The Hive can use `claude -p` to plan a task, and to hand parts of it to other tools the user has connected.

1. Is this allowed with a Pro or Max login, or should these runs use an API key?
2. Do the conditions under "Can customers offer Claude Code in their products?" apply to a free project that does not bundle Claude Code? If so, who should accept the Commercial Terms when there is no company?
3. Is there a limit on parallel runs that you consider ordinary individual use?

Thank you,
[name]

## Google Antigravity

Subject: Open source app that calls the Antigravity CLI

Hello,

The Hive is a free, open source desktop app (Apache 2.0, no revenue): [repository link]. It calls the unmodified `agy` CLI in headless mode as one worker among others, on the user's computer and with the user's own sign-in. It does not read or reuse Antigravity tokens, and accounts are never shared.

We read section 6 of your terms as allowing this. Please tell us if you see it differently, or if there is a limit on parallel use we should build in.

Thank you,
[name]

## OpenAI

No permission request is needed for the documented open source flow. One question for the developer forum or support:

The Hive is a free, open source, locally run desktop app that will use Sign in with ChatGPT with Codex app-server. Do users who already signed in to the Codex CLI need to sign in again for The Hive, or may a local open source app also run `codex exec` with that existing login?

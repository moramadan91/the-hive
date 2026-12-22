# Phase 8: the phone app, and more agents

Approved on 2026-12-23. One update, 0.0.7. It also closes the agent part of Phase 6.

## Desktop

1. **Choose folder** opens the folder window. It never did: the dialog plugin was in the code but not registered.
2. **Full Disk Access.** On a Mac, Projects shows whether The Hive has it, and a button that opens the right page of System Settings. It is optional: a folder chosen in the window works without it.
3. **Claude versions.** The model list has every active version, not only the family name.
4. **Muse Code and Antigravity** can be connected. **OpenCode** (API keys only) and **Gemini CLI** (moved to Antigravity) leave the list.
5. **Microphone in Task Queue.** Speech becomes text on this computer with Whisper. The app stays small: the speech model (574 MB) is downloaded once, only after the person asks for it. No sound leaves the computer.

## Phone app: `apps/mobile`

Expo, TypeScript, iOS and Android. It is a remote control for tasks, not a terminal. It has its own `package.json` and lock file outside the npm workspaces, because React Native needs its own React.

### Screens

1. **Sign in.** Email and password of the same The Hive account, straight to Supabase Auth. Show or hide password. Links to sign up and reset on the website.
2. **Pair.** Scans the QR code of the desktop, or takes the pasted code. Then "Say yes on your computer" until the desktop answers. Wrong, expired and refused codes each get their own words.
3. **Home.** The paired computer: name, online or offline, last seen. Tasks, newest first, with project and status. Pull to refresh. With more than one computer, a way to choose.
4. **New task.** Project, agent (Automatic, Claude Code, Codex, Muse Code, Antigravity), task text, and "May change files, in a separate copy", off by default. After sending: "Waiting for your computer" until the answer arrives. Never say a task started before that. A refusal says why in plain words. When the computer is offline, say that the task waits up to 24 hours.
5. **Task.** Title, project, status, answer. Stop while it runs, Run again when it ended.
6. **Settings.** Account, this phone's name, paired computers, lock with Face ID, fingerprint or passcode, sign out. Unpairing happens on the computer, under Devices.

7. **Delete account**, in Settings. Asks for the password again. The function `delete_account` only accepts a session younger than ten minutes, and every table follows by cascade.
8. **Demo**, from the sign-in page: sample tasks without an account, a computer or any request. App review and curious people can see the app work.

### Rules

- Session tokens and the phone's private key live only in the secure store of the phone. Nothing is logged.
- Bytes for signing and pairing are exactly those in `phase-7.md`. A test in this repository checks them against the desktop's own code.
- Only `agent_task_request` with `read_only` or `standard`, and `task_control` with `cancel` or `retry`, are ever sent.
- The key of the desktop comes from the QR code and nowhere else.
- Signing out revokes this phone first, then removes keys and tokens.
- While the app is open it asks for news every 4 seconds, and stops in the background.

### Not in this phase

Notifications (they need Apple and Google push keys and a server part), approvals, follow-up messages, pause, logs and diffs. The desktop has no such commands yet.

## Done when

1. Choose folder adds a project in the packaged Mac app.
2. A real task runs with Muse Code. Antigravity runs one after the owner signs in.
3. Egyptian Arabic speech becomes text in the packaged app.
4. The phone app in the iOS simulator signs in, pairs and starts a task against the fake cloud with the real SQL.
5. All tests pass on macOS and Windows.

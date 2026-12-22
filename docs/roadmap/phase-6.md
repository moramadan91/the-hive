# Phase 6: notes

The agent part was built in Phase 8, see `phase-8.md`. Gemini CLI and OpenCode left the list.

Decided by the owner on 2026-12-22. The website part of the blueprint's Phase 6 is already live, so this phase also adds the remaining agents.

- **Antigravity CLI (`agy`)** gets a Connect button, signed in with the person's own Google account. It replaces Gemini CLI, because personal Google plans moved there. Both show as one entry.
- **Model choice** for Antigravity, Helium first. Google lists `gemini-helium` in all Antigravity plans. Check with `agy models` on a signed-in computer before building, and check whether its usage is counted apart from the Gemini app.
- If Helium turns out not to be there, Gemini CLI becomes an entry of its own.
- **Muse Code** gets a Connect button, with the person's own Muse Code plan.
- **OpenCode** is left out: it needs API keys.

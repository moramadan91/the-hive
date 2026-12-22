# The Hive for phones

The phone app: pair a computer, ask its agents for a task, follow it, stop it or run it again. It holds no provider sign-ins and no project files. Every request is signed with a key that stays in the secure storage of the phone, and the computer decides.

It is outside the npm workspaces, because React Native needs its own exact React.

```bash
npm ci --prefix apps/mobile
cd apps/mobile
npx expo run:ios
```

The tests are in `tests/mobile` and run with `npm test`. They need the packages above. The plan and the rules are in `docs/roadmap/phase-8.md`.

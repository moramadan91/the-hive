# Phase 9: Windows and macOS hardening

Date: 2026-12-23. Status: **released as 0.0.9, an early preview, for Mac and Windows**.

## What is missing today

| Area                | Today                                                                                   | This phase                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Processes, terminal | Unit tests on both systems. The packaged self-test runs by hand, on the Mac only        | The packaged app runs its self-test in CI on both                                                      |
| Credential storage  | Works on a Mac. The Windows Credential Manager was never tried from the packaged app    | Part of the same self-test                                                                             |
| Packaging           | The Windows app starts in CI, but from the build folder. The Mac app is checked by hand | CI installs the Windows installer and starts the installed app. The Mac app is built and started in CI |
| Automatic update    | Proven by hand on the Mac. Never tried on Windows                                       | CI installs a version, serves a newer one, and lets the app update itself                              |
| Release             | Temporary scripts outside the repository                                                | A script in the repository                                                                             |

## Fixes that go out with it

- Projects on macOS 27: the Full Disk Access message stayed after access was given.
- Changes: a folder without Git got "Git command failed". It now says that the folder does not use Git.

## The update test

CI makes a throwaway update key, so the real key never leaves the owner's Mac. It builds two versions that trust the throwaway key and a server on 127.0.0.1. Nothing of this is in the released app.

## Not in this phase

- Apple notarization: the owner decided to wait. Done later, in 0.0.15.
- A Windows code signature: it needs a certificate, so SmartScreen still warns.

## Done when

1. The installed Windows app updates itself in CI, and its data folder is kept.
2. The self-test passes from the packaged app on both systems.
3. All tests pass on both systems.

## Result

All three are done. CI on Windows installed 0.90.0, refused a changed file and a file with a wrong version, updated to 0.90.1, restarted by itself and kept the data folder.

Not tested: the microphone and phone pairing on Windows, and an everyday Windows PC. GitHub had no free Mac for the unit tests of the last commit, so they ran on the owner's Mac.

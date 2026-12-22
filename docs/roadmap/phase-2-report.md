# Phase 2 report

Date: 2026-12-22. Status: **live**, except what needs custom email sending.

## What was built

- Account page: display name, password, list of signed-in browsers and computers, end one or all others.
- Sign-up, sign-in, Google, email confirmation, resend and password reset, with separate handling for expired links.
- Session cookies that page scripts cannot read, and a content security policy with a nonce on account pages.
- Database: `list_sessions`, `revoke_session`, `revoke_other_sessions`. An ended session loses access at once.
- Desktop app: automatic updates, and the display name from the account.

## Acceptance

| Requirement                      | Local result                          | Live result                                  |
| -------------------------------- | ------------------------------------- | -------------------------------------------- |
| Register with email and password | Passed against a fake Supabase server | Not tested                                   |
| Google sign-in                   | Callback tests pass                   | Worked in Phase 1, not repeated              |
| Reset password                   | Passed against a fake Supabase server | Not tested                                   |
| Sign out and end sessions        | Passed, website and database tests    | Not tested                                   |
| No access to other users' data   | Passed in database tests              | Passed, 20 of 20 checks on the live database |

## Automatic update, tried on this Mac

Signed test builds 0.0.3 and 0.0.4 with their own identifier and data folder, against a local server. The final step was triggered by a temporary test hook, not by a click.

| Case                                | Result                                               |
| ----------------------------------- | ---------------------------------------------------- |
| New version found without any click | Downloaded by itself                                 |
| Quit when ready                     | 0.0.4 on disk, code signature valid                  |
| Restart to update                   | 0.0.4 opened with its runner                         |
| File changed by one bit             | Refused, 0.0.3 kept                                  |
| Version differs from the signed one | Refused, 0.0.3 kept                                  |
| Update server not reachable         | "Could not check for updates", the app keeps working |

## Still needed from the project owner

1. Custom SMTP in Supabase: set up on 2026-12-22 through Gmail. Gmail caps how many emails an account can send a day, so move to a mail service with an own domain as sign-ups grow. A real reset email arrived, but in the spam folder.
2. The confirmation and reset templates now use `/auth/confirm` with a token hash, so links also work in another browser. "Secure password change" stays off: it refuses a change from a session older than 24 hours, and the account page has no step for that yet.
3. A backup of the update signing key.

People on 0.0.2 install 0.0.3 by hand once. Later versions arrive by themselves.

## Releasing an update

1. Raise the version in `tauri.conf.json` and `Cargo.toml`.
2. Mac: build with `--config src-tauri/tauri.release.conf.json` and the signing key in the environment.
3. Windows: take the installer from CI and sign it locally with `npx tauri signer sign --app-version <version>`.
4. Upload both files to the release, then create the manifest with `node apps/desktop/scripts/update-manifest.mjs`.
5. Save it as `apps/website/public/updates/latest.json` and deploy the website. This step is what starts the update.

## Not included

- Deleting an account, changing the email address, and a notice for sign-ins from a new device.
- Automatic updates on a real Windows PC are untested.
- A sign-in that completes at the same moment as "Sign out everywhere else" can survive it. It then shows in the list.
- Sign-in tells a visitor to confirm their email first. Supabase only says so after the correct password.

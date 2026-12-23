# App Store: The Hive for iPhone

Store name "The Hive: AI Agents", because plain "The Hive" was taken. Version 1.0.0, `dev.thehive.mobile`.

iPhone only. Free, no in-app purchases. Mainland China is left out, because it asks for extra licences.

## Before submitting

Each line comes from a refusal of an earlier app, or from a rule that fits this one.

- [x] 2.1: a recording from a real iPhone that starts with opening the app and shows sign-in, pairing, a task, its answer and Delete account.
- [x] 2.1: all seven answers below are in the Notes field before the first submission, not after a question.
- [x] 2.1: the submitted build itself ran on a real iPhone from TestFlight, every button pressed.
- [x] 2.1: a review account in the sign-in fields, and the demo without an account.
- [x] 2.1: a published computer version that can pair phones, or the reviewer cannot use the main feature.
- [x] 5.1.1: Delete account in the app works against the live database.
- [x] 5.1.1: privacy policy live on the website, linked in the app, no word "draft". A support page with a contact address.
- [x] 5.1.2: the app asks before the first task goes to an AI company, and names the companies.
- [x] 5.1.1: App Privacy answers match the policy: email address, user ID, name, other user content, other data (device names). Linked, app functionality, no tracking.
- [x] 2.4.5 taught us: only permissions that are used. Here: camera and Face ID.
- [x] 1.2: the notes say that nothing is shared between users and that no pictures or videos are generated.
- [x] 2.3.8: the icon and the opening screen of the submitted build show The Hive logo. Look at the picture inside the archive, not only at the source file. Build 1 went up with the default Expo icon.
- [x] 2.3.3: screenshots show the app in use, not the sign-in page.
- [x] 3.1.1: no price, no offer and no link to buy anything.

## Notes for App Review

1. Screen recording from a physical iPhone, starting at app launch: attached to this submission. It shows sign-in, pairing with a computer by scanning its code, a task, the answer and Delete account. The task is written in Arabic and asks for a simple design for a donut website. The computer allowed phones to read only, so the agent answered with the code as text and changed no files. The account in the recording was deleted at the end of it.

2. Purpose and audience. The Hive is for software developers who already use AI coding agents on their own computer. The free desktop app runs those agents. This iPhone app lets the same person ask for a task while away from the desk, see its status and read the answer.

3. How to use it. Without an account: open the app and tap "Try the demo without an account". The demo shows sample projects, sends a task and gets a sample answer. It makes no network request. With an account: sign in with the review account in the sign-in fields. To pair, install the free desktop app from https://thehive-app.vercel.app/download, sign in with the same account, open Devices and scan the code. Delete account is in Settings.

4. External services. Supabase stores accounts and task status. Vercel hosts the website. The AI agents (Claude Code by Anthropic, Codex by OpenAI, Muse Code by Meta, Antigravity by Google) run on the user's own computer under the user's own accounts. The iPhone app does not contact them, and asks for permission before the first task, naming these companies.

5. Regional differences. None. The app works the same wherever it is available.

6. Regulated industry or protected material. None. Names of other products only say what the app works with. The Hive is independent and not affiliated with those companies.

7. In-app purchases. None. The app and the desktop app are free and open source under the Apache License 2.0. There are no ads, no subscriptions and no paid features, and the project earns no money. Users never pay The Hive.

Content: tasks and answers are text and are visible only to the person who owns the account. There is no feed, no sharing and no messaging between users, and the app does not generate images or video.

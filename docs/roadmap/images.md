# Images page

Status: **released** in 0.0.12.

The person describes a picture, Antigravity makes it with the person's own Google account, and The Hive saves it in the project. A picture can also start from a file or from an earlier result, with words that say what to change.

## Rules

1. The Hive runs Antigravity's own program, unmodified, through its headless mode. It never reads the program's sign-in files, and it needs no API key.
2. Antigravity works in an empty temporary folder. It does not see the project, and it may not run commands, write files or use the web.
3. The Hive takes the picture from the folder where Antigravity leaves the results of that conversation, checks that it is a whole JPEG or PNG, and copies it to `images` in the project. Nothing is overwritten.
4. If there is no picture, the page shows what Antigravity said. Used up limits and a signed-out account have their own message.
5. Antigravity does not say how many pictures are left, and the page says so. It never shows a guess.
6. Pictures wait in the same queue as renders. One takes 10 minutes at most.
7. Removing a picture from the list never deletes its file.
8. The description and the starting picture go to Google through Antigravity, like any other task for it.

Google Flow is not connected: it has no official interface for other programs, and The Hive does not automate web sessions.

## Data

Migration `0008.sql` lets `renders` hold the kind `image` and the problems `signed_out` and `limit`. The rest is the same as for renders, see [phase 10](phase-10.md).

## Result

- 245 Node tests and 18 Rust tests pass.
- Two real pictures through the real runner: one from words in 39 seconds, and a change of it in 58 seconds.
- A trial build of the packaged Mac app made a real picture and showed it on the page.
- The page was looked at in Chrome with sample data: dark, light, empty, failed, and in a narrow window.

Not tested:

- The file picker, "Open" and "Show in folder" in the packaged app.
- A real picture on Windows.
- A real answer from Antigravity when the limit is used up. The test uses a stand-in.

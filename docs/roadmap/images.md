# Images page

Status: **released** in 0.0.12. The page with several pictures, a model choice and the library is **released** in 0.0.16.

The person describes a picture, Antigravity makes it with the person's own Google account, and it appears in the library of The Hive. It starts from scratch, or from up to 3 pictures: uploaded, picked from a folder or a project, or an earlier result to change.

## Rules

1. The Hive runs Antigravity's own program, unmodified, through its headless mode. It never reads the program's sign-in files, and it needs no API key.
2. Antigravity works in an empty temporary folder. It does not see the project, and it may not run commands, write files or use the web.
3. The Hive takes the picture from the folder where Antigravity leaves the results of that conversation, checks that it is a whole JPEG or PNG, and copies it to the library, `pictures` in its own data folder. Nothing is overwritten.
4. If there is no picture, the page shows what Antigravity said. Used up limits and a signed-out account have their own message.
5. Antigravity does not say how many pictures are left, and the page says so. It never shows a guess.
6. Pictures wait in the same queue as renders. One takes 10 minutes at most.
7. "Download" copies the file as it is to the Downloads folder, and the picture then stays in the library until the history is cleared.
8. A picture nobody downloads is deleted 7 days after it was made. The Hive looks at every start and every hour. It only deletes files in its own library. Pictures that versions before 0.0.16 saved in projects are never deleted.
9. The model choice is the Antigravity model that reads the words and the pictures. Antigravity always draws with Nano Banana, and the page says so. Without a choice, the smallest model is used.
10. Antigravity's picture tool takes 3 pictures at most, so the page does too.
11. The page can only read pictures the person picked, or that are in a folder or project the person picked. Links and hidden folders are skipped.
12. The description and the given pictures go to Google through Antigravity, like any other task for it.

Google Flow is not connected: it has no official interface for other programs, and The Hive does not automate web sessions.

## Data

Migration `0008.sql` lets `renders` hold the kind `image` and the problems `signed_out` and `limit`. Migration `0009.sql` adds where a downloaded copy went. Pictures belong to a hidden project with a fixed id, because every run needs one; no list shows it. The rest is the same as for renders, see [phase 10](phase-10.md).

## Result

- 245 Node tests and 18 Rust tests passed for 0.0.12.
- Two real pictures through the real runner: one from words in 39 seconds, and a change of it in 58 seconds.
- A trial build of the packaged Mac app made a real picture and showed it on the page.
- The page was looked at in Chrome with sample data: dark, light, empty, failed, and in a narrow window.

Not tested:

- The file picker, "Open" and "Show in folder" in the packaged app.
- A real picture on Windows.
- A real answer from Antigravity when the limit is used up. The test uses a stand-in.

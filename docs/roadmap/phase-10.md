# Phase 10: creative workflows

Date: 2026-12-23. Status: **released** in 0.0.11.

Goal, from the blueprint (section 14 and phase 10): Remotion, FFmpeg, Blender, a render queue, and watching renders from the phone. A video is called rendered only when a real program made it and the file was checked.

## What a person gets

A **Renders** page with four kinds of work:

| Kind        | What it does                                                                                                    | Needs                                 |
| ----------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Remotion    | Lists the project's compositions and renders one to MP4, MOV, GIF or PNG                                        | Remotion in the project               |
| Blender     | Renders the animation of a `.blend` file to MP4, or one frame to PNG                                            | Blender, and FFmpeg for the animation |
| Convert     | Makes an MP4 for sharing, a smaller MP4, a GIF or an M4A from a file                                            | FFmpeg                                |
| Own command | Runs the project's own render command and checks the file it makes. For Lottie, React, SVG or browser rendering | Nothing more                          |

Each render shows its progress, its log, a picture from the result, and buttons to open the file or show it in its folder.

## Rules

1. Renders wait in one queue and run one at a time, apart from the limit for tasks.
2. The Hive installs none of these programs. It says what is missing and opens the official page.
3. A render is **Done** only if the program ended well, the file exists, FFmpeg's `ffprobe` can read it, and a picture could be taken from it. Without FFmpeg the page says that the file was saved but not checked.
4. Results go to `Movies/The Hive/<project>` on a Mac and `Videos/The Hive/<project>` on Windows. Nothing is overwritten. The file of an own command stays where the command puts it, inside the project.
5. Deleting a render from the list never deletes its file.
6. Blender files are opened with their scripts turned off.
7. Listing compositions and rendering run the project's own code, so they start only when the person asks.
8. Only picture, video and sound files can be opened from the page.
9. Remotion has its own license: free for individuals and for companies of up to 3 people. The page says so.

## Phone

The phone app needs no update. For a project that the person has turned on for phones, a render appears in the phone's task list with its state and, at every quarter, its progress. The phone can stop it. It can run a finished one again only when the computer allows changes from phones. It cannot make a new render or change one. The file never leaves the computer.

## Data

`renders`: `run_id` (a row in `runs`), `kind`, `options_json`, `progress`, `output_path`, `bytes`, `width`, `height`, `duration_ms`, `checked`. State, log, stop and restart come from `runs`.

## Not in this phase

- Creative Studio (AI images). It is a separate, optional part of the blueprint and needs paid API keys.
- A preview of the result on the phone. That needs cloud storage for files.

## Result

- 242 Node tests and 17 Rust tests pass.
- Real renders on a Mac through the real runner: Remotion to MP4, MOV, GIF and PNG, all four FFmpeg conversions, and an own command. A broken MP4 and a file without sound were refused.
- The page was looked at in Chrome: dark, light, empty, and in a narrow window.
- A review by another agent found two short moments in which a stop left a wrong state. Both are fixed, and one has a test.

Not tested:

- Blender on Windows. On a Mac, Blender 5.3.1 has made real films and pictures through the runner: EEVEE and Cycles, an Arabic file name, a scene set to write a video, 29.97 frames a second, and a file with a script, which did not run. The automatic tests use a stand-in.
- The file picker, "Open" and "Show in folder" in the packaged app.
- Real renders on Windows, and a render on a real phone.

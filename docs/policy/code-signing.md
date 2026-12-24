# Code signing policy

**Status: prepared, not in use yet.** The Windows installer has no code signature today. This page takes effect when SignPath Foundation accepts the project.

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## Who does what

- Author, reviewer and approver: [moramadan91](https://github.com/moramadan91)

Changes from other people come as pull requests, and the reviewer reads each one before it is merged. The approver approves every release by hand before it is signed.

## What gets signed

- Only the Windows app and its installer, built on GitHub from the source code in this repository.
- Programs from other projects, such as Node.js, stay as their makers released them. The Hive's signature is not put on them.
- The product name is "The Hive", and the version is the version of the release.

## Privacy

The [privacy policy](https://thehive-app.vercel.app/privacy) says what The Hive sends and when. The agents that a person connects, such as Claude Code or Codex, follow the privacy policies of their makers.

## Report a problem

Open an issue in this repository. If you think a signed file breaks these rules, you can also write to support@signpath.io.

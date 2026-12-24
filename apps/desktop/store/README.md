# The copy for the Microsoft Store

The Store copy is the same app in an MSIX package. It does not update itself: the Store does that.

- `pack.ps1` makes the package from the last `tauri build`. For the Store, give it the three identity values from Partner Center: `-Name`, `-Publisher` and `-PublisherName`.
- `test.ps1` runs on GitHub only. It installs the package with a test certificate, starts the app and asks its runner for an answer.

The package asks for two permissions that Microsoft reviews:

- `runFullTrust`: The Hive starts the agents that the person installed, a terminal and Git.
- `unvirtualizedResources`: without it, Windows hides the files that agents and the terminal write to AppData from every other program. Microsoft can refuse this one. Then remove it and the two `desktop6` lines, and test the agents again.

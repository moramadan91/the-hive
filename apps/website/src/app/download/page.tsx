import { APP_STORE, VERSION, downloads } from "../../lib/release.ts";

export default function Download() {
  return (
    <div className="page wide">
      <h1>Download The Hive</h1>
      <p>
        Version {VERSION}. You can connect Claude Code, Codex, Muse Code and
        Antigravity, give them tasks by typing or speaking, run commands in a
        separate copy, use a terminal and read your changes.
      </p>
      <div className="platforms">
        <section>
          <h2>Mac</h2>
          <p>Apple silicon, macOS 13 or later. {downloads.mac.size}.</p>
          <a className="primary" href="/download/mac">
            Download for Mac
          </a>
          <h3>First time you open it</h3>
          <ol>
            <li>Open the file and drag The Hive to Applications.</li>
            <li>
              Open The Hive. macOS asks once if you want to open an app from the
              internet. Choose Open.
            </li>
          </ol>
          <p>
            The app is signed by its developer, and Apple has checked it for
            malicious software.
          </p>
        </section>
        <section>
          <h2>Windows</h2>
          <p>64-bit (x64). {downloads.windows.size}.</p>
          <a className="primary" href="/download/windows">
            Download for Windows
          </a>
          <h3>First time you open it</h3>
          <ol>
            <li>Run the installer. Windows may show a SmartScreen warning.</li>
            <li>Choose More info, then Run anyway.</li>
          </ol>
          <p>
            This installer is not signed. It passed an automatic start test on
            Windows, but nobody has tried it on an everyday PC yet.
          </p>
        </section>
        <section>
          <h2>iPhone</h2>
          <p>iOS 16.4 or later. Free.</p>
          <a className="primary" href={APP_STORE}>
            Open the App Store
          </a>
          <h3>Connect it to your computer</h3>
          <ol>
            <li>
              Sign in with the same account on your computer and your iPhone.
            </li>
            <li>
              On your computer, open Devices and choose Pair a phone. Scan the
              code with your iPhone.
            </li>
          </ol>
          <p>
            The work runs on your computer, so The Hive has to be open there.
          </p>
        </section>
      </div>
      <h2>Check your download</h2>
      <p>Compare the SHA-256 checksum of your file with these.</p>
      <dl>
        <dt>Mac</dt>
        <dd>
          <code>{downloads.mac.sha256}</code>
        </dd>
        <dt>Windows</dt>
        <dd>
          <code>{downloads.windows.sha256}</code>
        </dd>
      </dl>
    </div>
  );
}

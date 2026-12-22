import { VERSION, WINDOWS_VERSION, downloads } from "../../lib/release.ts";

export default function Download() {
  return (
    <div className="page wide">
      <h1>Download The Hive</h1>
      <p>
        Version {VERSION} is an early preview. You can add projects, run
        commands in a separate copy, use a terminal and read your changes. It
        cannot connect AI agents yet.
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
            <li>Open The Hive. macOS says it cannot check the app.</li>
            <li>
              Go to System Settings, then Privacy &amp; Security, and choose
              Open Anyway.
            </li>
          </ol>
          <p>
            The app is signed by its developer, but Apple has not notarized this
            preview.
          </p>
        </section>
        <section>
          <h2>Windows</h2>
          <p>
            64-bit (x64). {downloads.windows.size}. This is version{" "}
            {WINDOWS_VERSION}, without the terminal, runs and Git pages.{" "}
            {VERSION} is not out for Windows yet.
          </p>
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

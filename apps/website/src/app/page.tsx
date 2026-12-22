export default function Home() {
  return (
    <>
      <h1>The Hive: one workspace for your AI coding agents</h1>
      <p>
        The Hive is a free, open source desktop app for working with several AI
        coding agents. It runs on your computer, and you connect your own
        accounts. The Hive does not supply, share, or sell access to any
        provider.
      </p>
      <h2>How it works</h2>
      <ol>
        <li>Install The Hive on your computer.</li>
        <li>
          Connect your own provider accounts or API keys, signing in with each
          provider itself.
        </li>
        <li>Create tasks and choose which connection each task uses.</li>
        <li>Review what agents do on your computer before anything is kept.</li>
      </ol>
      <h2>What works today</h2>
      <p>
        Almost nothing yet. The Hive is in early development, so there is no
        release to download and the features above are still being built.
      </p>
      <h2>Privacy</h2>
      <ul>
        <li>
          Everything runs on your computer. The Hive servers never receive
          provider credentials.
        </li>
        <li>
          Sign-in happens with the provider, in its own CLI or browser page. The
          Hive never asks for your provider password.
        </li>
        <li>Usage counts against your own plan or bill.</li>
      </ul>
      <p>
        <a className="primary" href="/download">
          Download The Hive
        </a>
      </p>
      <p>
        Read <a href="/policy">how accounts and provider rules work</a> or go to{" "}
        <a href="/account">your account</a>.
      </p>
    </>
  );
}

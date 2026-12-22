export default function Privacy() {
  return (
    <div className="page">
      <p>Draft — not final.</p>
      <h1>Privacy (Draft)</h1>
      <p>
        This is a draft page. The final privacy policy will be published before
        the first stable release.
      </p>
      <p>
        The Hive runs on your computer and is designed so that The Hive servers
        never receive provider credentials, source files, or full folder paths.
      </p>
      <p>
        Phone access is off for every project until you turn it on. When a phone
        is paired and a project is on, our cloud stores the project name, a
        short title for each task, its status and the agent&apos;s answer, so
        that your phone can show them. A title or an answer can name a file or
        quote code. Turning the project off deletes this from our cloud.
      </p>
      <p>
        The microphone is off until you press its button. Your recording is
        turned into text on your computer and is not kept. The speech model for
        this is downloaded from Hugging Face when you ask for it.
      </p>
      <p>
        An account is optional. If you create one, the website stores your email
        address. A display name is stored if you give one. Your sessions list
        the browser type and last activity. The desktop app asks this website if
        a newer version exists; no account data is sent with that request.
      </p>
    </div>
  );
}

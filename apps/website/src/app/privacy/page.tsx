import { SUPPORT_EMAIL } from "../../lib/release.ts";

export default function Privacy() {
  return (
    <div className="page">
      <h1>Privacy</h1>
      <p>Last changed on 23 December 2026.</p>
      <h2>On your computer</h2>
      <p>
        The Hive runs on your computer. Our cloud never receives the sign-ins of
        your AI providers, your source files or full folder paths. What you ask
        an agent goes from your computer to the provider of that agent, under
        your own account and its terms.
      </p>
      <p>
        The microphone is off until you press its button. Your recording is
        turned into text on your computer and is not kept. The speech model for
        this is downloaded from Hugging Face when you ask for it.
      </p>
      <h2>Your account</h2>
      <p>
        An account is optional on the computer and needed for the phone app. If
        you create one, we store your email address, a display name if you give
        one, and for each session its device or browser type and last activity.
        If you sign in with Google, Google tells us your email address and name.
      </p>
      <h2>The phone app</h2>
      <p>
        Phone access is off for every project until you turn it on. When a phone
        is paired and a project is on, our cloud stores the names of your
        devices, the project name, a short title for each task, its status and
        the agent&apos;s answer, so that your phone can show them. A title or an
        answer can name a file or quote code. A task that you send from the
        phone is stored until your computer has answered it. Turning the project
        off deletes its tasks and answers from our cloud.
      </p>
      <p>
        The camera only reads the pairing code. No picture is kept or sent. Face
        ID, fingerprint and passcode checks are done by your phone; we never see
        them. The demo sends nothing.
      </p>
      <h2>Who stores this</h2>
      <p>
        Supabase stores accounts and the data above, Vercel serves this website,
        and Google delivers our emails. We show no ads, sell no data and do not
        track you across other apps or websites. The desktop app asks this
        website if a newer version exists; no account data is sent with that
        request.
      </p>
      <h2>Deleting your account</h2>
      <p>
        In the phone app, open Settings and choose Delete account. This deletes
        the account and everything stored with it in our cloud. Files and
        projects on your computer stay. Without the phone app, write to us from
        the email address of the account.
      </p>
      <h2>Questions</h2>
      <p>
        Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
    </div>
  );
}

import { SUPPORT_EMAIL } from "../../lib/release.ts";

export default function Support() {
  return (
    <div className="page">
      <h1>Support</h1>
      <p>
        Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Say if
        you use a Mac, Windows or the phone app, and what you saw. Never send a
        password or a key.
      </p>
      <h2>The phone does not find my computer</h2>
      <p>
        Sign in to the same account on both. On the computer, open Devices, show
        the code and scan it with the phone. A code works once and for a short
        time.
      </p>
      <h2>I see no project on my phone</h2>
      <p>
        Phone access is off for every project. Turn it on under Devices on your
        computer.
      </p>
      <h2>I want to delete my account</h2>
      <p>
        In the phone app, open Settings and choose Delete account. Without the
        phone app, write to us from the email address of the account.
      </p>
    </div>
  );
}

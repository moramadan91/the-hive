export const dynamic = "force-dynamic";
import { getSiteOrigin, isSupabaseConfigured } from "../../lib/config.ts";
import { AuthForm, NotConfigured } from "../auth-form.tsx";
import { reset } from "../actions.ts";

export default function Reset() {
  return isSupabaseConfigured() && getSiteOrigin() ? (
    <AuthForm
      title="Reset your password"
      intro="We will email you a link to set a new one."
      action={reset}
      submitLabel="Send reset link"
      pendingLabel="Sending link"
      showPassword={false}
      showGoogle={false}
    >
      <p className="switch">
        Remembered it? <a href="/login">Sign in</a>
      </p>
    </AuthForm>
  ) : (
    <div className="page">
      <h1>Reset your password</h1>
      <NotConfigured />
    </div>
  );
}

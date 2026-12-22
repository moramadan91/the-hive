export const dynamic = "force-dynamic";
import { getSiteOrigin, isSupabaseConfigured } from "../../lib/config.ts";
import { AuthForm, NotConfigured } from "../auth-form.tsx";
import { signup } from "../actions.ts";

export default function Signup() {
  return isSupabaseConfigured() && getSiteOrigin() ? (
    <AuthForm
      title="Create an account"
      action={signup}
      submitLabel="Create account"
      pendingLabel="Creating account"
      passwordAutoComplete="new-password"
      passwordHint="Use at least 8 characters, with a letter and a number."
      confirmPassword
    >
      <p className="switch">
        Already have an account? <a href="/login">Sign in</a>
      </p>
    </AuthForm>
  ) : (
    <div className="page">
      <h1>Create an account</h1>
      <NotConfigured />
    </div>
  );
}

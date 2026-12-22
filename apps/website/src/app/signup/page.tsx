export const dynamic = "force-dynamic";
import { getSiteOrigin, isSupabaseConfigured } from "../../lib/config.ts";
import { AuthForm, NotConfigured } from "../auth-form.tsx";
import { signup } from "../actions.ts";

export default function Signup() {
  return (
    <div className="page glass">
      <h1>Create an account</h1>
      {isSupabaseConfigured() && getSiteOrigin() ? (
        <>
          <p>Use a password of at least 12 characters.</p>
          <AuthForm
            action={signup}
            submitLabel="Create account"
            passwordAutoComplete="new-password"
          />
          <p>
            Already have an account? <a href="/login">Sign in</a>.
          </p>
        </>
      ) : (
        <NotConfigured />
      )}
    </div>
  );
}

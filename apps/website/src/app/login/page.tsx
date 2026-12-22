export const dynamic = "force-dynamic";
import { isSupabaseConfigured } from "../../lib/config.ts";
import { AuthForm, NotConfigured } from "../auth-form.tsx";
import { login } from "../actions.ts";

export default function Login() {
  return (
    <div className="page glass">
      <h1>Sign in</h1>
      {isSupabaseConfigured() ? (
        <>
          <AuthForm
            action={login}
            submitLabel="Sign in"
            passwordAutoComplete="current-password"
          />
          <p>
            New here? <a href="/signup">Create an account</a>. Forgot your
            password? <a href="/reset">Reset it</a>.
          </p>
        </>
      ) : (
        <NotConfigured />
      )}
    </div>
  );
}

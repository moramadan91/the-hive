export const dynamic = "force-dynamic";
import { getSiteOrigin, isSupabaseConfigured } from "../../lib/config.ts";
import { AuthForm, NotConfigured } from "../auth-form.tsx";
import { reset } from "../actions.ts";

export default function Reset() {
  return (
    <div className="page glass">
      <h1>Reset your password</h1>
      {isSupabaseConfigured() && getSiteOrigin() ? (
        <AuthForm
          action={reset}
          submitLabel="Send reset link"
          passwordAutoComplete="off"
          showPassword={false}
          showGoogle={false}
        />
      ) : (
        <NotConfigured />
      )}
    </div>
  );
}

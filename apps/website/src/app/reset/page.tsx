export const dynamic = "force-dynamic";
import { getSiteOrigin, isSupabaseConfigured } from "../../lib/config.ts";
import { problemMessage } from "../../lib/account.ts";
import { AuthForm, NotConfigured } from "../auth-form.tsx";
import { reset } from "../actions.ts";
export default async function Reset({
  searchParams,
}: {
  searchParams: Promise<{ problem?: string }>;
}) {
  const problem = problemMessage((await searchParams).problem, true);
  return isSupabaseConfigured() && getSiteOrigin() ? (
    <AuthForm
      title="Reset your password"
      intro="We will email you a link to set a new one."
      action={reset}
      submitLabel="Send reset link"
      pendingLabel="Sending link"
      showPassword={false}
      showGoogle={false}
      problem={problem}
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

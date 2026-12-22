export const dynamic = "force-dynamic";
import { isSupabaseConfigured } from "../../lib/config.ts";
import { problemMessage } from "../../lib/account.ts";
import { createSupabaseServerClient } from "../../lib/supabase-server.ts";
import { AuthForm, NotConfigured } from "../auth-form.tsx";
import { login } from "../actions.ts";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ joined?: string; problem?: string }>;
}) {
  const params = await searchParams;
  if (!isSupabaseConfigured())
    return (
      <div className="page">
        <h1>Sign in</h1>
        <NotConfigured />
      </div>
    );
  let joined: string | undefined;
  if (params.joined) {
    const supabase = await createSupabaseServerClient();
    if ((await supabase?.auth.getUser())?.data.user) joined = "/account";
  }
  return (
    <AuthForm
      title="Sign in"
      action={login}
      submitLabel="Sign in"
      pendingLabel="Signing in"
      passwordAutoComplete="current-password"
      forgot
      joined={joined}
      problem={problemMessage(params.problem)}
    >
      <p className="switch">
        New here? <a href="/signup">Create an account</a>
      </p>
    </AuthForm>
  );
}

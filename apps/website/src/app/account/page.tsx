export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../../lib/supabase-server.ts";
import { AccountForms } from "./account-forms.tsx";
import { signOut } from "../actions.ts";
import { browserLabel } from "../../lib/account.ts";

type Session = {
  id: string;
  device_id: string | null;
  name: string | null;
  platform: string | null;
  user_agent: string | null;
  created_at: string;
  last_active_at: string;
  is_current: boolean;
};
export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ changed?: string }>;
}) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  const [profileResult, sessionsResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.rpc("list_sessions"),
  ]);
  const profile = profileResult.data as { display_name?: string | null } | null;
  const sessions = (sessionsResult.data ?? []) as Session[];
  const changed = (await searchParams).changed === "password";
  const metadataName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : "";
  const emailIdentity =
    user.identities?.some((identity) => identity.provider === "email") ?? false;
  return (
    <div className="page account-page">
      <h1>Your account</h1>
      <section>
        <h2>Profile</h2>
        <AccountForms
          mode="profile"
          value={profile?.display_name ?? ""}
          placeholder={metadataName}
          email={user.email ?? ""}
          {...(profileResult.error
            ? { loadError: "Could not load your profile." }
            : {})}
        />
      </section>
      <section>
        <h2>Password</h2>
        {changed ? <p role="status">Password changed</p> : null}
        <AccountForms
          mode={emailIdentity ? "password" : "email-link"}
          email={user.email ?? ""}
        />
      </section>
      <section>
        <h2>Where you are signed in</h2>
        {sessionsResult.error ? (
          <p role="alert" className="error">
            Could not load your sessions. Try again later.
          </p>
        ) : (
          <>
            <ul className="session-list">
              {sessions.map((session) => (
                <li key={session.id}>
                  <div>
                    <strong>
                      {session.device_id
                        ? session.name || "Computer"
                        : session.is_current
                          ? "This browser"
                          : "Browser"}
                    </strong>
                    <small>
                      {session.device_id
                        ? devicePlatform(session.platform)
                        : browserLabel(session.user_agent)}
                      {", "}
                      <time dateTime={session.last_active_at}>
                        {readableDate(session.last_active_at)}
                      </time>
                    </small>
                  </div>
                  {!session.is_current ? (
                    <AccountForms
                      mode="revoke"
                      sessionId={session.id}
                      computer={Boolean(session.device_id)}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            {sessions.some((s) => !s.is_current) ? (
              <AccountForms mode="revoke-others" />
            ) : null}
          </>
        )}
      </section>
      <section>
        <h2>Sign out</h2>
        <p>Only this browser. Your computers stay signed in.</p>
        <form action={signOut}>
          <button className="quiet" type="submit">
            Sign out
          </button>
        </form>
      </section>
    </div>
  );
}
function ago(value: number, unit: string) {
  const n = Math.floor(value);
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

function readableDate(value: string) {
  const date = new Date(value);
  const elapsed = Date.now() - date.getTime();
  if (!Number.isFinite(elapsed)) return "activity unknown";
  if (elapsed < 60_000) return "just now";
  if (elapsed < 3_600_000) return ago(elapsed / 60_000, "minute");
  if (elapsed < 86_400_000) return ago(elapsed / 3_600_000, "hour");
  return date.toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function devicePlatform(value: string | null) {
  const platform = (value ?? "").toLowerCase();
  if (platform.includes("mac")) return "Mac";
  if (platform.includes("win")) return "Windows";
  if (platform.includes("iphone") || platform.includes("ios")) return "iPhone";
  if (platform.includes("android")) return "Android";
  return value || "Device";
}

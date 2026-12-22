export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../../lib/supabase-server.ts";
import { revokeDevice, signOut } from "../actions.ts";
import { RevokeButton } from "./revoke-button.tsx";

type Device = {
  id: string;
  name: string;
  platform: string;
  last_seen_at: string | null;
  revoked_at: string | null;
};

export default async function Account({
  searchParams,
}: {
  searchParams?: Promise<{ revoke?: string }>;
}) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const { data, error: devicesError } = await supabase
    .from("devices")
    .select("id, name, platform, last_seen_at, revoked_at")
    .order("created_at", { ascending: true });
  const devices = (data ?? []) as Device[];
  const params = searchParams ? await searchParams : {};
  const revokeFailed = params.revoke === "error";

  return (
    <div className="page glass">
      <h1>Your account</h1>
      <p>{user.email}</p>
      <h2>Devices</h2>
      {revokeFailed ? (
        <p role="alert" className="error">
          Could not revoke that device. Please try again.
        </p>
      ) : null}
      {devicesError ? (
        <p role="alert" className="error">
          Could not load your devices. Please try again.
        </p>
      ) : devices.length === 0 ? (
        <p>No devices yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Platform</th>
              <th scope="col">Last seen</th>
              <th scope="col">Status</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d) => (
              <tr key={d.id}>
                <td>{d.name}</td>
                <td>{d.platform}</td>
                <td>{d.last_seen_at ?? "Never"}</td>
                <td>{d.revoked_at ? "Revoked" : "Active"}</td>
                <td>
                  {d.revoked_at ? null : (
                    <RevokeButton deviceId={d.id} action={revokeDevice} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form action={signOut}>
        <button className="quiet" type="submit">
          Sign out
        </button>
      </form>
    </div>
  );
}

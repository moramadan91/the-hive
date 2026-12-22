export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../../../lib/supabase-server.ts";
import { ResetNewForm } from "./reset-new-form.tsx";

export default async function ResetNew() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return (
    <div className="page glass">
      <h1>Set a new password</h1>
      <p>Use a password of at least 12 characters.</p>
      <ResetNewForm />
    </div>
  );
}

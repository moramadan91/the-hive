import { JoinScene } from "@the-hive/ui/join-scene.tsx";

export const metadata = { title: "Back to the app | The Hive" };

export default async function SignedIn({
  searchParams,
}: {
  searchParams: Promise<{ failed?: string }>;
}) {
  const failed = Boolean((await searchParams).failed);
  return (
    <div className="auth">
      <div className="auth-form">
        <h1>{failed ? "Sign-in did not finish" : "This computer joined"}</h1>
        <p role="status">
          {failed
            ? "Go back to The Hive and try again. You can close this tab."
            : "Go back to The Hive to carry on. You can close this tab."}
        </p>
      </div>
      <div className="auth-scene">
        <JoinScene state={failed ? "error" : "joined"} letter="" />
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { JoinScene, type JoinState } from "@the-hive/ui/join-scene.tsx";

type Account = {
  state: "signed_out" | "working" | "waiting" | "signed_in";
  email: string | null;
  name: string | null;
  device: string | null;
  error: string | null;
};
type Run = (command: string, args?: Record<string, string>) => Promise<void>;

/** The runner owns the session. The window only sees what to show. */
export function useAccount(ready: boolean): [Account, Run] {
  const [account, setAccount] = useState<Account>({
    state: "signed_out",
    email: null,
    name: null,
    device: null,
    error: null,
  });
  const latest = useRef(0);
  const run: Run = async (command, args) => {
    const turn = ++latest.current;
    try {
      const next = await invoke<Account>(command, args);
      if (turn === latest.current) setAccount(next);
    } catch (e) {
      if (command !== "account_status")
        setAccount((a) => ({ ...a, state: "signed_out", error: String(e) }));
    }
  };
  const busy = account.state === "working" || account.state === "waiting";
  useEffect(() => {
    if (!ready) return;
    void run("account_status");
    const id = setInterval(() => void run("account_status"), busy ? 500 : 5000);
    return () => clearInterval(id);
  }, [ready, busy]);
  return [account, run];
}

const site = (page: string) => void invoke("open_site", { page });

export function AccountPage({ account, run }: { account: Account; run: Run }) {
  const [email, setEmail] = useState("");
  const [visible, setVisible] = useState(false);
  const { state, error } = account;
  const busy = state === "working" || state === "waiting";
  const scene: JoinState =
    state === "signed_in"
      ? "joined"
      : busy
        ? "working"
        : error
          ? "error"
          : "idle";
  return (
    <div className="account">
      {state === "signed_in" ? (
        <div className="account-panel">
          <h2>{account.name || account.email}</h2>
          <dl>
            <dt>Email</dt>
            <dd>{account.email}</dd>
            <dt>This computer</dt>
            <dd>{account.device}</dd>
          </dl>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="account-actions">
            <button className="btn" onClick={() => site("account")}>
              Manage devices
            </button>
            <button
              className="btn"
              onClick={() => void run("account_sign_out")}
            >
              Sign out
            </button>
          </div>
        </div>
      ) : (
        <div className="account-panel">
          <h2>Sign in</h2>
          <p className="muted">
            Optional. It adds this computer to your account, where you can
            remove it from anywhere.
          </p>
          <button
            className="btn"
            disabled={busy}
            onClick={() => void run("account_google")}
          >
            Continue with Google
          </button>
          <p className="or">or with email</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void run("account_sign_in", {
                email: email.trim(),
                password: String(form.get("password")),
              });
            }}
          >
            <label htmlFor="account-email">Email</label>
            <input
              id="account-email"
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby={error ? "account-error" : undefined}
              required
            />
            <label htmlFor="account-password">Password</label>
            <div className="password">
              <input
                id="account-password"
                name="password"
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                aria-pressed={visible}
                aria-label="Show password"
                onClick={() => setVisible(!visible)}
              >
                {visible ? "Hide" : "Show"}
              </button>
            </div>
            {error && (
              <p role="alert" id="account-error" className="error">
                {error}
              </p>
            )}
            <button className="btn primary" disabled={busy}>
              {state === "working" ? "Signing in" : "Sign in"}
            </button>
          </form>
          <div className="account-links">
            <button className="text-button" onClick={() => site("signup")}>
              Create an account
            </button>
            <button className="text-button" onClick={() => site("reset")}>
              Forgot your password?
            </button>
          </div>
        </div>
      )}
      <div className="account-scene">
        <JoinScene state={scene} letter={account.email || email.trim()} />
        <p role="status">
          {state === "waiting"
            ? "Finish signing in with your browser"
            : state === "working"
              ? "Reaching the hive"
              : state === "signed_in"
                ? "This computer is part of your hive"
                : error
                  ? "Not connected"
                  : "The empty cell is yours"}
        </p>
        {state === "waiting" && (
          <button className="btn" onClick={() => void run("account_cancel")}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

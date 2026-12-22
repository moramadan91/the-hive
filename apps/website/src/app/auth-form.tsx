"use client";
import { useRouter } from "next/navigation";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { JoinScene, type JoinState } from "@the-hive/ui/join-scene.tsx";
import type { AuthState } from "./actions.ts";
import { google, resend } from "./actions.ts";
import { PasswordField } from "./password-field.tsx";
import { PASSWORD_MISMATCH_MESSAGE } from "../lib/config.ts";

type Action = (state: AuthState, form: FormData) => Promise<AuthState>;

const captions: Record<JoinState, string> = {
  idle: "The empty cell is yours",
  working: "Reaching the hive",
  error: "Not connected",
  joined: "You are in",
};

/** Your cell grows until it fills the screen, then opens on the next page. */
async function enter(next: string, go: (path: string) => void) {
  const cell = document.querySelector(".join-scene [data-you] circle");
  if (!cell || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return go(next);
  const box = cell.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const cover = document.createElement("div");
  cover.className = "join-cover";
  document.body.append(cover);
  const far = Math.hypot(
    Math.max(x, innerWidth - x),
    Math.max(y, innerHeight - y),
  );
  await cover.animate(
    [
      { clipPath: `circle(${box.width / 2}px at ${x}px ${y}px)` },
      { clipPath: `circle(${far}px at ${x}px ${y}px)` },
    ],
    { duration: 600, easing: "cubic-bezier(0.7, 0, 0.3, 1)", fill: "forwards" },
  ).finished;
  go(next);
  const until = performance.now() + 5000;
  while (location.pathname !== next && performance.now() < until)
    await new Promise(requestAnimationFrame);
  await cover.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 350,
    easing: "ease-out",
    fill: "forwards",
  }).finished;
  cover.remove();
}

export function AuthForm({
  title,
  intro,
  action,
  submitLabel,
  pendingLabel,
  passwordAutoComplete,
  passwordHint,
  confirmPassword = false,
  showPassword = true,
  showGoogle = true,
  forgot = false,
  joined,
  problem,
  children,
}: {
  title: string;
  intro?: string;
  action: Action;
  submitLabel: string;
  pendingLabel: string;
  passwordAutoComplete?: string;
  passwordHint?: string;
  confirmPassword?: boolean;
  showPassword?: boolean;
  showGoogle?: boolean;
  forgot?: boolean;
  /** Where to go when sign-in already happened, as after Google. */
  joined?: string | undefined;
  /** Why an email link or Google brought the visitor back here. */
  problem?: string | null;
  children?: ReactNode;
}) {
  const router = useRouter();
  const [state, dispatch, pending] = useActionState(action, { next: joined });
  const [gState, gDispatch, gPending] = useActionState(google, {});
  const [email, setEmail] = useState("");
  const [resendState, resendDispatch, resendPending] = useActionState(
    resend,
    {},
  );
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const confirmationRef = useRef<HTMLInputElement>(null);
  function updatePassword(value: string) {
    setPassword(value);
    if (confirmationRef.current)
      confirmationRef.current.setCustomValidity(
        value === confirmation ? "" : PASSWORD_MISMATCH_MESSAGE,
      );
  }
  function updateConfirmation(value: string) {
    setConfirmation(value);
    confirmationRef.current?.setCustomValidity(
      password === value ? "" : PASSWORD_MISMATCH_MESSAGE,
    );
  }
  useEffect(() => {
    if (confirmPassword && state.notice) {
      setPassword("");
      setConfirmation("");
    }
  }, [confirmPassword, state]);
  const error = state.error ?? gState.error;
  const busy = pending || gPending;
  const scene: JoinState = state.next
    ? "joined"
    : busy
      ? "working"
      : error
        ? "error"
        : "idle";
  const next = state.next;

  return (
    <div className="auth">
      <div className="auth-form" data-joined={next ? "" : undefined}>
        <h1>{title}</h1>
        {intro ? <p>{intro}</p> : null}
        {next ? (
          <p role="status">
            You are signed in. <a href={next}>Open your account</a>
          </p>
        ) : null}
        {state.notice ? (
          <p role="status" className="notice">
            {state.notice}
          </p>
        ) : null}
        {problem && !state.error && !state.notice && !next ? (
          <p role="alert" className="error problem">
            {problem}
          </p>
        ) : null}
        {state.email ? (
          <form action={resendDispatch} className="resend">
            <input type="hidden" name="email" value={state.email} />
            <button className="quiet" disabled={resendPending}>
              {resendPending ? "Sending" : "Send the confirmation again"}
            </button>
            {resendState.error ? (
              <p role="alert" className="error">
                {resendState.error}
              </p>
            ) : resendState.notice ? (
              <p role="status">{resendState.notice}</p>
            ) : null}
          </form>
        ) : null}
        {showGoogle ? (
          <>
            <form action={gDispatch}>
              <button className="quiet google" type="submit" disabled={busy}>
                <GoogleMark />
                Continue with Google
              </button>
            </form>
            <p className="or">or with email</p>
          </>
        ) : null}
        <form action={dispatch}>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "auth-error" : undefined}
            required
          />
          {showPassword ? (
            <>
              <PasswordField
                id="password"
                name="password"
                label="Password"
                autoComplete={passwordAutoComplete ?? "current-password"}
                minLength={confirmPassword ? 8 : undefined}
                describedBy={passwordHint ? "password-hint" : undefined}
                besideLabel={
                  forgot ? <a href="/reset">Forgot it?</a> : undefined
                }
                value={confirmPassword ? password : undefined}
                onChange={confirmPassword ? updatePassword : undefined}
              />
              {passwordHint ? (
                <p id="password-hint" className="hint">
                  {passwordHint}
                </p>
              ) : null}
              {confirmPassword ? (
                <PasswordField
                  id="confirm-password"
                  name="confirm_password"
                  label="Confirm password"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={updateConfirmation}
                  inputRef={confirmationRef}
                />
              ) : null}
            </>
          ) : null}
          {error ? (
            <p role="alert" id="auth-error" className="error">
              {error}
            </p>
          ) : null}
          <button className="primary" type="submit" disabled={busy}>
            {pending ? pendingLabel : submitLabel}
          </button>
        </form>
        {children}
      </div>
      <div className="auth-scene">
        <JoinScene
          state={scene}
          letter={email.trim()}
          onJoined={() => {
            if (next) void enter(next, (path) => router.replace(path));
          }}
        />
        <p aria-live="polite">{captions[scene]}</p>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export function NotConfigured() {
  return <p>Accounts are not open yet.</p>;
}

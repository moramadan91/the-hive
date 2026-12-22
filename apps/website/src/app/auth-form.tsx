"use client";
import { useActionState } from "react";
import type { AuthState } from "./actions.ts";
import { google } from "./actions.ts";

type Action = (state: AuthState, form: FormData) => Promise<AuthState>;

export function AuthForm({
  action,
  submitLabel,
  passwordAutoComplete,
  showPassword = true,
  showGoogle = true,
}: {
  action: Action;
  submitLabel: string;
  passwordAutoComplete: string;
  showPassword?: boolean;
  showGoogle?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  const [gState, gDispatch, gPending] = useActionState(google, {});
  const error = state.error ?? gState.error;
  return (
    <>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      {state.notice ? <p role="status">{state.notice}</p> : null}
      <form action={dispatch}>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
        {showPassword ? (
          <>
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={passwordAutoComplete}
              required
              minLength={12}
            />
          </>
        ) : null}
        <button className="primary" type="submit" disabled={pending}>
          {submitLabel}
        </button>
      </form>
      {showGoogle ? (
        <form action={gDispatch}>
          <button className="quiet" type="submit" disabled={gPending}>
            Continue with Google
          </button>
        </form>
      ) : null}
    </>
  );
}

export function NotConfigured() {
  return <p>Accounts are not open yet.</p>;
}

"use client";
import { useActionState } from "react";
import { updatePassword } from "../../actions.ts";

export function ResetNewForm() {
  const [state, dispatch, pending] = useActionState(updatePassword, {});
  return (
    <>
      {state.error ? (
        <p role="alert" className="error">
          {state.error}
        </p>
      ) : null}
      <form action={dispatch}>
        <label htmlFor="password">New password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
        />
        <button className="primary" type="submit" disabled={pending}>
          Set new password
        </button>
      </form>
    </>
  );
}

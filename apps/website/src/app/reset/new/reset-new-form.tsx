"use client";
import { useActionState, useRef, useState } from "react";
import { updatePassword } from "../../actions.ts";
import { PASSWORD_MISMATCH_MESSAGE } from "../../../lib/config.ts";
import { PasswordField } from "../../password-field.tsx";

export function ResetNewForm() {
  const [state, dispatch, pending] = useActionState(updatePassword, {});
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const confirmationRef = useRef<HTMLInputElement>(null);
  return (
    <>
      {state.error ? (
        <p role="alert" className="error">
          {state.error}
        </p>
      ) : null}
      <form action={dispatch}>
        <PasswordField
          id="password"
          name="password"
          label="New password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(value) => {
            setPassword(value);
            confirmationRef.current?.setCustomValidity(
              value === confirmation ? "" : PASSWORD_MISMATCH_MESSAGE,
            );
          }}
        />
        <PasswordField
          id="confirm-password"
          name="confirm_password"
          label="Confirm password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(value) => {
            setConfirmation(value);
            confirmationRef.current?.setCustomValidity(
              password === value ? "" : PASSWORD_MISMATCH_MESSAGE,
            );
          }}
          inputRef={confirmationRef}
        />
        <button className="primary" type="submit" disabled={pending}>
          Set new password
        </button>
      </form>
    </>
  );
}

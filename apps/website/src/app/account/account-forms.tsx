"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { PASSWORD_MISMATCH_MESSAGE } from "../../lib/config.ts";
import { PasswordField } from "../password-field.tsx";
import {
  changePassword,
  revokeOthers,
  revokeSession,
  saveProfile,
  sendPasswordLink,
  type AuthState,
} from "../actions.ts";
type State = { error?: string; notice?: string };
export function AccountForms(
  props:
    | {
        mode: "profile";
        value: string;
        placeholder: string;
        email: string;
        loadError?: string;
      }
    | { mode: "password"; email: string }
    | { mode: "email-link"; email: string }
    | { mode: "revoke"; sessionId: string; computer: boolean }
    | { mode: "revoke-others" },
) {
  if (props.mode === "profile") return <ProfileForm {...props} />;
  if (props.mode === "password") return <PasswordForm email={props.email} />;
  if (props.mode === "email-link") return <LinkForm email={props.email} />;
  if (props.mode === "revoke") return <RevokeForm {...props} />;
  return (
    <StatusForm
      action={revokeOthers}
      label="Sign out everywhere else"
      confirmText="Sign out all other sessions?"
    />
  );
}
function Message({ state, id }: { state: State; id: string }) {
  return state.error ? (
    <p id={id} role="alert" className="error">
      {state.error}
    </p>
  ) : state.notice ? (
    <p id={id} role="status">
      {state.notice}
    </p>
  ) : null;
}
function ProfileForm({
  value,
  placeholder,
  email,
  loadError,
}: {
  value: string;
  placeholder: string;
  email: string;
  loadError?: string;
}) {
  const [state, action, pending] = useActionState(saveProfile, {});
  return (
    <>
      <p>Email: {email}</p>
      {loadError ? (
        <p role="alert" className="error">
          {loadError}
        </p>
      ) : (
        <form action={action}>
          <label htmlFor="display-name">Display name</label>
          <input
            id="display-name"
            name="display_name"
            defaultValue={value}
            placeholder={placeholder || "Your name"}
            maxLength={80}
            aria-describedby="profile-message"
          />
          <Message state={state} id="profile-message" />
          <button className="primary" disabled={pending}>
            {pending ? "Saving" : "Save"}
          </button>
        </form>
      )}
    </>
  );
}
function PasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(changePassword, {});
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const confirmationRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.notice) {
      setPassword("");
      setConfirmation("");
    }
  }, [state]);
  return (
    <form action={action}>
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={email}
        readOnly
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
      />
      <PasswordField
        id="current-password"
        name="current_password"
        label="Current password"
        autoComplete="current-password"
        describedBy="password-message"
      />
      <PasswordField
        id="new-password"
        name="password"
        label="New password"
        autoComplete="new-password"
        minLength={8}
        describedBy="password-message"
        value={password}
        onChange={(value) => {
          setPassword(value);
          confirmationRef.current?.setCustomValidity(
            value === confirmation ? "" : PASSWORD_MISMATCH_MESSAGE,
          );
        }}
      />
      <PasswordField
        id="confirm-new-password"
        name="confirm_password"
        label="Confirm new password"
        autoComplete="new-password"
        describedBy="password-message"
        value={confirmation}
        onChange={(value) => {
          setConfirmation(value);
          confirmationRef.current?.setCustomValidity(
            password === value ? "" : PASSWORD_MISMATCH_MESSAGE,
          );
        }}
        inputRef={confirmationRef}
      />
      <Message state={state} id="password-message" />
      <button className="primary" disabled={pending}>
        {pending ? "Changing password" : "Change password"}
      </button>
    </form>
  );
}
function LinkForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(sendPasswordLink, {});
  return (
    <form action={action}>
      <p>You sign in with Google. The link goes to {email}.</p>
      <Message state={state} id="email-link-message" />
      <button className="quiet" disabled={pending}>
        {pending ? "Sending link" : "Email me a link to set a password"}
      </button>
    </form>
  );
}
function RevokeForm({
  sessionId,
  computer,
}: {
  sessionId: string;
  computer: boolean;
}) {
  return (
    <StatusForm
      action={revokeSession}
      hiddenName="session_id"
      hiddenValue={sessionId}
      label={computer ? "Remove" : "Sign out"}
      confirmText={
        computer ? "Remove this computer?" : "Sign out this browser?"
      }
    />
  );
}
function StatusForm({
  action,
  hiddenName,
  hiddenValue,
  label,
  confirmText,
}: {
  action: (state: State, form: FormData) => Promise<State>;
  hiddenName?: string;
  hiddenValue?: string;
  label: string;
  confirmText: string;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  return (
    <form action={dispatch}>
      {hiddenName ? (
        <input type="hidden" name={hiddenName} value={hiddenValue} />
      ) : null}
      <Message state={state} id={`status-${hiddenValue ?? "others"}`} />
      <button
        className="quiet"
        disabled={pending}
        onClick={(event) => {
          if (!window.confirm(confirmText)) event.preventDefault();
        }}
      >
        {label}
      </button>
    </form>
  );
}

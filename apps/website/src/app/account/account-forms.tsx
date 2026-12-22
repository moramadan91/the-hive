"use client";
import { useActionState } from "react";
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
      <label htmlFor="current-password">Current password</label>
      <input
        id="current-password"
        name="current_password"
        type="password"
        autoComplete="current-password"
        required
        aria-describedby="password-message"
      />
      <label htmlFor="new-password">New password</label>
      <input
        id="new-password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        aria-describedby="password-message"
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

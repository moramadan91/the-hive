"use client";
import { useState, type ReactNode, type RefObject } from "react";

export function PasswordField({
  id,
  name,
  label,
  autoComplete,
  minLength,
  describedBy,
  besideLabel,
  value,
  onChange,
  inputRef,
}: {
  id: string;
  name: string;
  label: string;
  autoComplete: string;
  minLength?: number | undefined;
  describedBy?: string | undefined;
  besideLabel?: ReactNode;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  inputRef?: RefObject<HTMLInputElement | null> | undefined;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <div className="label-row">
        <label htmlFor={id}>{label}</label>
        {besideLabel}
      </div>
      <div className="password">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={minLength}
          aria-describedby={describedBy}
          value={value}
          onChange={
            onChange ? (event) => onChange(event.target.value) : undefined
          }
          required
        />
        <button
          type="button"
          aria-label="Show password"
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {visible ? (
              <>
                <path d="M3 3l18 18" />
                <path d="M10.6 10.6a2 2 0 002.8 2.8" />
                <path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.3 9.5 7-.4 1.1-1.1 2.2-2 3.1M6.2 6.2C4.3 7.5 3 9.5 2.5 12c.7 2.1 3.9 7 9.5 7 1 0 2-.2 2.9-.5" />
              </>
            ) : (
              <>
                <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
                <circle cx="12" cy="12" r="3" />
              </>
            )}
          </svg>
        </button>
      </div>
    </>
  );
}

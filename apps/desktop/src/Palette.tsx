import React, { useEffect, useRef, useState } from "react";
import { groups } from "./types";
import { Icon } from "./icons";

type Theme = "system" | "dark" | "light";
export function Palette({
  open,
  onClose,
  area,
  onNavigate,
  theme,
  onTheme,
  onRefresh,
  onCheckUpdates,
}: {
  open: boolean;
  onClose: () => void;
  area: string;
  onNavigate: (a: string) => void;
  theme: Theme;
  onTheme: (t: Theme) => void;
  onRefresh: () => void;
  onCheckUpdates: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState(0);
  const areas = Object.values(groups).flat();
  const entries = [
    ...areas.map((label) => ({
      group: "Go to",
      label,
      run: () => onNavigate(label),
    })),
    ...[
      "Add project",
      "Use dark theme",
      "Use light theme",
      "Use system theme",
      "Refresh",
      "Check for updates",
    ].map((label) => ({
      group: "Actions",
      label,
      run: () => {
        if (label === "Add project") onNavigate("Projects");
        else if (label === "Refresh") onRefresh();
        else if (label === "Check for updates") onCheckUpdates();
        else
          onTheme(
            label === "Use dark theme"
              ? "dark"
              : label === "Use light theme"
                ? "light"
                : "system",
          );
      },
    })),
  ].filter((e) => e.label.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      setQuery("");
      setSelected(0);
      d.showModal();
      requestAnimationFrame(() => input.current?.focus());
    } else if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    document
      .getElementById(`palette-option-${selected}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Command palette"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          setSelected(
            (v) =>
              (v + (e.key === "ArrowDown" ? 1 : entries.length - 1)) %
              Math.max(entries.length, 1),
          );
        }
        if (e.key === "Enter" && entries[selected]) {
          e.preventDefault();
          entries[selected].run();
          onClose();
        }
      }}
    >
      <div className="palette-input">
        <Icon name="Search" />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-options"
          aria-activedescendant={
            entries.length ? `palette-option-${selected}` : undefined
          }
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(0);
          }}
          placeholder="Search areas and actions"
        />
      </div>
      <div id="palette-options" role="listbox" className="palette-options">
        {entries.length ? (
          entries.map((entry, i) => (
            <button
              id={`palette-option-${i}`}
              role="option"
              aria-selected={i === selected}
              key={entry.label}
              className={i === selected ? "selected" : ""}
              onMouseMove={() => setSelected(i)}
              onClick={() => {
                entry.run();
                onClose();
              }}
            >
              <span>
                {entry.group === "Go to" ? (
                  <Icon name={entry.label} />
                ) : (
                  <Icon
                    name={
                      entry.label === "Add project"
                        ? "Plus"
                        : entry.label.startsWith("Use")
                          ? "Sun"
                          : "Search"
                    }
                  />
                )}
              </span>
              {entry.label}
              {entry.label === area && <small>Current</small>}
              {entry.label.startsWith("Use") &&
                entry.label.toLowerCase().includes(theme) && (
                  <small>Current</small>
                )}
            </button>
          ))
        ) : (
          <p className="no-match">No match</p>
        )}
      </div>
      <footer>
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> to navigate
        </span>
        <span>
          <kbd>↵</kbd> to select
        </span>
        <span>
          <kbd>esc</kbd> to close
        </span>
      </footer>
    </dialog>
  );
}

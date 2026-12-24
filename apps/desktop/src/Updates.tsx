import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export type UpdateStatus = {
  state: "idle" | "checking" | "downloading" | "ready" | "installing" | "error";
  current: string;
  version: string | null;
  progress: number | null;
  checked_at: number | null;
  auto: boolean;
  /** The Microsoft Store installs the updates. */
  store: boolean;
  error: string | null;
};
export function useUpdates(enabled: boolean) {
  const [status, setStatus] = useState<UpdateStatus>({
    state: "idle",
    current: "—",
    version: null,
    progress: null,
    checked_at: null,
    auto: true,
    store: false,
    error: null,
  });
  const refresh = useCallback(
    () =>
      invoke<UpdateStatus>("update_status")
        .then(setStatus)
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = window.setInterval(
      () => void refresh(),
      ["checking", "downloading", "installing"].includes(status.state)
        ? 1000
        : 5000,
    );
    return () => window.clearInterval(timer);
  }, [enabled, refresh, status.state]);
  const check = useCallback(() => {
    void invoke("update_check")
      .then(refresh)
      .catch(() => {});
  }, [refresh]);
  const install = useCallback(() => {
    void invoke("update_install")
      .then(refresh)
      .catch(() => {});
  }, [refresh]);
  const setAuto = useCallback((auto: boolean) => {
    void invoke<UpdateStatus>("update_set_auto", { enabled: auto })
      .then(setStatus)
      .catch(() => {});
  }, []);
  return { status, check, install, setAuto };
}
export function updateMessage(s: UpdateStatus): string {
  if (s.store) return "The Microsoft Store installs updates";
  if (s.error) return s.error;
  if (s.state === "checking") return "Checking for updates";
  if (s.state === "downloading")
    return `Downloading ${s.version}, ${Math.round((s.progress ?? 0) * 100)}%`;
  if (s.state === "ready") return `Version ${s.version} is ready`;
  if (s.state === "installing") return "Installing update";
  if (s.checked_at) {
    const min = Math.max(0, Math.floor((Date.now() - s.checked_at) / 60000));
    return min < 1
      ? "Up to date, checked just now"
      : `Up to date, checked ${min} minute${min === 1 ? "" : "s"} ago`;
  }
  return "Not checked yet";
}

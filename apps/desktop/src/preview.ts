// Sample data for `npm run dev` and the website tour. The app build never includes
// this file: vite builds index.html, which loads main.tsx.
import { mockIPC } from "@tauri-apps/api/mocks";
import type { Project } from "./types";

let projects: Project[] = [];
Object.assign(globalThis, { isTauri: true });
const out = { email: null, name: null, device: null, error: null };
let account: Record<string, unknown> = { ...out, state: "signed_out" };
const later = (next: Record<string, unknown>) =>
  setTimeout(() => (account = { ...out, ...next }), 1800);
const sara = {
  state: "signed_in",
  email: "sara@example.com",
  name: "Sara Example",
  device: "Sara's MacBook",
};
mockIPC((command, payload) => {
  if (command === "account_sign_in") {
    account = { ...out, state: "working" };
    later(
      (payload as { password: string }).password === "wrong"
        ? { state: "signed_out", error: "Email or password is not right." }
        : sara,
    );
  }
  if (command === "account_google") {
    account = { ...out, state: "waiting" };
    later(sara);
  }
  if (command === "account_sign_out" || command === "account_cancel")
    account = { ...out, state: "signed_out" };
  if (command.startsWith("account_")) return account;
  const args = payload as { path: string; id: string };
  if (command === "projects_list") return projects;
  if (command === "runner_status")
    return {
      state: "running",
      version: "preview",
      data_location: "Browser preview, nothing is saved",
    };
  if (command === "update_status")
    return {
      state: "idle",
      current: "0.0.3",
      version: null,
      progress: null,
      checked_at: Date.now(),
      auto: true,
      error: null,
    };
  if (command === "update_check") return undefined;
  if (command === "update_install") return undefined;
  if (command === "update_set_auto")
    return {
      state: "idle",
      current: "0.0.3",
      version: null,
      progress: null,
      checked_at: Date.now(),
      auto: (payload as { enabled: boolean }).enabled,
      error: null,
    };
  if (command === "projects_add") {
    const name = args.path.split(/[\\/]/).filter(Boolean).pop() ?? args.path;
    projects = [
      ...projects,
      {
        id: args.path,
        name,
        root_path: args.path,
        default_branch: "main",
        remote_enabled: 0,
      },
    ];
  }
  if (command === "projects_remove")
    projects = projects.filter((p) => p.id !== args.id);
});
await import("./main");

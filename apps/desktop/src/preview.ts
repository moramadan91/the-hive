// Browser-only design preview for `npm run dev`. The app build never includes
// this file: vite builds index.html, which loads main.tsx.
import { mockIPC } from "@tauri-apps/api/mocks";
import type { Project } from "./types";

let projects: Project[] = [];
Object.assign(globalThis, { isTauri: true });
mockIPC((command, payload) => {
  const args = payload as { path: string; id: string };
  if (command === "projects_list") return projects;
  if (command === "runner_status")
    return {
      state: "running",
      version: "preview",
      data_location: "Browser preview, nothing is saved",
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

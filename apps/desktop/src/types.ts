export type Project = {
  id: string;
  name: string;
  root_path: string;
  default_branch: string;
  remote_enabled: number;
  git: boolean;
};
export type Status = { state: string; version: string; data_location: string };
export const groups = {
  Work: [
    "Command Center",
    "Projects",
    "Task Queue",
    "Terminal",
    "Git and Diff",
    "Preview",
  ],
  Agents: ["Agent Manager", "AI Providers and Model Router", "Usage"],
  System: ["Integrations", "Devices and Remote Access", "Settings"],
};
export const descriptions: Record<string, string> = {
  "Task Queue": "Run and review local commands.",
  Terminal: "Open a shell in a project folder.",
  "Git and Diff": "Review project changes and worktrees.",
  Preview: "This area will show project previews when it is built.",
  "Agent Manager": "Check which agent programs are installed.",
  "AI Providers and Model Router":
    "This area will manage provider connections and model routing when it is built.",
  Usage: "This area will show usage records when it is built.",
  Integrations: "This area will manage integrations when it is built.",
  "Devices and Remote Access":
    "This area will manage paired devices and remote access when it is built.",
};

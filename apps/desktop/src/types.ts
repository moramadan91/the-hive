export type Project = {
  id: string;
  name: string;
  root_path: string;
  default_branch: string;
  remote_enabled: number;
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
  "Task Queue": "This area will show queued and active tasks when it is built.",
  Terminal: "This area will provide project terminal access when it is built.",
  "Git and Diff":
    "This area will show repository changes and diffs when it is built.",
  Preview: "This area will show project previews when it is built.",
  "Agent Manager": "This area will manage The Hive agents when it is built.",
  "AI Providers and Model Router":
    "This area will manage provider connections and model routing when it is built.",
  Usage: "This area will show usage records when it is built.",
  Integrations: "This area will manage integrations when it is built.",
  "Devices and Remote Access":
    "This area will manage paired devices and remote access when it is built.",
};

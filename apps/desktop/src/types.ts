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
    "Plans",
    "Task Queue",
    "Renders",
    "Images",
    "SEO",
    "Terminal",
    "Git and Diff",
    "Preview",
  ],
  Agents: ["Agent Manager", "AI Providers and Model Router", "Usage"],
  System: ["Integrations", "Devices and Remote Access", "Settings"],
};
export const descriptions: Record<string, string> = {
  Plans: "Give a goal to a lead agent and approve its plan.",
  "Task Queue": "Run and review local commands.",
  Renders: "Render videos and pictures, and watch them.",
  Images: "Describe a picture and Antigravity makes it.",
  SEO: "Check a site, and let your agents do the SEO work.",
  Terminal: "Open a shell in a project folder.",
  "Git and Diff": "Review project changes and worktrees.",
  Preview: "This area will show project previews when it is built.",
  "Agent Manager": "Connect and manage the agent programs on this computer.",
  "AI Providers and Model Router":
    "Manage the agents connected to this computer.",
  Usage: "See plan limits and counted work for each agent.",
  Integrations: "This area will manage integrations when it is built.",
  "Devices and Remote Access": "Manage paired phones and remote access.",
};

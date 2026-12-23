import React from "react";
import { markBlue, markPurple, markViewBox } from "./brand/mark";

const paths: Record<string, string> = {
  "Command Center": "M9 2v4m0 6v4M2 9h4m6 0h4M9 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  Projects:
    "M2.5 5a1.5 1.5 0 0 1 1.5-1.5h3l1.6 2H14A1.5 1.5 0 0 1 15.5 7v6A1.5 1.5 0 0 1 14 14.5H4A1.5 1.5 0 0 1 2.5 13z",
  Plans: "M4 3.5h3v3H4zM4 11.5h3v3H4zM10 5h5M10 13h5M5.5 6.5v5",
  "Task Queue": "M3 4.5h12M3 9h12M3 13.5h7",
  Renders:
    "M2.5 4h13v10h-13zM5.5 4v10m7-10v10M2.5 7.3h3M2.5 10.7h3m7-3.4h3m-3 3.4h3",
  Images: "M2.5 3.5h13v11h-13zM2.5 12l3.7-3.7 3.3 3.2 2-2 4 3.8M11.5 6.6v.1",
  // A magnifier over rising bars.
  SEO: "M3 14.5v-3M6.5 14.5v-5M10 14.5v-2M13.8 14.3l1.7 1.7M14.5 6.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
  Terminal: "M3 5l4 4-4 4M9.5 13.5H15",
  "Git and Diff": "M9 2.5 15.5 9 9 15.5 2.5 9zM6.5 9h5m-2.5-2v4",
  Preview: "M2.5 3.5h13v11h-13zM2.5 6.8h13",
  "Agent Manager":
    "M9 2v2m-4 1h8a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 4v.1m5-.1v.1M6 12h6",
  "AI Providers and Model Router":
    "M3 9h3.5M11.5 4.5H15M11.5 13.5H15M6.5 9l5-4.5m-5 4.5 5 4.5",
  Usage: "M3.5 14.5v-4M9 14.5v-11m5.5 11V8",
  Integrations: "M7 3v3m4-3v3M5 6h8v3a4 4 0 0 1-8 0zM9 13v2.5",
  "Devices and Remote Access": "M2.5 3.5h9v7h-9zM5 13.5h4M13 7h2.5v7.5H11V12",
  Settings:
    "M3 5.5h7m3.5 0H15M3 12.5h1.5m3.5 0H15m-3.2-5.3a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zm-5.6 7a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z",
  Search: "m13 13 3 3M14.2 8.6a5.6 5.6 0 1 1-11.2 0 5.6 5.6 0 0 1 11.2 0z",
  Sun: "M9 2v2m0 10v2M2 9h2m10 0h2M4 4l1.5 1.5m7 7L14 14m0-10-1.5 1.5m-7 7L4 14m8-5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  Moon: "M14.5 11A6 6 0 0 1 7 3.5 6.5 6.5 0 1 0 14.5 11z",
  Plus: "M9 3v12M3 9h12",
  Close: "m5 5 8 8m0-8-8 8",
  Chevron: "m6 7 3 3 3-3",
  Pause: "M6 4v10m6-10v10",
  Play: "m6 4 8 5-8 5z",
  Mic: "M9 2.5a2 2 0 0 1 2 2v4a2 2 0 0 1-4 0v-4a2 2 0 0 1 2-2zM4.5 8.5a4.5 4.5 0 0 0 9 0M9 13v2.5",
  Stop: "M5.5 5.5h7v7h-7z",
  Runner: "M5 5h8v8H5zM2 6v1m0 4v1m14-6v1m0 4v1M6 2v3m6-3v3M6 13v3m6-3v3",
};
export function Icon({ name }: { name: string }) {
  return (
    <svg className="ic" viewBox="0 0 18 18" aria-hidden="true">
      <path d={paths[name] || paths.Settings} />
    </svg>
  );
}
export function Mark({ light = false }: { light?: boolean }) {
  return (
    <svg className="mark" viewBox={markViewBox} aria-hidden="true">
      <path d={markBlue} fill={light ? "#A9DDFB" : "#75BCE8"} />
      <path d={markPurple} fill={light ? "#FFFFFF" : "#7868C6"} />
    </svg>
  );
}

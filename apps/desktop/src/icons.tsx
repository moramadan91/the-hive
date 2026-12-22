import React from "react";

const paths: Record<string, string> = {
  "Command Center": "M9 2l6 3.5v7L9 16l-6-3.5v-7zM9 6.2v5.6",
  Projects:
    "M2.5 5a1.5 1.5 0 0 1 1.5-1.5h3l1.6 2H14A1.5 1.5 0 0 1 15.500 7v6A1.500 1.500 0 0 1 14 14.500H4A1.500 1.500 0 0 1 2.500 13z",
  "Task Queue": "M3 4.500h12M3 9h12M3 13.500h7",
  Terminal: "M3 5l4 4-4 4M9.500 13.500H15",
  "Git and Diff":
    "M5 6.500v5M13 6.500v5M5 6.500a1.900 1.900 0 1 0 0-3.800 1.900 1.900 0 0 0 0 3.800zM5 15.300a1.900 1.900 0 1 0 0-3.800 1.900 1.900 0 0 0 0 3.800zM13 15.300a1.900 1.900 0 1 0 0-3.800 1.900 1.900 0 0 0 0 3.800zM13 6.500a2 2 0 0 0-2-2H9.500",
  Preview: "M2.500 3.500h13v11h-13zM2.500 6.800h13",
  "Agent Manager":
    "M9 8.500a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600zM3.500 15c.4-2.800 2.600-4.200 5.500-4.200s5.100 1.400 5.500 4.200",
  "AI Providers and Model Router":
    "M3 9h3.500M11.500 4.500H15M11.500 13.500H15M6.500 9l5-4.500M6.500 9l5 4.500",
  Usage: "M3.500 14.500v-4M9 14.500v-11M14.500 14.500V8",
  Integrations: "M7 3v3M11 3v3M5 6h8v3a4 4 0 0 1-8 0zM9 13v2.500",
  "Devices and Remote Access":
    "M2.500 3.500h9v7h-9zM5 13.500h4M13 7h2.500v7.500H11V12",
  Settings:
    "M3 5.500h7M13.500 5.500H15M3 12.500h1.500M8 12.500h7M11.800 7.200a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400zM6.200 14.200a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400z",
};

export function Icon({ name }: { name: string }) {
  return (
    <svg className="ic" viewBox="0 0 18 18" aria-hidden="true">
      <path d={paths[name] || paths.Settings} />
    </svg>
  );
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 54 60" aria-hidden="true">
      <path
        d="M27 2 51 16v28L27 58 3 44V16z"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
      <path
        d="M18 19v22M36 19v22M18 30h18"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

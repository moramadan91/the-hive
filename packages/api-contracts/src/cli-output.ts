// Helpers for adapters that read a JSON line per event.
import type { AgentFailure, AgentLine } from "./adapters.ts";

const patterns: [AgentFailure, RegExp][] = [
  [
    "limit_reached",
    /usage limit|usage credits|rate.?limit|\b429\b|quota|limit reached/i,
  ],
  ["overloaded", /overloaded|\b503\b|\b529\b|at capacity/i],
  [
    "signed_out",
    /\b401\b|not logged in|log ?in\b|unauthorized|authentication|token (has )?expired/i,
  ],
  [
    "network",
    /network|connection|ENOTFOUND|ETIMEDOUT|ECONNREFUSED|stream disconnected/i,
  ],
];
/** The kind of failure, from the words a program prints. */
export const failed = (text: string): AgentLine => ({
  type: "failed",
  reason: patterns.find(([, pattern]) => pattern.test(text))?.[0] ?? "other",
  text,
});

export type Fields = Record<string, unknown>;
export const fields = (value: unknown): Fields =>
  value && typeof value === "object" ? (value as Fields) : {};
export const list = (value: unknown): Fields[] =>
  Array.isArray(value) ? value.map(fields) : [];
export const text = (value: unknown) =>
  typeof value === "string" ? value : "";
export const count = (value: unknown) =>
  typeof value === "number" ? value : 0;
export const parse = (line: string): Fields => {
  try {
    return fields(JSON.parse(line));
  } catch {
    return {};
  }
};

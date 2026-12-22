import type { DatabaseSync } from "node:sqlite";
import { transaction } from "@the-hive/database";
export const DEFAULT_SETTINGS = {
  retention_days: 30 as number | null,
  parallel_runs: 2,
  time_limit_min: 60,
  silence_limit_min: 10,
  remote_policy: "read_only" as "read_only" | "standard",
};
export function getSettings(db: DatabaseSync) {
  const result = { ...DEFAULT_SETTINGS };
  for (const { key, value_json } of db
    .prepare("SELECT key,value_json FROM settings")
    .all() as Array<{ key: string; value_json: string }>)
    if (key in result) {
      try {
        const value: unknown = JSON.parse(value_json);
        if (key === "remote_policy") {
          if (value === "read_only" || value === "standard")
            result.remote_policy = value;
          continue;
        }
        const valid =
          key === "retention_days"
            ? value === null || value === 7 || value === 30 || value === 90
            : typeof value === "number" &&
              Number.isInteger(value) &&
              (key === "parallel_runs"
                ? value >= 1 && value <= 8
                : value >= 1 && value <= 1440);
        if (valid) Object.assign(result, { [key]: value });
      } catch {}
    }
  return result;
}
export function setSettings(
  db: DatabaseSync,
  values: Partial<typeof DEFAULT_SETTINGS>,
) {
  const next = { ...getSettings(db), ...values };
  transaction(db, () => {
    for (const [key, value] of Object.entries(values))
      db.prepare(
        "INSERT INTO settings(key,value_json) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')",
      ).run(key, JSON.stringify(value));
  });
  return next;
}

import { existsSync } from "node:fs";
import { userInfo } from "node:os";
import { isAbsolute } from "node:path";
import type { createGit } from "@the-hive/git-workspaces";

export type Git = ReturnType<typeof createGit>;

/** An error whose code and message are shown to the person. */
export function fail(code: string, message: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

/** The person's login shell. The desktop starts the runner without SHELL. */
export function userShell(): string {
  for (const shell of [userInfo().shell, process.env.SHELL])
    if (shell && isAbsolute(shell) && existsSync(shell)) return shell;
  return "/bin/sh";
}

import { createGit } from "@the-hive/git-workspaces";
import type { DatabaseSync } from "node:sqlite";
import { enqueue, transaction } from "@the-hive/database";
import { redact } from "@the-hive/security";
export function gitFor(executable: string, env: Record<string, string>) {
  return createGit({ executable, env });
}
export async function gitView(
  db: DatabaseSync,
  git: ReturnType<typeof gitFor>,
  projectId: string,
  worktreeId: string | null,
  kind: "status" | "diff",
  path?: string,
) {
  const p = db
    .prepare("SELECT root_path FROM projects WHERE id=?")
    .get(projectId) as { root_path: string } | undefined;
  if (!p)
    throw Object.assign(new Error("Project not found"), { code: "NOT_FOUND" });
  let cwd = p.root_path,
    base: string | undefined;
  if (worktreeId) {
    const w = db
      .prepare("SELECT path,base_commit,project_id FROM worktrees WHERE id=?")
      .get(worktreeId) as
      { path: string; base_commit: string; project_id: string } | undefined;
    if (!w || w.project_id !== projectId)
      throw Object.assign(new Error("Worktree not found for project"), {
        code: "NOT_FOUND",
      });
    cwd = w.path;
    base = w.base_commit;
  }
  if (kind === "status")
    return {
      branch: await git.branch(cwd),
      head: await git.head(cwd),
      base: base ?? null,
      ...(await git.status(cwd, base)),
    };
  return git.diff(cwd, path!, base);
}
export async function removeWorktree(
  db: DatabaseSync,
  git: ReturnType<typeof gitFor>,
  id: string,
  discard: boolean,
  active: (id: string) => boolean,
  terminal: (id: string) => boolean,
) {
  const w = db.prepare("SELECT * FROM worktrees WHERE id=?").get(id) as
    | {
        id: string;
        project_id: string;
        run_id: string;
        path: string;
        branch: string;
        base_commit: string;
      }
    | undefined;
  if (!w)
    throw Object.assign(new Error("Worktree not found"), { code: "NOT_FOUND" });
  if (active(id) || terminal(id))
    throw Object.assign(new Error("Worktree is in use"), {
      code: "WORKTREE_IN_USE",
    });
  const p = db
    .prepare("SELECT root_path FROM projects WHERE id=?")
    .get(w.project_id) as { root_path: string };
  await git.removeWorktree(
    p.root_path,
    w.path,
    w.branch,
    w.base_commit,
    discard,
  );
  transaction(db, () => {
    db.prepare("DELETE FROM worktrees WHERE id=?").run(id);
    enqueue(db, "worktree_removed", { worktree_id: id, discard });
  });
  return { removed: true as const };
}
/** What a copy changed, as text for another agent. */
export async function changesText(
  git: ReturnType<typeof gitFor>,
  copy: { path: string; base_commit: string },
  limit: number,
) {
  const { files, truncated: many } = await git.status(
    copy.path,
    copy.base_commit,
  );
  let diff = "";
  let truncated = many;
  for (const file of files) {
    const part = await git.diff(copy.path, file.path, copy.base_commit);
    const safe = redact(part.text);
    truncated ||= part.truncated;
    if (diff.length + safe.length > limit) {
      diff += safe.slice(0, limit - diff.length);
      truncated = true;
      break;
    }
    diff += safe;
  }
  return { files, diff, truncated };
}

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  writeFileSync,
  unlinkSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";

export class RunTokens {
  private readonly runs = new Map<string, string>();
  private readonly dataDir: string;
  constructor(dataDir: string) {
    this.dataDir = dataDir;
  }
  clear() {
    const dir = join(this.dataDir, "mcp");
    try {
      for (const name of readdirSync(dir))
        rmSync(join(dir, name), { recursive: true, force: true });
    } catch {}
    this.runs.clear();
  }
  issue(runId: string) {
    const token = randomBytes(32).toString("hex");
    this.runs.set(runId, token);
    return token;
  }
  verify(token: string) {
    const digest = createHash("sha256").update(token).digest();
    for (const [id, saved] of this.runs) {
      if (timingSafeEqual(digest, createHash("sha256").update(saved).digest()))
        return id;
    }
    return null;
  }
  revoke(runId: string) {
    this.runs.delete(runId);
    try {
      unlinkSync(join(this.dataDir, "mcp", `${runId}.json`));
    } catch {}
  }
  config(runId: string, socket: string, serverFile: string) {
    const dir = join(this.dataDir, "mcp");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") chmodSync(dir, 0o700);
    const file = join(dir, `${runId}.json`);
    writeFileSync(
      file,
      JSON.stringify({
        mcpServers: {
          hive: {
            command: process.execPath,
            args: [serverFile],
            env: { HIVE_SOCKET: socket, HIVE_RUN_TOKEN: this.issue(runId) },
          },
        },
      }),
      { mode: 0o600 },
    );
    if (process.platform !== "win32") chmodSync(file, 0o600);
    return file;
  }
}

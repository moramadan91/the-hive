import { execFile } from "node:child_process";
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { executableInvocation, startProcess } from "@the-hive/terminal";
import { redact } from "@the-hive/security";
import { failed, type AgentFailure } from "@the-hive/api-contracts";
import { antigravity } from "@the-hive/antigravity";
import { findExecutable } from "./agents.ts";
import { fail } from "./common.ts";
import { createLineReader, type Connections } from "./connections.ts";
import {
  imagePrompt,
  newestPicture,
  pictureInfo,
  smallModel,
} from "./images.ts";
import { MAX_PICTURES, MEDIA, RenderJob } from "./protocol.ts";
import { shellStep, type RunRow, type Runs, type Step } from "./runs.ts";

const windows = process.platform === "win32";
type Problem =
  "missing_program" | "no_output" | "bad_output" | "signed_out" | "limit";
type DbRender = {
  run_id: string;
  kind: RenderJob["kind"];
  options_json: string;
  progress: number;
  problem: Problem | null;
  output_path: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  checked: number;
  saved_path: string | null;
};
export type Render = Pick<
  RunRow,
  | "id"
  | "project_id"
  | "status"
  | "reason"
  | "exit_code"
  | "created_at"
  | "started_at"
  | "ended_at"
> & {
  title: string;
  job: RenderJob;
  progress: number;
  problem: Problem | null;
  /** What an agent said, when it made no picture. */
  summary: string | null;
  /** The name alone. The page never needs the whole path. */
  file: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  checked: boolean;
  /** Pictures only: a copy is in the person's own folder. */
  saved: boolean;
  /** Pictures only: when it goes away, unless it is downloaded. */
  expires_at: string | null;
};
export type Composition = {
  id: string;
  width: number;
  height: number;
  fps: number | null;
  frames: number | null;
  still: boolean;
};
type Compositions = {
  state: "loading" | "ready" | "failed";
  list: Composition[];
  error: string | null;
};
type Media = {
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  video: boolean;
  sound: boolean;
};

/** Reads the table that `remotion compositions` prints. */
export function parseCompositions(text: string): Composition[] {
  const found: Composition[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m =
      /^([A-Za-z0-9][\w-]*)\s+(?:([\d.]+)\s+)?(\d+)x(\d+)\s+(?:(Still)|(\d+) \([\d.]+ sec\))\s*$/.exec(
        line,
      );
    if (m)
      found.push({
        id: m[1]!,
        fps: m[2] ? Number(m[2]) : null,
        width: Number(m[3]),
        height: Number(m[4]),
        still: !!m[5],
        frames: m[6] ? Number(m[6]) : null,
      });
  }
  return found;
}
/** The last "12/60" or "40%" in a program's words, from 0 to 1. */
export function lastProgress(text: string): number | null {
  let last: number | null = null;
  for (const m of text.matchAll(
    /(?<![\d./])(\d+)\s*\/\s*(\d+)(?![\d/])|(\d+(?:\.\d+)?)\s*%/g,
  )) {
    const part = m[3] ? Number(m[3]) / 100 : Number(m[1]) / Number(m[2]);
    if (part >= 0 && part <= 1) last = part;
  }
  return last;
}
const safeName = (text: string) =>
  text
    .replace(/[\\/:*?"<>|#%\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. -]+|[. ]+$/g, "")
    .slice(0, 80) || "Render";
function freeName(folder: string, name: string, extension: string) {
  for (let n = 1; ; n++) {
    const path = join(folder, `${name}${n > 1 ? ` ${n}` : ""}.${extension}`);
    if (!existsSync(path)) return path;
  }
}
const title = (job: RenderJob) =>
  job.kind === "remotion"
    ? `Render ${job.composition}`
    : job.kind === "blender"
      ? `Render ${basename(job.file)}${job.frame === null ? "" : `, frame ${job.frame}`}`
      : job.kind === "convert"
        ? `Convert ${basename(job.file)}`
        : job.kind === "image"
          ? `Picture: ${safeName(job.prompt)}`
          : `Render ${basename(job.output)}`;
/** Stands for the picture library where a run needs a project. Never listed. */
export const LIBRARY = "00000000-0000-4000-8000-000000000001";
const KEPT_MS = 7 * 86_400_000;
const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

const FFMPEG = ["-hide_banner", "-nostdin", "-n", "-loglevel", "error"];
const PROGRESS = ["-progress", "pipe:1", "-nostats"];
const MP4 = ["-c:v", "libx264", "-preset", "medium", "-pix_fmt", "yuv420p"];
const FAST = ["-movflags", "+faststart"];
const SOUND = ["-c:a", "aac", "-b:a", "192k"];
const PICTURE_AND_SOUND = ["-map", "0:v:0", "-map", "0:a?"];
const conversions = {
  share: {
    extension: "mp4",
    args: [
      ...PICTURE_AND_SOUND,
      ...["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"],
      ...[...MP4, "-crf", "18", ...SOUND, ...FAST],
    ],
  },
  small: {
    extension: "mp4",
    args: [
      ...PICTURE_AND_SOUND,
      "-vf",
      "scale='if(gt(iw,ih),trunc(min(1280,iw)/2)*2,-2)':'if(gt(iw,ih),-2,trunc(min(1280,ih)/2)*2)'",
      ...[...MP4, "-crf", "26", ...SOUND, ...FAST],
    ],
  },
  gif: {
    extension: "gif",
    args: [
      "-filter_complex",
      "[0:v:0]fps=15,scale='min(640,iw)':-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse",
    ],
  },
  sound: { extension: "m4a", args: ["-map", "0:a:0", "-vn", ...SOUND] },
};
// Pictures, then FFmpeg: a stopped or broken render never leaves half a film.
const BLENDER = `import bpy
s = bpy.context.scene
i = s.render.image_settings
if hasattr(i, "media_type"): i.media_type = "IMAGE"
i.file_format = "PNG"
s.frame_step = 1
print("HIVE_SCENE", s.frame_start, s.frame_end, s.render.fps / s.render.fps_base, flush=True)`;

export class Renders {
  private readonly db: DatabaseSync;
  private readonly dataDir: string;
  private readonly outputRoot: string;
  private readonly runs: Runs;
  private readonly connections: Pick<Connections, "isConnected">;
  private readonly pictures: string;
  private readonly library: string;
  private readonly path: () => Promise<string>;
  private readonly env: () => Promise<Record<string, string>>;
  private readonly found = new Map<string, Compositions>();
  private readonly listing = new Set<{ cancel(): void }>();
  constructor(options: {
    db: DatabaseSync;
    dataDir: string;
    outputRoot: string;
    runs: Runs;
    connections: Pick<Connections, "isConnected">;
    /** Where Antigravity leaves its pictures. */
    pictures: string;
    path(): Promise<string>;
    env(): Promise<Record<string, string>>;
  }) {
    this.db = options.db;
    this.dataDir = options.dataDir;
    this.outputRoot = options.outputRoot;
    this.runs = options.runs;
    this.connections = options.connections;
    this.pictures = options.pictures;
    this.path = options.path;
    this.env = options.env;
    this.library = join(options.dataDir, "pictures");
    mkdirSync(this.library, { recursive: true });
    this.db
      .prepare(
        "INSERT INTO projects(id,name,root_path) VALUES(?,'Pictures',?) ON CONFLICT(id) DO UPDATE SET root_path=excluded.root_path",
      )
      .run(LIBRARY, this.library);
  }
  /** Earlier versions put pictures in the project. Those files are not ours to delete. */
  private inLibrary(row: DbRender) {
    return !!row.output_path && dirname(row.output_path) === this.library;
  }
  private row(id: string) {
    const row = this.db
      .prepare("SELECT * FROM renders WHERE run_id=?")
      .get(id) as DbRender | undefined;
    if (!row) throw fail("NOT_FOUND", "Render not found");
    return row;
  }
  private project(id: string) {
    const row = this.db
      .prepare("SELECT name,root_path FROM projects WHERE id=?")
      .get(id) as { name: string; root_path: string } | undefined;
    if (!row) throw fail("NOT_FOUND", "Project not found");
    return row;
  }
  private view(run: RunRow, row: DbRender): Render {
    return {
      id: run.id,
      project_id: run.project_id,
      status: run.status,
      reason: run.reason,
      exit_code: run.exit_code,
      created_at: run.created_at,
      started_at: run.started_at,
      ended_at: run.ended_at,
      title: run.command,
      job: JSON.parse(row.options_json) as RenderJob,
      progress: row.progress,
      problem: row.problem,
      summary: run.summary,
      file: row.output_path && basename(row.output_path),
      bytes: row.bytes,
      width: row.width,
      height: row.height,
      duration_ms: row.duration_ms,
      checked: !!row.checked,
      saved: !!row.saved_path,
      expires_at:
        run.ended_at && !row.saved_path && this.inLibrary(row)
          ? new Date(Date.parse(run.ended_at) + KEPT_MS).toISOString()
          : null,
    };
  }
  private get(id: string) {
    return this.view(this.runs.get(id)!, this.row(id));
  }
  has(id: string) {
    return !!this.db.prepare("SELECT 1 FROM renders WHERE run_id=?").get(id);
  }
  /** Pictures have a page of their own. */
  list(images = false): Render[] {
    // An own command can be long, so the reply has a size limit too.
    let size = 0;
    return (
      this.db
        .prepare(
          "SELECT renders.* FROM renders JOIN runs ON runs.id=run_id WHERE (kind='image')=? ORDER BY created_at DESC,run_id DESC LIMIT ?",
        )
        .all(images ? 1 : 0, images ? 500 : 100) as DbRender[]
    )
      .map((row) => this.view(this.runs.get(row.run_id)!, row))
      .filter((x) => (size += JSON.stringify(x).length) < 800_000);
  }

  private async program(name: "ffmpeg" | "ffprobe" | "blender" | "agy") {
    const projects = (
      this.db.prepare("SELECT root_path FROM projects").all() as {
        root_path: string;
      }[]
    ).map((x) => x.root_path);
    const copies = (
      this.db.prepare("SELECT path FROM worktrees").all() as { path: string }[]
    ).map((x) => x.path);
    const onPath = findExecutable(name, await this.path(), projects, copies);
    if (onPath || name !== "blender") return onPath;
    if (!windows) {
      const app = "/Applications/Blender.app/Contents/MacOS/Blender";
      return existsSync(app) ? app : null;
    }
    const folder = join(
      process.env.ProgramFiles ?? "C:\\Program Files",
      "Blender Foundation",
    );
    if (!existsSync(folder)) return null;
    return (
      readdirSync(folder)
        .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
        .map((x) => join(folder, x, "blender.exe"))
        .find((x) => existsSync(x)) ?? null
    );
  }
  private remotion(root: string) {
    const file = join(
      root,
      "node_modules",
      ".bin",
      windows ? "remotion.cmd" : "remotion",
    );
    return existsSync(file) ? file : null;
  }
  async tools(projectId: string) {
    const { root_path } = this.project(projectId);
    const [ffmpeg, ffprobe, blender] = await Promise.all([
      this.program("ffmpeg"),
      this.program("ffprobe"),
      this.program("blender"),
    ]);
    return {
      ffmpeg: !!ffmpeg && !!ffprobe,
      blender: !!blender,
      remotion: !!this.remotion(root_path),
    };
  }
  /** Starts to look, or tells how far it is. The page asks again. */
  compositions(projectId: string, refresh: boolean): Compositions {
    const known = this.found.get(projectId);
    if (known && (!refresh || known.state === "loading")) return known;
    const { root_path } = this.project(projectId);
    const remotion = this.remotion(root_path);
    if (!remotion)
      throw fail("NOT_FOUND", "Remotion is not installed in this project");
    const state: Compositions = { state: "loading", list: [], error: null };
    this.found.set(projectId, state);
    void (async () => {
      let out = "";
      const proc = startProcess({
        executable: remotion,
        args: ["compositions"],
        cwd: root_path,
        env: await this.env(),
        // The first time, Remotion also downloads its browser.
        timeLimitMs: 10 * 60_000,
        silenceLimitMs: 5 * 60_000,
        onOutput: (text) => {
          out = (out + text).slice(-500_000);
        },
      });
      this.listing.add(proc);
      const outcome = await proc.done;
      this.listing.delete(proc);
      state.list = parseCompositions(out);
      state.state =
        outcome.exit_code === 0 && state.list.length ? "ready" : "failed";
      if (state.state === "failed")
        state.error =
          redact(out).trim().slice(-2000) || "Remotion found no compositions.";
    })().catch(() => {
      state.state = "failed";
      state.error = "Remotion could not start.";
    });
    return state;
  }

  async start(
    projectId: string | null,
    job: RenderJob,
    remote: { id?: string; remoteDevice?: string } = {},
  ): Promise<Render> {
    if (job.kind === "image") projectId = LIBRARY;
    if (!projectId) throw fail("NOT_FOUND", "Project not found");
    const { root_path } = this.project(projectId);
    if (job.kind === "blender" || job.kind === "convert") {
      if (!isAbsolute(job.file) || !statSafe(job.file)?.isFile())
        throw fail("INVALID_PATH", "This file does not exist");
    }
    if (job.kind === "image") {
      if (!this.connections.isConnected("agy"))
        throw fail("NOT_CONNECTED", "Antigravity is not connected");
      if (job.of)
        job = {
          ...job,
          pictures: [this.file(job.of).path, ...job.pictures],
          of: null,
        };
      if (job.pictures.length > MAX_PICTURES)
        throw fail(
          "INVALID_REQUEST",
          `Antigravity takes ${MAX_PICTURES} pictures at most`,
        );
      for (const x of job.pictures)
        if (!isAbsolute(x) || !statSafe(x)?.isFile())
          throw fail("INVALID_PATH", `This picture is gone: ${basename(x)}`);
    }
    if (job.kind === "command") inside(root_path, job.output);
    if (job.kind === "remotion" && !this.remotion(root_path))
      throw fail("NOT_FOUND", "Remotion is not installed in this project");
    const run = await this.runs.startTool({
      projectId,
      title: title(job),
      ...remote,
      tool: {
        created: (id) =>
          void this.db
            .prepare(
              "INSERT INTO renders(run_id,kind,options_json) VALUES(?,?,?)",
            )
            .run(id, job.kind, JSON.stringify(job)),
        run: async (id, step, goOn) => {
          const frames = join(this.dataDir, "frames", id);
          const made: string[] = [];
          let ok = false;
          try {
            const result = await this.work(
              { id, projectId, job, frames, made },
              step,
              goOn,
            );
            ok = result.ok;
            return result;
          } finally {
            rmSync(frames, { recursive: true, force: true });
            // Half a film helps nobody. These are files The Hive named itself.
            if (!ok) for (const file of made) rmSync(file, { force: true });
          }
        },
      },
    });
    return this.get(run.id);
  }
  async again(id: string, remote: { id?: string; remoteDevice?: string } = {}) {
    const run = this.runs.get(id);
    const job = RenderJob.parse(JSON.parse(this.row(id).options_json));
    if (!run?.ended_at) throw fail("RUN_ACTIVE", "This render is not over");
    return this.start(run.project_id, job, remote);
  }
  async cancel(id: string) {
    this.row(id);
    await this.runs.cancel(id);
    return this.get(id);
  }
  /** Forgets the render. A finished file stays, except a picture of the library. */
  remove(id: string) {
    const row = this.row(id);
    const result = this.runs.remove(id);
    if (this.inLibrary(row)) rmSync(row.output_path!, { force: true });
    rmSync(this.pictureFile(id), { force: true });
    return result;
  }
  private pictureFile(id: string) {
    return join(this.dataDir, "renders", `${id}.jpg`);
  }
  picture(id: string) {
    this.row(id);
    const file = this.pictureFile(id);
    return {
      jpeg: existsSync(file) ? readFileSync(file).toString("base64") : null,
    };
  }
  file(id: string) {
    const path = this.row(id).output_path;
    if (!path || !MEDIA.test(path) || !statSafe(path)?.isFile())
      throw fail("NOT_FOUND", "The file was moved or deleted");
    const saved = this.row(id).saved_path;
    return { path, saved: saved && existsSync(saved) ? saved : null };
  }
  /** Copies the picture as it is to a folder of the person, and keeps it. */
  download(id: string, folder: string) {
    const { path } = this.file(id);
    if (!isAbsolute(folder) || !statSafe(folder)?.isDirectory())
      throw fail("INVALID_PATH", "This folder does not exist");
    const extension = extname(path);
    const copy = freeName(
      folder,
      basename(path, extension),
      extension.slice(1),
    );
    copyFileSync(path, copy, constants.COPYFILE_EXCL);
    this.db
      .prepare("UPDATE renders SET saved_path=? WHERE run_id=?")
      .run(copy, id);
    return this.get(id);
  }
  /** Deletes the pictures nobody downloaded in time, and files without an entry. */
  sweep() {
    const old = this.db
      .prepare(
        "SELECT renders.* FROM renders JOIN runs ON runs.id=run_id WHERE kind='image' AND saved_path IS NULL AND ended_at<=?",
      )
      .all(new Date(Date.now() - KEPT_MS).toISOString()) as DbRender[];
    for (const row of old) if (this.inLibrary(row)) this.remove(row.run_id);
    const known = new Set(
      (
        this.db
          .prepare("SELECT output_path FROM renders WHERE kind='image'")
          .all() as { output_path: string | null }[]
      ).map((x) => x.output_path),
    );
    for (const x of readdirSync(this.library, { withFileTypes: true })) {
      const path = join(this.library, x.name);
      if (x.isFile() && !known.has(path)) rmSync(path, { force: true });
    }
  }
  recover() {
    this.sweep();
    rmSync(join(this.dataDir, "frames"), { recursive: true, force: true });
    const folder = join(this.dataDir, "renders");
    if (!existsSync(folder)) return;
    for (const name of readdirSync(folder))
      if (/^[0-9a-f-]{36}\.jpg$/.test(name) && !this.has(name.slice(0, -4)))
        rmSync(join(folder, name), { force: true });
  }
  async shutdown() {
    for (const proc of this.listing) proc.cancel();
  }

  private progress(id: string, part: number) {
    const now = Math.min(99, Math.floor(part * 100));
    const { progress } = this.row(id);
    if (!(now > progress)) return;
    this.db
      .prepare("UPDATE renders SET progress=? WHERE run_id=?")
      .run(now, id);
    // Every quarter goes to the paired phones of a project that has them on.
    if (Math.floor(now / 25) > Math.floor(progress / 25))
      this.db
        .prepare(
          "UPDATE runs SET summary=?,cloud_status=CASE cloud_status WHEN 'skip' THEN 'skip' END WHERE id=?",
        )
        .run(`${Math.floor(now / 25) * 25}% done`, id);
  }
  /** Asks a short program for its words. Null: it failed. */
  private async ask(executable: string, args: string[]) {
    const call = executableInvocation(executable, args);
    const env = await this.env();
    return new Promise<string | null>((done) =>
      execFile(
        call.executable,
        call.args,
        {
          env,
          timeout: 60_000,
          windowsHide: true,
          windowsVerbatimArguments: call.windowsVerbatimArguments,
          maxBuffer: 1024 * 1024,
        },
        (error, stdout) => done(error ? null : stdout),
      ),
    );
  }
  private async media(ffprobe: string, file: string): Promise<Media | null> {
    const text = await this.ask(ffprobe, [
      ...["-v", "error", "-of", "json", "-show_entries"],
      "format=duration:stream=codec_type,width,height",
      file,
    ]);
    try {
      const { streams = [], format } = JSON.parse(text!) as {
        streams?: { codec_type?: string; width?: number; height?: number }[];
        format?: { duration?: string };
      };
      const video = streams.find((x) => x.codec_type === "video");
      const seconds = Number(format?.duration);
      return {
        video: !!video,
        sound: streams.some((x) => x.codec_type === "audio"),
        width: video?.width || null,
        height: video?.height || null,
        duration_ms:
          seconds > 0 && !/\.(png|jpe?g|webp)$/i.test(file)
            ? Math.round(seconds * 1000)
            : null,
      };
    } catch {
      return null;
    }
  }

  private async work(
    {
      id,
      projectId,
      job,
      frames,
      made,
    }: {
      id: string;
      projectId: string;
      job: RenderJob;
      frames: string;
      made: string[];
    },
    step: (step: Step) => Promise<number | null>,
    goOn: () => void,
  ) {
    const project = this.project(projectId);
    const [ffmpeg, ffprobe] = await Promise.all([
      this.program("ffmpeg"),
      this.program("ffprobe"),
    ]);
    const lost = (problem: Problem | null, summary: string, code = 0) => {
      this.db
        .prepare("UPDATE renders SET problem=? WHERE run_id=?")
        .run(problem, id);
      return { ok: false, exit_code: code, summary };
    };
    const missing = (name: string) =>
      lost("missing_program", `${name} is not installed on the computer.`);
    const stopped = (code: number | null) =>
      lost(null, "The render failed. See its log on the computer.", code ?? -1);
    const target = (name: string, extension: string) => {
      const folder = join(this.outputRoot, safeName(project.name));
      mkdirSync(folder, { recursive: true });
      const file = freeName(folder, safeName(name), extension);
      made.push(file);
      return file;
    };
    const convert = (seconds: number | null, args: string[], from = 0) =>
      step({
        executable: ffmpeg!,
        args: [...FFMPEG, ...PROGRESS, ...args],
        quietStdout: true,
        onOutput: (text) => {
          const time = [...text.matchAll(/out_time_us=(\d+)/g)].at(-1);
          if (time && seconds)
            this.progress(
              id,
              from + (1 - from) * Math.min(1, Number(time[1]) / 1e6 / seconds),
            );
        },
      });

    const began = Date.now();
    let output: string;
    if (job.kind === "image") {
      const agent = await this.program("agy");
      if (!agent) return missing("Antigravity");
      // An empty folder: the agent sees nothing of the project.
      mkdirSync(frames, { recursive: true });
      const given = job.pictures.map((from, n) => {
        const name = `picture${n + 1}${extname(from)}`;
        copyFileSync(from, join(frames, name));
        return name;
      });
      const call = antigravity.buildInvocation({
        prompt: imagePrompt(job.prompt, given, job.change),
        access: "read",
        cwd: frames,
        mcp_config: null,
        model: job.model ?? smallModel(await this.ask(agent, ["models"])),
      });
      let conversation = "";
      let said = "";
      let reason: AgentFailure | null = null;
      const code = await step({
        executable: agent,
        args: call.args,
        cwd: frames,
        stdin: call.stdin,
        timeLimitMs: 10 * 60_000,
        quietStdout: true,
        onOutput: createLineReader((line) => {
          conversation ||= /^\{"event":"init"/.test(line)
            ? (/"conversation_id":"([0-9a-f-]{36})"/.exec(line)?.[1] ?? "")
            : "";
          for (const x of antigravity.parseLine(line))
            if (x.type === "result" || x.type === "failed") {
              said = x.text;
              // A tool's error arrives as a plain answer.
              const kind = x.type === "failed" ? x : failed(x.text);
              reason = kind.type === "failed" ? kind.reason : null;
            }
        }),
      });
      const picture = newestPicture(this.pictures, conversation);
      if (!picture)
        return lost(
          reason === "limit_reached"
            ? "limit"
            : reason === "signed_out"
              ? "signed_out"
              : "no_output",
          said.slice(0, 600) || "Antigravity made no picture.",
          code ?? -1,
        );
      const info = pictureInfo(readFileSync(picture));
      if (!info) return lost("bad_output", "The picture is broken.");
      goOn();
      mkdirSync(this.library, { recursive: true });
      output = freeName(
        this.library,
        safeName(
          job.prompt.length > 50
            ? job.prompt.slice(0, 50).replace(/[\s\p{P}]+\S*$/u, "")
            : job.prompt,
        ),
        info.extension,
      );
      copyFileSync(picture, output, constants.COPYFILE_EXCL);
      made.push(output);
      this.db
        .prepare(
          "UPDATE renders SET progress=100,output_path=?,bytes=?,width=?,height=?,checked=1 WHERE run_id=?",
        )
        .run(output, statSync(output).size, info.width, info.height, id);
      return {
        ok: true,
        exit_code: 0,
        summary: `${basename(output)}, ${info.width} x ${info.height}`,
      };
    } else if (job.kind === "remotion") {
      const remotion = this.remotion(project.root_path);
      if (!remotion) return missing("Remotion");
      output = target(job.composition, job.format);
      const codec = { mp4: "h264", mov: "prores", gif: "gif", png: "" };
      const code = await step({
        executable: remotion,
        args: [
          job.format === "png" ? "still" : "render",
          job.composition,
          output,
          "--overwrite=false",
          ...(job.format === "png" ? [] : [`--codec=${codec[job.format]}`]),
        ],
        onOutput: (text) => {
          // It also counts its preparation, in percent. That is not a frame yet.
          const at = [
            ...text.matchAll(/(Rendered|Encoded) (\d+)\/([1-9]\d*)/g),
          ].at(-1);
          if (!at) return;
          const part = Number(at[2]) / Number(at[3]);
          this.progress(
            id,
            at[1] === "Encoded" ? 0.9 + part * 0.1 : part * 0.9,
          );
        },
      });
      if (code !== 0) return stopped(code);
    } else if (job.kind === "blender") {
      const blender = await this.program("blender");
      if (!blender) return missing("Blender");
      if (job.frame === null && !ffmpeg) return missing("FFmpeg");
      mkdirSync(frames, { recursive: true });
      let words = "";
      let saved = 0;
      let scene: { start: number; end: number; fps: number } | null = null;
      const code = await step({
        executable: blender,
        args: [
          ...["--background", "--disable-autoexec", job.file],
          ...["--python-exit-code", "1", "--python-expr", BLENDER],
          ...["--render-output", join(frames, "frame_#######")],
          ...["--use-extension", "1"],
          ...(job.frame === null
            ? ["--render-anim"]
            : ["--render-frame", String(job.frame)]),
        ],
        onOutput: (text) => {
          const lines = (words + text).split("\n");
          words = lines.pop()!.slice(-2000);
          for (const line of lines) {
            const m = /^HIVE_SCENE (-?\d+) (-?\d+) ([\d.]+)/.exec(line);
            if (m)
              scene = { start: +m[1]!, end: +m[2]!, fps: Number(m[3]) || 24 };
            // Blender 5 puts a time and "render |" in front.
            if (/(^|\| )Saved: '/.test(line)) saved++;
          }
          if (scene && job.frame === null)
            this.progress(
              id,
              (0.9 * saved) / Math.max(1, scene.end - scene.start + 1),
            );
        },
      });
      if (code !== 0) return stopped(code);
      const pictures = readdirSync(frames).filter((x) => x.endsWith(".png"));
      const range = scene as { start: number; end: number; fps: number } | null;
      const wanted =
        job.frame !== null ? 1 : range ? range.end - range.start + 1 : NaN;
      if (pictures.length !== wanted)
        return lost("no_output", "Blender did not make every picture.");
      const name = basename(job.file).replace(/\.blend$/i, "");
      if (job.frame !== null) {
        output = target(`${name} frame ${job.frame}`, "png");
        copyFileSync(
          join(frames, pictures[0]!),
          output,
          constants.COPYFILE_EXCL,
        );
      } else {
        output = target(name, "mp4");
        const joined = await convert(
          pictures.length / range!.fps,
          [
            ...["-framerate", String(range!.fps)],
            ...["-start_number", String(range!.start)],
            ...["-i", join(frames, "frame_%07d.png")],
            ...conversions.share.args,
            output,
          ],
          0.9,
        );
        if (joined !== 0) return stopped(joined);
      }
    } else if (job.kind === "convert") {
      if (!ffmpeg || !ffprobe) return missing("FFmpeg");
      const source = await this.media(ffprobe, job.file);
      if (!source || !(job.to === "sound" ? source.sound : source.video))
        return lost(
          "no_output",
          job.to === "sound"
            ? "The file has no sound."
            : "The file has no video that FFmpeg can read.",
        );
      const { extension, args } = conversions[job.to];
      const name = basename(job.file).replace(/\.[^.]+$/, "");
      output = target(name, extension);
      const code = await convert(
        source.duration_ms && source.duration_ms / 1000,
        ["-i", job.file, ...args, output],
      );
      if (code !== 0) return stopped(code);
    } else {
      output = inside(project.root_path, job.output);
      const code = await step({
        ...shellStep(job.command),
        onOutput: (text) => this.progress(id, lastProgress(text) ?? 0),
      });
      if (code !== 0) return stopped(code);
      const written = statSafe(output);
      // Two seconds, since some disks keep no smaller times.
      if (written && written.mtimeMs < began - 2000)
        return lost("no_output", "The command did not write a new file.");
    }

    const saved = statSafe(output);
    if (!saved?.isFile() || !saved.size)
      return lost("no_output", "The program ended, but there is no file.");
    if (job.kind === "command") {
      // A link must not lead out of the project.
      const real = relative(
        realpathSync.native(project.root_path),
        realpathSync.native(output),
      );
      if (real.startsWith("..") || isAbsolute(real))
        return lost("no_output", "The file is outside the project.");
    }
    let info: Media | null = null;
    if (ffmpeg && ffprobe) {
      info = await this.media(ffprobe, output);
      const readable =
        info && (info.video ? await this.takePicture(id, output, info) : true);
      if (!info || !readable || !(info.video || info.sound))
        return lost("bad_output", "The program ended, but its file is broken.");
    }
    goOn();
    this.db
      .prepare(
        "UPDATE renders SET progress=100,output_path=?,bytes=?,width=?,height=?,duration_ms=?,checked=? WHERE run_id=?",
      )
      .run(
        output,
        saved.size,
        info?.width ?? null,
        info?.height ?? null,
        info?.duration_ms ?? null,
        info ? 1 : 0,
        id,
      );
    return {
      ok: true,
      exit_code: 0,
      summary: [
        `Saved on the computer as ${basename(output)}`,
        info?.width && `${info.width} x ${info.height}`,
        info?.duration_ms && clock(info.duration_ms),
      ]
        .filter(Boolean)
        .join(", "),
    };
  }
  /** Decodes one frame from the middle, so a broken film does not pass. */
  private async takePicture(id: string, file: string, info: Media) {
    const ffmpeg = await this.program("ffmpeg");
    const picture = this.pictureFile(id);
    mkdirSync(join(this.dataDir, "renders"), { recursive: true, mode: 0o700 });
    const part = `${picture}.part.jpg`;
    const middle = (info.duration_ms ?? 0) / 2000;
    await this.ask(ffmpeg!, [
      ...["-hide_banner", "-nostdin", "-y", "-loglevel", "error"],
      ...(middle > 0.1 ? ["-ss", String(middle)] : []),
      ...["-i", file, "-frames:v", "1"],
      ...[
        "-vf",
        "scale='min(960,iw)':'min(960,ih)':force_original_aspect_ratio=decrease",
      ],
      ...["-q:v", "4", part],
    ]);
    if (!statSafe(part)?.size) return false;
    renameSync(part, picture);
    return true;
  }
}
function statSafe(path: string) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}
/** The whole path of a file inside the project. */
function inside(root: string, file: string) {
  const path = resolve(root, file);
  if (isAbsolute(file) || !path.startsWith(resolve(root) + sep))
    throw fail("INVALID_PATH", "The file must be inside the project");
  return path;
}

import { Words } from "./Words";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  call,
  errorMessage,
  type Compositions,
  type Render,
  type RenderJob,
  type RenderTools,
} from "./api";
import { Stage } from "./Stage";
import type { Project } from "./types";

type Kind = RenderJob["kind"];
const kinds: [Kind, string][] = [
  ["remotion", "Remotion"],
  ["blender", "Blender"],
  ["convert", "Convert a file"],
  ["command", "Own command"],
];
const conversions = {
  share: "MP4 for sharing",
  small: "Smaller MP4, up to 1280 px",
  gif: "GIF, up to 640 px",
  sound: "Only the sound, M4A",
};
const formats = {
  mp4: "MP4",
  mov: "MOV, ProRes",
  gif: "GIF",
  png: "PNG, one picture",
};
export const over = (r: Render) => !!r.ended_at;
export function renderStatus(r: Render) {
  if (r.status === "QUEUED") return "Waiting";
  if (r.status === "COMPLETED")
    return r.checked ? "Done" : "Saved, not checked";
  if (r.status === "CANCELLED") return "Stopped";
  if (r.status === "BLOCKED") return "The Hive was closed";
  if (r.status === "FAILED") return "Failed";
  return `${r.progress}%`;
}
/** What went wrong, and what to do. */
function trouble(r: Render) {
  if (r.status === "BLOCKED")
    return "The Hive was closed during this render. Render it again.";
  if (r.status !== "FAILED") return "";
  if (r.problem === "missing_program")
    return "A program that this render needs is not installed.";
  if (r.problem === "no_output")
    return r.job.kind === "convert"
      ? "The file has no picture or sound to use for this."
      : "The program ended, but it did not make the file.";
  if (r.problem === "bad_output")
    return "The program ended, but its file is broken and cannot be played.";
  if (r.reason === "silence_limit")
    return "The program said nothing for an hour, so it was stopped.";
  if (r.reason === "time_limit")
    return "The render took more than a day, so it was stopped.";
  if (r.reason === "spawn_failed") return "The program could not start.";
  return `The program stopped with exit code ${r.exit_code}. Its log says why.`;
}
const dot = (r: Render) =>
  !over(r)
    ? r.status === "QUEUED"
      ? ""
      : "busy"
    : r.status === "COMPLETED"
      ? "good"
      : r.status === "FAILED"
        ? "bad"
        : "";
const time = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};
export const size = (bytes: number) =>
  bytes < 1e6
    ? `${Math.max(1, Math.round(bytes / 1e3))} KB`
    : bytes < 1e9
      ? `${(bytes / 1e6).toFixed(1)} MB`
      : `${(bytes / 1e9).toFixed(2)} GB`;
export const took = (r: Render, now: number) =>
  r.started_at
    ? time(
        Math.max(
          0,
          (r.ended_at ? Date.parse(r.ended_at) : now) -
            Date.parse(r.started_at),
        ),
      )
    : "";
const nameOf = (path: string) => path.split(/[\\/]/).at(-1);
const clean = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");

export function Renders({
  projects,
  navigate,
}: {
  projects: Project[];
  navigate: (area: string) => void;
}) {
  const [renders, setRenders] = useState<Render[] | null>(null),
    [selected, setSelected] = useState(""),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    let on = true;
    let timer = 0;
    const poll = async () => {
      try {
        const list = await call<Render[]>("renders.list");
        if (!on) return;
        setRenders(list);
        setError("");
      } catch (e) {
        if (on) setError(errorMessage(e));
      }
      setNow(Date.now());
      if (on) timer = window.setTimeout(poll, 1000);
    };
    void poll();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, []);
  if (!renders && !error) return <div className="area-page wide" />;
  const render = renders?.find((r) => r.id === selected) ?? renders?.[0];
  const add = (made: Render) => {
    setRenders((old) => [made, ...(old ?? [])]);
    setSelected(made.id);
  };
  return (
    <div className="area-page wide">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <NewRender projects={projects} navigate={navigate} onMade={add} />
      {!render ? (
        <Stage scene="Renders">
          <h2>No renders yet</h2>
          <p>
            Renders wait here in one queue. A video counts as done only after
            its file was opened and checked.
          </p>
        </Stage>
      ) : (
        <div className="split">
          <div className="rows pane" aria-label="Renders">
            {renders!.map((r) => (
              <button
                key={r.id}
                aria-pressed={r.id === render.id}
                onClick={() => setSelected(r.id)}
              >
                <i className={`dot ${dot(r)}`} />
                <b dir="auto">{r.file ?? r.title}</b>
                <time>{took(r, now)}</time>
                <span>{renderStatus(r)}</span>
                <span>{projects.find((p) => p.id === r.project_id)?.name}</span>
              </button>
            ))}
          </div>
          <Detail
            key={render.id}
            render={render}
            onAgain={add}
            onRemoved={() =>
              setRenders(
                (old) => old?.filter((r) => r.id !== render.id) ?? null,
              )
            }
          />
        </div>
      )}
    </div>
  );
}

function NewRender({
  projects,
  navigate,
  onMade,
}: {
  projects: Project[];
  navigate: (area: string) => void;
  onMade: (render: Render) => void;
}) {
  const [kind, setKind] = useState<Kind>("remotion"),
    [chosen, setChosen] = useState(""),
    [tools, setTools] = useState<RenderTools | null>(null),
    [found, setFound] = useState<Compositions | null>(null),
    [composition, setComposition] = useState(""),
    [format, setFormat] = useState<keyof typeof formats>("mp4"),
    [blend, setBlend] = useState(""),
    [whole, setWhole] = useState(true),
    [frame, setFrame] = useState("1"),
    [source, setSource] = useState(""),
    [to, setTo] = useState<keyof typeof conversions>("share"),
    [command, setCommand] = useState(""),
    [output, setOutput] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const project = projects.find((p) => p.id === chosen) ?? projects[0];
  const looking = useRef("");
  useEffect(() => {
    setTools(null);
    setFound(null);
    looking.current = "";
    if (!project) return;
    let on = true;
    const look = () =>
      void call<RenderTools>("renders.tools", { projectId: project.id })
        .then((x) => on && setTools(x))
        .catch((e) => on && setError(errorMessage(e)));
    look();
    // Someone can install a program and come back.
    window.addEventListener("focus", look);
    return () => {
      on = false;
      window.removeEventListener("focus", look);
    };
  }, [project?.id]);
  useEffect(() => () => void (looking.current = ""), []);
  if (!project)
    return (
      <div className="task-form pane">
        <div className="task-none">
          <p>A render needs a project.</p>
          <button className="btn" onClick={() => navigate("Projects")}>
            Add a project
          </button>
        </div>
      </div>
    );
  /** Runs the code of the project, so it starts only from the button. */
  async function find() {
    const projectId = project!.id;
    looking.current = projectId;
    setError("");
    try {
      let refresh = true;
      for (;;) {
        const next = await call<Compositions>("renders.compositions", {
          projectId,
          refresh,
        });
        if (looking.current !== projectId) return;
        setFound(next);
        if (next.state !== "loading") {
          pickComposition(next.list[0]?.id ?? "", next);
          return;
        }
        refresh = false;
        await new Promise((done) => setTimeout(done, 700));
      }
    } catch (e) {
      setFound(null);
      setError(errorMessage(e));
    }
  }
  function pickComposition(id: string, from = found) {
    setComposition(id);
    const still = from?.list.find((c) => c.id === id)?.still;
    setFormat((old) => (still ? "png" : old === "png" ? "mp4" : old));
  }
  async function pick(what: "blend" | "media", set: (path: string) => void) {
    try {
      const path = await invoke<string | null>("pick_file", { kind: what });
      if (path) set(path);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const job: RenderJob | null =
    kind === "remotion"
      ? composition && found?.state === "ready"
        ? { kind, composition, format }
        : null
      : kind === "blender"
        ? blend && (whole || /^\d+$/.test(frame))
          ? { kind, file: blend, frame: whole ? null : Number(frame) }
          : null
        : kind === "convert"
          ? source
            ? { kind, file: source, to }
            : null
          : command.trim() && output.trim()
            ? { kind, command: command.trim(), output: output.trim() }
            : null;
  async function start() {
    if (busy || !job) return;
    setBusy(true);
    setError("");
    try {
      onMade(
        await call<Render>("renders.start", { projectId: project!.id, job }),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const get = (program: "ffmpeg" | "blender" | "remotion", label: string) => (
    <button
      type="button"
      className="btn"
      onClick={() =>
        void invoke("open_install", { agent: program }).catch((e) =>
          setError(errorMessage(e)),
        )
      }
    >
      {label}
    </button>
  );
  const picked = composition
    ? found?.list.find((c) => c.id === composition)
    : undefined;
  const missing =
    !tools || kind === "command"
      ? null
      : kind === "remotion" && !tools.remotion
        ? ([
            "Remotion is not installed in this project.",
            get("remotion", "How to add Remotion"),
          ] as const)
        : kind === "blender" && !tools.blender
          ? ([
              "Blender is not installed on this computer.",
              get("blender", "Get Blender"),
            ] as const)
          : !tools.ffmpeg &&
              (kind === "convert" || (kind === "blender" && whole))
            ? ([
                "This needs FFmpeg, which is not installed on this computer.",
                get("ffmpeg", "Get FFmpeg"),
              ] as const)
            : null;
  return (
    <form
      className="task-form pane"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <fieldset className="mode-switch">
        <legend className="sr-only">What to render</legend>
        {kinds.map(([id, label]) => (
          <label key={id}>
            <input
              type="radio"
              name="kind"
              checked={kind === id}
              onChange={() => {
                setKind(id);
                setError("");
              }}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <label>
        Project
        <select value={project.id} onChange={(e) => setChosen(e.target.value)}>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {kind === "remotion" && !missing && (
        <>
          {found?.state === "ready" && (
            <>
              <label>
                Composition
                <select
                  value={composition}
                  onChange={(e) => pickComposition(e.target.value)}
                >
                  {found.list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Format
                <select
                  value={format}
                  onChange={(e) =>
                    setFormat(e.target.value as keyof typeof formats)
                  }
                >
                  {Object.entries(formats)
                    .filter(([id]) => (id === "png") === !!picked?.still)
                    .map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          <button
            type="button"
            className="btn"
            disabled={!tools || found?.state === "loading"}
            onClick={() => void find()}
          >
            {found?.state === "loading"
              ? "Looking for compositions"
              : found
                ? "Look again"
                : "Find compositions"}
          </button>
        </>
      )}
      {kind === "blender" && (
        <>
          <FileField
            label="Blender file"
            path={blend}
            onPick={() => void pick("blend", setBlend)}
          />
          <label>
            Render
            <select
              value={whole ? "all" : "one"}
              onChange={(e) => setWhole(e.target.value === "all")}
            >
              <option value="all">The whole animation, MP4</option>
              <option value="one">One frame, PNG</option>
            </select>
          </label>
          {!whole && (
            <label className="narrow">
              Frame
              <input
                className="field"
                type="number"
                min={0}
                max={1048574}
                value={frame}
                onChange={(e) => setFrame(e.target.value)}
                required
              />
            </label>
          )}
        </>
      )}
      {kind === "convert" && (
        <>
          <FileField
            label="File"
            path={source}
            onPick={() => void pick("media", setSource)}
          />
          <label>
            Make
            <select
              value={to}
              onChange={(e) =>
                setTo(e.target.value as keyof typeof conversions)
              }
            >
              {Object.entries(conversions).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {kind === "command" && (
        <>
          <label className="grow">
            Command
            <input
              className="field mono"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="node render.mjs"
              required
            />
          </label>
          <label className="grow">
            File it makes, inside the project
            <input
              className="field mono"
              value={output}
              onChange={(e) => setOutput(e.target.value)}
              placeholder="out/film.mp4"
              required
              pattern=".*\.(mp4|mov|webm|mkv|gif|png|jpg|jpeg|webp|m4a|mp3|wav)"
              title="A video, picture or sound file, for example out/film.mp4"
            />
          </label>
        </>
      )}
      {missing ? (
        <div className="task-none">
          <p>{missing[0]}</p>
          {missing[1]}
        </div>
      ) : (
        <button className="btn primary" disabled={busy || !job}>
          Render
        </button>
      )}
      <div className="task-copy muted">
        <p>
          {kind === "command"
            ? "The command runs in your project folder and can change your files."
            : "The result goes to The Hive folder in your videos. Nothing is replaced."}
        </p>
        {kind === "remotion" && (
          <p>
            Remotion is free for individuals and companies of up to 3 people.
            Larger companies{" "}
            <button
              type="button"
              className="text-button"
              onClick={() =>
                void invoke("open_install", { agent: "remotion_license" })
              }
            >
              need its license
            </button>
            .
          </p>
        )}
        {kind === "blender" && (
          <p>Scripts inside the Blender file do not run.</p>
        )}
        {tools && !tools.ffmpeg && !missing && (
          <p>
            Without FFmpeg, The Hive cannot check the result.{" "}
            <button
              type="button"
              className="text-button"
              onClick={() => void invoke("open_install", { agent: "ffmpeg" })}
            >
              Get FFmpeg
            </button>
          </p>
        )}
      </div>
      {found?.state === "failed" && kind === "remotion" && !missing && (
        <div className="render-problem" role="alert">
          <p className="error">Remotion could not list the compositions.</p>
          <pre className="run-log">
            <Words text={clean(found.error ?? "")} />
          </pre>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </form>
  );
}

export function FileField({
  label,
  empty = "Choose a file",
  path,
  onPick,
}: {
  label: string;
  empty?: string;
  path: string;
  onPick: () => void;
}) {
  return (
    <div className="file-field">
      <span>{label}</span>
      <button type="button" className="btn" title={path} onClick={onPick}>
        <bdi>{path ? nameOf(path) : empty}</bdi>
      </button>
    </div>
  );
}

function Detail({
  render: r,
  onAgain,
  onRemoved,
}: {
  render: Render;
  onAgain: (render: Render) => void;
  onRemoved: () => void;
}) {
  const [log, setLog] = useState(""),
    [picture, setPicture] = useState<string | null>(null),
    [removing, setRemoving] = useState(false),
    [error, setError] = useState("");
  const logRef = useRef<HTMLPreElement>(null),
    stick = useRef(true);
  const done = over(r);
  useEffect(() => {
    let on = true;
    let after = 0;
    setLog("");
    void (async () => {
      while (on) {
        try {
          const x = await call<{ data: string; next: number; size: number }>(
            "runs.log",
            { runId: r.id, after },
          );
          if (!on) return;
          after = x.next;
          setLog((old) => (old + x.data).slice(-500_000));
          if (after < x.size) continue;
          if (done) return;
        } catch {
          return;
        }
        await new Promise((next) => setTimeout(next, 1000));
      }
    })();
    return () => {
      on = false;
    };
  }, [r.id, done]);
  useEffect(() => {
    if (r.status !== "COMPLETED" || !r.checked) return;
    let on = true;
    void call<{ jpeg: string | null }>("renders.picture", { renderId: r.id })
      .then((x) => on && setPicture(x.jpeg))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [r.id, r.status, r.checked]);
  useEffect(() => {
    const el = logRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [log]);
  const act = (work: () => Promise<unknown>) => {
    setError("");
    void work().catch((e) => setError(errorMessage(e)));
  };
  const open = (show: boolean) =>
    act(() => invoke("open_render", { id: r.id, show }));
  const facts = [
    r.width && r.height ? `${r.width} × ${r.height}` : "",
    r.duration_ms ? time(r.duration_ms) : "",
    r.bytes ? size(r.bytes) : "",
  ].filter(Boolean);
  return (
    <div className="run-detail">
      <div className="render-head">
        <h2 dir="auto">{r.file ?? r.title}</h2>
        <div className="actions">
          {r.status === "COMPLETED" && (
            <>
              <button className="btn primary" onClick={() => open(false)}>
                Open
              </button>
              <button className="btn" onClick={() => open(true)}>
                Show in folder
              </button>
            </>
          )}
          {done ? (
            <>
              <button
                className="btn"
                onClick={() =>
                  act(async () =>
                    onAgain(
                      await call<Render>("renders.again", { renderId: r.id }),
                    ),
                  )
                }
              >
                Render again
              </button>
              <button
                className="btn quiet"
                onClick={() => setRemoving((x) => !x)}
              >
                Remove
              </button>
            </>
          ) : (
            <button
              className="btn"
              onClick={() =>
                act(() => call("renders.cancel", { renderId: r.id }))
              }
            >
              Stop
            </button>
          )}
        </div>
      </div>
      {removing && (
        <div className="confirm-inline">
          <span>
            {r.file
              ? "Remove this render and its log from the list? The file stays."
              : "Remove this render and its log from the list?"}
          </span>
          <button
            className="btn danger"
            onClick={() =>
              act(async () => {
                await call("renders.remove", { renderId: r.id });
                onRemoved();
              })
            }
          >
            Remove
          </button>
          <button className="btn" onClick={() => setRemoving(false)}>
            Keep
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!done && (
        <div className="render-progress">
          <progress
            aria-label="Progress"
            max={100}
            value={r.status === "QUEUED" ? 0 : r.progress}
          />
          <b>
            {r.status === "QUEUED"
              ? "Waiting for the render before it"
              : `${r.progress}%`}
          </b>
        </div>
      )}
      {trouble(r) && <p className="error">{trouble(r)}</p>}
      {facts.length > 0 && <p className="muted">{facts.join(", ")}</p>}
      {r.status === "COMPLETED" && !r.checked && (
        <p className="muted">
          FFmpeg is not installed, so nobody checked that this file plays.
        </p>
      )}
      {picture && (
        <img
          className="render-picture"
          src={`data:image/jpeg;base64,${picture}`}
          alt={`A frame from ${r.file}`}
        />
      )}
      <pre
        ref={logRef}
        className="run-log mono"
        tabIndex={0}
        aria-label="Log"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 20;
        }}
      >
        <Words
          text={
            clean(log) || (done ? "This render left no log." : "No output yet.")
          }
        />
      </pre>
    </div>
  );
}

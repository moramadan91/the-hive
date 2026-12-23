import { direction } from "@the-hive/ui/words.ts";
import { Words } from "./Words";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { call, errorMessage, type Agent, type Render } from "./api";
import { Mic } from "./Mic";
import { FileField, over, size, took } from "./Renders";
import { Stage } from "./Stage";
import type { Project } from "./types";

type Start = { path: string } | { of: string; name: string };
const words = (r: Render) => (r.job.kind === "image" ? r.job.prompt : r.title);
function status(r: Render) {
  if (r.status === "QUEUED") return "Waiting";
  if (r.status === "CANCELLED") return "Stopped";
  if (r.status === "BLOCKED") return "The Hive was closed";
  if (r.status === "FAILED") return "Failed";
  return "Making it";
}
/** What went wrong, and what to do. */
function trouble(r: Render) {
  if (r.status === "BLOCKED")
    return "The Hive was closed before the picture was ready. Make it again.";
  if (r.status !== "FAILED") return "";
  if (r.problem === "missing_program")
    return "Antigravity is not installed on this computer.";
  if (r.problem === "signed_out")
    return "Antigravity is signed out. Sign in from Agent Manager, then make it again.";
  if (r.problem === "limit")
    return "Your Antigravity plan has no pictures left for now. Try again later.";
  if (r.problem === "bad_output") return "The picture arrived broken.";
  if (r.problem === "no_output") return "Antigravity made no picture.";
  if (r.reason === "time_limit")
    return "It took more than 10 minutes, so it was stopped.";
  return "The picture could not be made.";
}

export function Images({
  projects,
  navigate,
}: {
  projects: Project[];
  navigate: (area: string) => void;
}) {
  const [images, setImages] = useState<Render[] | null>(null),
    [connected, setConnected] = useState<boolean | null>(null),
    [selected, setSelected] = useState(""),
    [chosen, setChosen] = useState(""),
    [prompt, setPrompt] = useState(""),
    [from, setFrom] = useState<Start | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let on = true;
    let timer = 0;
    const poll = async () => {
      try {
        const list = await call<Render[]>("renders.list", { images: true });
        if (on) setImages(list);
      } catch (e) {
        if (on) setError(errorMessage(e));
      }
      setNow(Date.now());
      if (on) timer = window.setTimeout(poll, 1000);
    };
    void poll();
    void call<Agent[]>("agents.list", { rescan: false })
      .then(
        (list) =>
          on &&
          setConnected(
            list.some((a) => a.id === "agy" && a.state === "connected"),
          ),
      )
      .catch((e) => on && setError(errorMessage(e)));
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, []);
  if ((!images || connected === null) && !error)
    return <div className="area-page wide" />;
  const project = projects.find((p) => p.id === chosen) ?? projects[0];
  const image = images?.find((r) => r.id === selected) ?? images?.[0];
  const add = (made: Render) => {
    setImages((old) => [made, ...(old ?? [])]);
    setSelected(made.id);
  };
  async function make() {
    if (busy || !project || !prompt.trim()) return;
    setBusy(true);
    setError("");
    try {
      add(
        await call<Render>("renders.start", {
          projectId: project.id,
          job: {
            kind: "image",
            prompt: prompt.trim(),
            picture: from && "path" in from ? from.path : null,
            of: from && "of" in from ? from.of : null,
          },
        }),
      );
      setPrompt("");
      setFrom(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function pick() {
    try {
      const path = await invoke<string | null>("pick_file", {
        kind: "picture",
      });
      if (path) setFrom({ path });
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <div className="area-page wide">
      <form
        className="task-form pane"
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        {!project || !connected ? (
          <div className="task-none">
            <p>
              {project
                ? "Antigravity makes the pictures, with your own Google account. It is not connected yet."
                : "Pictures are saved in a project. Add one first."}
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => navigate(project ? "Agent Manager" : "Projects")}
            >
              {project ? "Open Agent Manager" : "Add a project"}
            </button>
          </div>
        ) : (
          <>
            <div className="task-text">
              <label htmlFor="image-prompt">
                {from
                  ? "What to change in the picture"
                  : "Describe the picture"}
              </label>
              <div className="task-box">
                <textarea
                  ref={box}
                  id="image-prompt"
                  className="field"
                  dir={direction(prompt)}
                  maxLength={4000}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    from
                      ? "Make the cup blue"
                      : "A red coffee cup on a white table, soft daylight, tall picture"
                  }
                  required
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <Mic
                  onText={(text) =>
                    setPrompt((old) =>
                      old.trim() ? `${old.trimEnd()} ${text}` : text,
                    )
                  }
                />
              </div>
            </div>
            <label>
              Project
              <select
                value={project.id}
                onChange={(e) => setChosen(e.target.value)}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <FileField
              label="Start from a picture"
              empty="Choose a picture"
              path={from ? ("path" in from ? from.path : from.name) : ""}
              onPick={() => void pick()}
            />
            {from && (
              <button
                type="button"
                className="btn quiet"
                onClick={() => setFrom(null)}
              >
                Start from nothing
              </button>
            )}
            <button className="btn primary" disabled={busy || !prompt.trim()}>
              {from ? "Change picture" : "Make picture"}
            </button>
            <div className="task-copy muted">
              <p>
                Uses your own Antigravity plan. Antigravity does not say how
                many pictures are left.
              </p>
              <p>Saved in the images folder of the project.</p>
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </form>
      {!image ? (
        <Stage scene="Images">
          <h2>No pictures yet</h2>
          <p>
            Describe a picture and it appears here. You can also start from a
            picture you have and say what to change.
          </p>
        </Stage>
      ) : (
        <div className="split">
          <div className="image-grid pane" aria-label="Pictures">
            {images!.map((r) => (
              <button
                key={r.id}
                aria-pressed={r.id === image.id}
                aria-label={words(r)}
                title={words(r)}
                onClick={() => setSelected(r.id)}
              >
                {r.status === "COMPLETED" ? (
                  <Picture id={r.id} alt="" />
                ) : (
                  <span>{status(r)}</span>
                )}
              </button>
            ))}
          </div>
          <Detail
            key={image.id}
            image={image}
            now={now}
            project={projects.find((p) => p.id === image.project_id)?.name}
            onAgain={add}
            onChange={() => {
              setFrom({ of: image.id, name: image.file! });
              setChosen(image.project_id);
              box.current?.focus();
            }}
            onRemoved={() => {
              if (from && "of" in from && from.of === image.id) setFrom(null);
              setImages((old) => old?.filter((r) => r.id !== image.id) ?? null);
            }}
          />
        </div>
      )}
    </div>
  );
}

/** Reads the file only when it is near the screen, and lets it go after. */
function Picture({ id, alt }: { id: string; alt: string }) {
  const [url, setUrl] = useState(""),
    [gone, setGone] = useState(false);
  const spot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let made = "";
    let on = true;
    const watch = new IntersectionObserver((seen) => {
      if (!seen.some((x) => x.isIntersecting)) return;
      watch.disconnect();
      void invoke<ArrayBuffer>("read_picture", { id })
        .then((data) => {
          if (!on) return;
          made = URL.createObjectURL(new Blob([data]));
          setUrl(made);
        })
        .catch(() => on && setGone(true));
    });
    watch.observe(spot.current!);
    return () => {
      on = false;
      watch.disconnect();
      URL.revokeObjectURL(made);
    };
  }, [id]);
  return url ? (
    <img src={url} alt={alt} />
  ) : (
    <span ref={spot}>{gone ? "Moved or deleted" : ""}</span>
  );
}

function Detail({
  image: r,
  now,
  project,
  onAgain,
  onChange,
  onRemoved,
}: {
  image: Render;
  now: number;
  project: string | undefined;
  onAgain: (image: Render) => void;
  onChange: () => void;
  onRemoved: () => void;
}) {
  const [removing, setRemoving] = useState(false),
    [error, setError] = useState("");
  const act = (work: () => Promise<unknown>) => {
    setError("");
    void work().catch((e) => setError(errorMessage(e)));
  };
  const open = (show: boolean) =>
    act(() => invoke("open_render", { id: r.id, show }));
  const done = over(r);
  const ready = r.status === "COMPLETED";
  return (
    <div className="run-detail">
      <div className="render-head">
        <h2 dir="auto">{r.file ?? status(r)}</h2>
        <div className="actions">
          {ready && (
            <>
              <button className="btn primary" onClick={onChange}>
                Change it
              </button>
              <button className="btn" onClick={() => open(false)}>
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
                Make again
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
              ? "Remove this picture from the list? The file stays in the project."
              : "Remove this from the list?"}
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
        <p className="image-wait" role="status">
          <i className="dot busy" />
          {r.status === "QUEUED"
            ? "Waiting for the work before it"
            : `Antigravity is making it, ${took(r, now)}. Most take under a minute.`}
        </p>
      )}
      {trouble(r) && <p className="error">{trouble(r)}</p>}
      {r.status === "FAILED" && r.summary && (
        <p className="muted">
          Antigravity said: <bdi>{r.summary}</bdi>
        </p>
      )}
      <p className="image-words">
        <Words text={words(r)} />
      </p>
      {ready && (
        <>
          <p className="muted">
            {[project, `${r.width} × ${r.height}`, size(r.bytes!)]
              .filter(Boolean)
              .join(", ")}
          </p>
          <div className="image-large">
            <Picture id={r.id} alt={words(r)} />
          </div>
        </>
      )}
    </div>
  );
}

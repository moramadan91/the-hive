import { direction } from "@the-hive/ui/words.ts";
import { Words } from "./Words";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { call, errorMessage, type Agent, type Render } from "./api";
import { Mic } from "./Mic";
import { over, size, took } from "./Renders";
import { Icon } from "./icons";
import { Stage } from "./Stage";
import type { Project } from "./types";

/** What Antigravity's own picture tool takes at once. */
const MOST = 3;
type Given = { path: string } | { of: string; name: string };
type Folder = { name: string; pictures: string[]; more: boolean };
const nameOf = (path: string) => path.split(/[\\/]/).pop()!;
/** How long a picture stays that nobody downloaded. */
function left(r: Render, now: number) {
  if (!r.expires_at) return "";
  const hours = Math.max(
    1,
    Math.ceil((Date.parse(r.expires_at) - now) / 3.6e6),
  );
  const n = hours < 48 ? hours : Math.ceil(hours / 24);
  return `${n} ${hours < 48 ? "hour" : "day"}${n === 1 ? "" : "s"} left`;
}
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
    [agent, setAgent] = useState<Agent | null | undefined>(undefined),
    [selected, setSelected] = useState(""),
    [prompt, setPrompt] = useState(""),
    [model, setModel] = useState(
      () => localStorage.getItem("the-hive.image-model") ?? "",
    ),
    [scratch, setScratch] = useState(true),
    [given, setGiven] = useState<Given[]>([]),
    [folder, setFolder] = useState<Folder | null>(null),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  const box = useRef<HTMLTextAreaElement>(null);
  const results = useRef<HTMLDivElement>(null);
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
          setAgent(
            list.find((a) => a.id === "agy" && a.state === "connected") ?? null,
          ),
      )
      .catch((e) => on && setError(errorMessage(e)));
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, []);
  if ((!images || agent === undefined) && !error)
    return <div className="area-page wide" />;
  const image = images?.find((r) => r.id === selected) ?? images?.[0];
  const used = scratch ? [] : given;
  const change = used.some((x) => "of" in x);
  // The list of models can change. An old choice then means the default.
  const chosen = agent?.models.some((m) => m.id === model) ? model : "";
  const add = (made: Render) => {
    setImages((old) => [made, ...(old ?? [])]);
    setSelected(made.id);
  };
  const attempt = async (work: () => Promise<unknown>) => {
    setError("");
    setNote("");
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  async function make() {
    if (busy || !agent || !prompt.trim() || (!scratch && !given.length)) return;
    setBusy(true);
    await attempt(async () => {
      const of = used.find((x) => "of" in x);
      add(
        await call<Render>("renders.start", {
          projectId: null,
          job: {
            kind: "image",
            prompt: prompt.trim(),
            model: chosen || null,
            pictures: used.flatMap((x) => ("path" in x ? [x.path] : [])),
            of: of && "of" in of ? of.of : null,
            change,
          },
        }),
      );
      setPrompt("");
      setFolder(null);
      requestAnimationFrame(() =>
        results.current?.scrollIntoView({ block: "nearest" }),
      );
    });
    setBusy(false);
  }
  function give(paths: string[]) {
    const fresh = paths.filter(
      (path) => !given.some((x) => "path" in x && x.path === path),
    );
    const room = MOST - given.length;
    setGiven([...given, ...fresh.slice(0, room).map((path) => ({ path }))]);
    setNote(
      fresh.length > room
        ? `Antigravity takes ${MOST} pictures at a time. The others were left out.`
        : "",
    );
  }
  const upload = () =>
    attempt(async () => give(await invoke<string[]>("pick_pictures")));
  const look = (project: string | null) =>
    attempt(async () => {
      const found = await invoke<Folder | null>("folder_pictures", { project });
      if (found) setFolder(found);
    });
  return (
    <div className="area-page wide">
      <form
        className="task-form pane image-form"
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        {!agent ? (
          <div className="task-none">
            <p>
              Antigravity makes the pictures, with your own Google account. It
              is not connected yet.
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => navigate("Agent Manager")}
            >
              Open Agent Manager
            </button>
          </div>
        ) : (
          <>
            <div className="task-text">
              <label htmlFor="image-prompt">
                {change ? "What to change" : "Describe what you want"}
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
                    change
                      ? "Make the cup blue"
                      : scratch
                        ? "A red coffee cup on a white table, soft daylight, tall picture"
                        : "Put the logo from the first picture on the cup in the second"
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
            <fieldset className="segmented">
              <legend className="sr-only">Start from</legend>
              {[true, false].map((x) => (
                <label key={String(x)}>
                  <input
                    type="radio"
                    name="image-start"
                    checked={scratch === x}
                    onChange={() => setScratch(x)}
                  />
                  {x ? "From scratch" : "With pictures"}
                </label>
              ))}
            </fieldset>
            {!scratch && (
              <div className="image-given">
                <div className="actions">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void upload()}
                  >
                    Upload pictures
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void look(null)}
                  >
                    Choose a folder
                  </button>
                  {!!projects.length && (
                    <select
                      aria-label="Pictures of a project"
                      value=""
                      onChange={(e) => void look(e.target.value)}
                    >
                      <option value="" disabled>
                        From a project
                      </option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="muted" role="status">
                    {note || `${given.length} of ${MOST} pictures`}
                  </span>
                </div>
                {!!given.length && (
                  <ul className="image-strip">
                    {given.map((x) => {
                      const key = "path" in x ? x.path : x.of;
                      const name = "path" in x ? nameOf(x.path) : x.name;
                      return (
                        <li key={key} title={name}>
                          <Picture from={x} alt={name} />
                          <button
                            type="button"
                            aria-label={`Take out ${name}`}
                            onClick={() => {
                              setNote("");
                              setGiven(given.filter((y) => y !== x));
                            }}
                          >
                            <Icon name="Close" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {folder && (
                  <section className="image-folder">
                    <div className="render-head">
                      <h3>
                        <bdi>{folder.name}</bdi>
                      </h3>
                      <button
                        type="button"
                        className="btn quiet"
                        onClick={() => setFolder(null)}
                      >
                        Close folder
                      </button>
                    </div>
                    {folder.pictures.length ? (
                      <>
                        <div className="image-grid">
                          {folder.pictures.map((path) => {
                            const at = given.findIndex(
                              (x) => "path" in x && x.path === path,
                            );
                            return (
                              <button
                                key={path}
                                type="button"
                                aria-pressed={at >= 0}
                                aria-label={nameOf(path)}
                                title={nameOf(path)}
                                disabled={at < 0 && given.length === MOST}
                                onClick={() =>
                                  at < 0
                                    ? give([path])
                                    : setGiven(given.filter((_, n) => n !== at))
                                }
                              >
                                <Picture from={{ path }} alt="" />
                                {at >= 0 && <b>{at + 1}</b>}
                              </button>
                            );
                          })}
                        </div>
                        {folder.more && (
                          <p className="muted">
                            Only the newest {folder.pictures.length} are here.
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="muted">
                        No PNG, JPEG or WebP pictures in this folder.
                      </p>
                    )}
                  </section>
                )}
              </div>
            )}
            <div className="image-go">
              <label>
                Antigravity model
                <select
                  value={chosen}
                  onChange={(e) => {
                    setModel(e.target.value);
                    localStorage.setItem(
                      "the-hive.image-model",
                      e.target.value,
                    );
                  }}
                >
                  <option value="">Smallest, uses the least</option>
                  {agent.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="muted">
                Works with your own Google account in Antigravity. This model
                reads your words and pictures, then Antigravity draws with Nano
                Banana. It does not say how many pictures are left.
              </p>
              <button
                className="btn primary"
                disabled={busy || !prompt.trim() || (!scratch && !given.length)}
              >
                {change ? "Change picture" : "Make picture"}
              </button>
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
            Describe a picture and it appears here. Download the ones you like.
            The others are deleted after 7 days.
          </p>
        </Stage>
      ) : (
        <div className="split image-results" ref={results}>
          <section className="image-library pane" aria-label="Library">
            <h2>Library</h2>
            <p className="muted">
              Pictures you do not download are deleted after 7 days.
            </p>
            <div className="image-grid">
              {images!.map((r) => (
                <button
                  key={r.id}
                  aria-pressed={r.id === image.id}
                  aria-label={[words(r), left(r, now)]
                    .filter(Boolean)
                    .join(", ")}
                  title={words(r)}
                  onClick={() => setSelected(r.id)}
                >
                  {r.status === "COMPLETED" ? (
                    <>
                      <Picture from={{ of: r.id }} alt="" />
                      {r.expires_at && <small>{left(r, now)}</small>}
                    </>
                  ) : (
                    <span>{status(r)}</span>
                  )}
                </button>
              ))}
            </div>
          </section>
          <Detail
            key={image.id}
            image={image}
            now={now}
            onAgain={add}
            onSaved={(r) =>
              setImages(
                (old) => old?.map((x) => (x.id === r.id ? r : x)) ?? null,
              )
            }
            onChange={() => {
              setGiven([{ of: image.id, name: image.file! }]);
              setScratch(false);
              setNote("");
              box.current?.focus();
              box.current?.scrollIntoView({ block: "center" });
            }}
            onRemoved={() => {
              setGiven((old) =>
                old.filter((x) => !("of" in x && x.of === image.id)),
              );
              setImages((old) => old?.filter((r) => r.id !== image.id) ?? null);
            }}
          />
        </div>
      )}
    </div>
  );
}

/** Reads the file only when it is near the screen, and lets it go after. */
function Picture({
  from,
  alt,
}: {
  from: { path: string } | { of: string };
  alt: string;
}) {
  const path = "path" in from;
  const id = path ? from.path : from.of;
  const [url, setUrl] = useState(""),
    [gone, setGone] = useState(false);
  const spot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let made = "";
    let on = true;
    const watch = new IntersectionObserver((seen) => {
      if (!seen.some((x) => x.isIntersecting)) return;
      watch.disconnect();
      void invoke<ArrayBuffer>(
        ...(path
          ? (["read_reference", { path: id }] as const)
          : (["read_picture", { id }] as const)),
      )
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
  }, [id, path]);
  return url ? (
    <img src={url} alt={alt} />
  ) : (
    <span ref={spot}>{gone ? "Moved or deleted" : ""}</span>
  );
}

function Detail({
  image: r,
  now,
  onAgain,
  onSaved,
  onChange,
  onRemoved,
}: {
  image: Render;
  now: number;
  onAgain: (image: Render) => void;
  onSaved: (image: Render) => void;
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
              <button
                className={r.saved ? "btn" : "btn primary"}
                onClick={() =>
                  act(async () =>
                    onSaved(
                      await invoke<Render>("download_picture", { id: r.id }),
                    ),
                  )
                }
              >
                {r.saved ? "Download again" : "Download"}
              </button>
              <button className="btn" onClick={onChange}>
                Change it
              </button>
              <button className="btn" onClick={() => open(false)}>
                Open
              </button>
              {!r.expires_at && (
                <button className="btn" onClick={() => open(true)}>
                  Show in folder
                </button>
              )}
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
            {!r.file
              ? "Remove this from the library?"
              : r.expires_at
                ? "Delete this picture? You have not downloaded it."
                : "Remove this picture from the library? Your own copy stays."}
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
            {`${r.width} × ${r.height}, ${size(r.bytes!)}, full quality. `}
            {r.expires_at
              ? `${left(r, now)}, unless you download it.`
              : r.saved
                ? "Saved in Downloads."
                : ""}
          </p>
          <div className="image-large">
            <Picture from={{ of: r.id }} alt={words(r)} />
          </div>
        </>
      )}
    </div>
  );
}

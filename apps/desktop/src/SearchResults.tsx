import { direction } from "@the-hive/ui/words.ts";
import { useEffect, useState, type ReactNode } from "react";
import {
  call,
  connectSearch,
  errorMessage,
  type Numbers,
  type SearchReport,
  type SearchRow,
  type SearchStatus,
} from "./api";
import { Stage } from "./Stage";

export type SearchChoice = { site: string; days: number };
export const PERIODS = [7, 28, 90];
export const SHOWN = 100;
export const count = (n: number) => n.toLocaleString("en");
const place = (n: number | null) => (n === null ? "None" : n.toFixed(1));
const rate = (n: number) => `${(n * 100).toFixed(1)}%`;
export const date = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
/** A site the way Search Console names it. */
export const siteName = (site: string) =>
  site.startsWith("sc-domain:")
    ? `${site.slice(10)} (whole domain)`
    : site.replace(/\/$/, "");
/** The change in words a person can check: percent, and from what. */
export function change(
  now: number,
  before: number,
  format: (n: number) => string = count,
) {
  if (now === before) return "Same as before";
  if (!before) return "None before";
  const percent = Math.round(((now - before) / before) * 100);
  return `${percent > 0 ? "+" : ""}${count(percent)}% from ${format(before)}`;
}
export const tone = (now: number, before: number) =>
  now > before ? "up" : now < before ? "down" : "";

export function SearchResults({
  onWork,
}: {
  onWork: (choice: SearchChoice) => void;
}) {
  return (
    <Connection
      method="search"
      connect={connectSearch}
      heading="See how people find your site"
      text="Connect Google Search Console to see the searches that bring people, and what rose or fell. The Hive can only read. The numbers come straight to this computer."
      waitingText="Choose your Google account and allow The Hive to view Search Console. This page continues by itself."
      unavailableText="This version of The Hive cannot connect to Google Search Console yet."
    >
      {({ disconnect, ended }) => (
        <Connected onWork={onWork} onDisconnect={disconnect} onEnded={ended} />
      )}
    </Connection>
  );
}

/** The connection to Google that both Google tabs start with. */
export function Connection({
  method,
  connect,
  heading,
  text,
  waitingText,
  unavailableText,
  note,
  children,
}: {
  method: string;
  connect: () => Promise<SearchStatus>;
  heading: string;
  text: string;
  waitingText: string;
  unavailableText: string;
  note?: string;
  children: (actions: {
    disconnect: () => Promise<void>;
    ended: () => Promise<void>;
  }) => ReactNode;
}) {
  const [status, setStatus] = useState<SearchStatus | null>(null),
    [error, setError] = useState("");
  const unsure =
    !status || status.state === "waiting" || status.state === "working";
  const waiting = !!status && unsure;
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    let on = true;
    const load = () =>
      void call<SearchStatus>(`${method}.status`)
        .then((x) => {
          if (!on) return;
          setStatus(x);
          setError("");
        })
        .catch((e) => on && setError(errorMessage(e)));
    load();
    // Also after an error at the start: the runner may be on its way up.
    const timer = unsure ? setInterval(load, 1000) : 0;
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [unsure]);
  async function act(work: () => Promise<SearchStatus>) {
    setError("");
    try {
      setStatus(await work());
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const problem = error || status?.error;
  if (!status)
    return error ? (
      <p role="alert" className="error">
        {error}
      </p>
    ) : null;
  if (status.state === "connected")
    return (
      <>
        {problem && (
          <p role="alert" className="error">
            {problem}.
          </p>
        )}
        {children({
          disconnect: () => act(() => call(`${method}.disconnect`)),
          ended: () => act(() => call(`${method}.status`)),
        })}
      </>
    );
  return (
    <Stage scene="SEO">
      <h2>{waiting ? "Finish in your browser" : heading}</h2>
      <p>
        {status.state === "unavailable"
          ? unavailableText
          : waiting
            ? waitingText
            : text}
      </p>
      {note && !waiting && status.state !== "unavailable" && (
        <p className="muted">{note}</p>
      )}
      {status.state !== "unavailable" &&
        (waiting ? (
          <button
            className="btn"
            onClick={() => void act(() => call(`${method}.cancel`))}
          >
            Cancel
          </button>
        ) : (
          <button
            className="btn primary"
            disabled={opening}
            onClick={() => {
              setOpening(true);
              void act(connect).finally(() => setOpening(false));
            }}
          >
            Connect with Google
          </button>
        ))}
      {problem && (
        <p role="alert" className="error">
          {problem}.
        </p>
      )}
    </Stage>
  );
}

function Connected({
  onWork,
  onDisconnect,
  onEnded,
}: {
  onWork: (choice: SearchChoice) => void;
  onDisconnect: () => Promise<void>;
  onEnded: () => Promise<void>;
}) {
  const [sites, setSites] = useState<string[] | null>(null),
    [site, setSite] = useState(""),
    [days, setDays] = useState(28),
    [report, setReport] = useState<SearchReport | null>(null),
    [error, setError] = useState(""),
    [again, setAgain] = useState(0),
    [leaving, setLeaving] = useState(false);
  const failed = (e: unknown) => {
    setError(errorMessage(e));
    // Google may have ended the connection. Then this page goes away.
    void onEnded();
  };
  useEffect(() => {
    let on = true;
    setError("");
    if (!sites)
      void call<string[]>("search.sites")
        .then((list) => {
          if (!on) return;
          setSites(list);
          const last = localStorage.getItem("the-hive.search-site");
          setSite(list.find((x) => x === last) ?? list[0] ?? "");
        })
        .catch((e) => on && failed(e));
    else if (site)
      void call<SearchReport>("search.report", { site, days })
        .then((x) => on && setReport(x))
        .catch((e) => on && failed(e));
    return () => {
      on = false;
    };
  }, [sites, site, days, again]);
  const ready = report?.site === site && report.days === days ? report : null;
  return (
    <>
      <div className="task-form pane seo-form search-tools">
        <label className="grow">
          Site
          <select
            value={site}
            disabled={!sites?.length}
            onChange={(e) => {
              setSite(e.target.value);
              try {
                localStorage.setItem("the-hive.search-site", e.target.value);
              } catch {}
            }}
          >
            {sites?.map((x) => (
              <option key={x} value={x}>
                {siteName(x)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Period
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {PERIODS.map((x) => (
              <option key={x} value={x}>{`${x} days`}</option>
            ))}
          </select>
        </label>
        <button
          className="btn primary"
          disabled={!ready}
          onClick={() => onWork({ site, days })}
        >
          Work on it with an agent
        </button>
        <button className="btn quiet" onClick={() => setLeaving(true)}>
          Disconnect
        </button>
        {leaving && (
          <div className="confirm-inline">
            <span>Disconnect Search Console from this computer?</span>
            <button className="btn danger" onClick={() => void onDisconnect()}>
              Disconnect
            </button>
            <button className="btn" onClick={() => setLeaving(false)}>
              Stay connected
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="error">
            {error}.{" "}
            <button className="btn" onClick={() => setAgain(again + 1)}>
              Try again
            </button>
          </p>
        )}
      </div>
      {sites && !sites.length ? (
        <Stage scene="SEO">
          <h2>No site in this account</h2>
          <p>
            Add your site at search.google.com/search-console, or disconnect and
            choose the Google account that has it.
          </p>
        </Stage>
      ) : ready ? (
        <Report key={`${site} ${days}`} report={ready} />
      ) : (
        !error && (
          <p className="image-wait" role="status">
            <i className="dot busy" />
            Reading the results from Google
          </p>
        )
      )}
    </>
  );
}

function Report({ report: r }: { report: SearchReport }) {
  const [by, setBy] = useState<"queries" | "pages">("queries"),
    [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const found = r[by].filter((x) => x.key.toLowerCase().includes(wanted));
  return (
    <div className="search-report">
      <p className="muted">
        {`${date(r.from)} to ${date(r.to)}, next to the ${r.days} days before. Google web search only. The newest days are left out until Google has counted them.`}
      </p>
      <dl className="search-totals">
        <Tile
          name="Clicks"
          value={count(r.now.clicks)}
          note={change(r.now.clicks, r.before.clicks)}
          tone={tone(r.now.clicks, r.before.clicks)}
        />
        <Tile
          name="Times shown"
          value={count(r.now.impressions)}
          note={change(r.now.impressions, r.before.impressions)}
          tone={tone(r.now.impressions, r.before.impressions)}
        />
        <Tile
          name="Clicks per time shown"
          value={rate(r.now.ctr)}
          note={`Was ${rate(r.before.ctr)}`}
          tone={tone(r.now.ctr, r.before.ctr)}
        />
        <Tile
          name="Average position"
          value={place(r.now.position)}
          note={
            r.before.position === null
              ? "None before"
              : `Was ${place(r.before.position)}. Lower is better`
          }
          tone={
            r.now.position === null || r.before.position === null
              ? ""
              : tone(r.before.position, r.now.position)
          }
        />
      </dl>
      {!!r.now.impressions && (
        <>
          <div className="search-charts">
            <Line name="Clicks" days={r.by_day} of="clicks" />
            <Line name="Times shown" days={r.by_day} of="impressions" />
          </div>
          <div className="search-list-tools">
            <fieldset className="segmented">
              <legend className="sr-only">Show</legend>
              {(["queries", "pages"] as const).map((x) => (
                <label key={x}>
                  <input
                    type="radio"
                    name="search-by"
                    checked={by === x}
                    onChange={() => setBy(x)}
                  />
                  {x === "queries" ? "Searches" : "Pages"}
                </label>
              ))}
            </fieldset>
            <input
              className="field"
              type="search"
              dir="auto"
              aria-label={by === "queries" ? "Find a search" : "Find a page"}
              placeholder={by === "queries" ? "Find a search" : "Find a page"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Rows rows={found.slice(0, SHOWN)} pages={by === "pages"} />
          <p className="muted">
            {found.length > SHOWN
              ? `The first ${SHOWN} of ${count(found.length)}. `
              : ""}
            {by === "queries" &&
              "Google leaves out rare searches, so these do not add up to the totals."}
          </p>
        </>
      )}
      {!r.now.impressions && (
        <p>Google did not show this site in web search in this period.</p>
      )}
    </div>
  );
}
export const Tile = (x: {
  name: string;
  value: string;
  note: string;
  tone: string;
}) => (
  <div className="pane">
    <dt>{x.name}</dt>
    <dd>
      <b>{x.value}</b>
      <span className={x.tone}>{x.note}</span>
    </dd>
  </div>
);

function Rows({ rows, pages }: { rows: SearchRow[]; pages: boolean }) {
  if (!rows.length) return <p className="muted">Nothing found.</p>;
  return (
    <div className="pane search-table" tabIndex={0} role="group">
      <table>
        <thead>
          <tr>
            <th scope="col">{pages ? "Page" : "Search"}</th>
            <th scope="col">Clicks</th>
            <th scope="col">Before</th>
            <th scope="col">Shown</th>
            <th scope="col">Position</th>
            <th scope="col">Before</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => {
            const old: Numbers | null = x.before;
            const name = pages ? path(x.key) : x.key;
            return (
              <tr key={x.key}>
                <th scope="row" title={x.key}>
                  <bdi dir={pages ? "ltr" : direction(name)}>{name}</bdi>
                </th>
                <td className={old ? tone(x.clicks, old.clicks) : ""}>
                  {count(x.clicks)}
                </td>
                <td>{old ? count(old.clicks) : "New"}</td>
                <td>{count(x.impressions)}</td>
                <td>{place(x.position)}</td>
                <td>{old ? place(old.position) : "New"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
function path(url: string) {
  try {
    const { host, pathname, search } = new URL(url);
    return decodeURI(pathname === "/" ? host : pathname + search);
  } catch {
    return url;
  }
}

/** One measure over the days. Point at it, or use the arrow keys. */
export function Line<T extends { date: string }>({
  name,
  days,
  of,
  format = count,
}: {
  name: string;
  days: readonly T[];
  of: keyof T;
  format?: (n: number) => string;
}) {
  const [at, setAt] = useState<number | null>(null);
  const value = (d: T) => Number(d[of]);
  const top = Math.max(1, ...days.map(value));
  const x = (n: number) => (n / (days.length - 1)) * 100;
  const y = (n: number) => 100 - (n / top) * 100;
  const points = days.map((d, n) => `${x(n)},${y(value(d))}`).join(" ");
  const d = at === null ? null : days[at]!;
  return (
    <figure className="pane search-chart">
      <figcaption>
        <b>{name}</b>
        <span className="muted" aria-live="polite">
          {d
            ? `${date(d.date)}: ${format(value(d))}`
            : `Most in a day: ${format(top)}`}
        </span>
      </figcaption>
      <div
        className="search-plot"
        tabIndex={0}
        role="img"
        aria-label={`${name} for each day. Use the left and right arrow keys to read a day.`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const n = ((e.clientX - box.left) / box.width) * (days.length - 1);
          setAt(Math.min(days.length - 1, Math.max(0, Math.round(n))));
        }}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const step =
            e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          setAt(
            Math.min(days.length - 1, Math.max(0, (at ?? days.length) + step)),
          );
        }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline points={points} vectorEffect="non-scaling-stroke" />
        </svg>
        {d && (
          <>
            <i className="search-cross" style={{ left: `${x(at!)}%` }} />
            <i
              className="search-point"
              style={{ left: `${x(at!)}%`, top: `${y(value(d))}%` }}
            />
          </>
        )}
      </div>
      <div className="search-ends muted">
        <span>{date(days[0]!.date)}</span>
        <span>{date(days.at(-1)!.date)}</span>
      </div>
    </figure>
  );
}

import { direction } from "@the-hive/ui/words.ts";
import { useEffect, useRef, useState } from "react";
import { AgentPicker, offered } from "./AgentPicker";
import { AdsResults, adsAccountLabel, type AdsChoice } from "./AdsResults";
import {
  call,
  errorMessage,
  type AdsAccount,
  type Agent,
  type FoundSkills,
  type Level,
  type Run,
  type SearchStatus,
  type SiteCheck,
  type Skill,
  type SkillPreview,
  type SkillSource,
} from "./api";
import { Mic } from "./Mic";
import { SearchResults, siteName, type SearchChoice } from "./SearchResults";
import { Stage } from "./Stage";
import { failures, savedChoices } from "./Tasks";
import type { Project } from "./types";
import { Words } from "./Words";

const TABS = [
  "Site check",
  "Search Console",
  "Google Ads",
  "Skills",
  "Results",
] as const;
type Tab = (typeof TABS)[number];
type Navigate = (area: string, projectId?: string, worktreeId?: string) => void;
/** What another tab asked the Skills tab to start with. */
type Job = {
  skillId: string;
  checkId: string;
  search?: SearchChoice;
  ads?: AdsChoice;
};
const levels: [Level, string][] = [
  ["high", "Fix first"],
  ["medium", "Worth fixing"],
  ["low", "Small things"],
];
const busy = (r: Run) =>
  ["QUEUED", "PREPARING_WORKSPACE", "RUNNING"].includes(r.status);
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
/** An address as people say it. */
const short = (url: string) => {
  try {
    const { host, pathname } = new URL(url);
    return (
      host.replace(/^www\./, "") + (pathname === "/" ? "" : decodeURI(pathname))
    );
  } catch {
    return url;
  }
};
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Asks again and again while the page is open. */
function usePoll(work: () => Promise<void>, ms: number, key = "") {
  const latest = useRef(work);
  latest.current = work;
  useEffect(() => {
    let on = true,
      timer = 0;
    const run = async () => {
      await latest.current();
      if (on) timer = window.setTimeout(run, ms);
    };
    void run();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [ms, key]);
}

export function Seo({
  projects,
  navigate,
}: {
  projects: Project[];
  navigate: Navigate;
}) {
  const [tab, setTab] = useState<Tab>("Site check"),
    [job, setJob] = useState<Job>({ skillId: "", checkId: "" }),
    [result, setResult] = useState("");
  return (
    <div className="area-page wide seo">
      <fieldset className="segmented">
        <legend className="sr-only">Part of the SEO page</legend>
        {TABS.map((x) => (
          <label key={x}>
            <input
              type="radio"
              name="seo-tab"
              checked={tab === x}
              onChange={() => {
                setJob({ skillId: "", checkId: "" });
                setTab(x);
              }}
            />
            {x}
          </label>
        ))}
      </fieldset>
      {tab === "Site check" ? (
        <Checks
          onFix={(checkId) => {
            setJob({ skillId: "fix-check", checkId });
            setTab("Skills");
          }}
        />
      ) : tab === "Search Console" ? (
        <SearchResults
          onWork={(search) => {
            setJob({ skillId: "search-results", checkId: "", search });
            setTab("Skills");
          }}
        />
      ) : tab === "Google Ads" ? (
        <AdsResults
          onWork={(ads) => {
            setJob({ skillId: "ads-results", checkId: "", ads });
            setTab("Skills");
          }}
        />
      ) : tab === "Skills" ? (
        <Library
          projects={projects}
          job={job}
          navigate={navigate}
          onStart={(id) => {
            setResult(id);
            setTab("Results");
          }}
        />
      ) : (
        <Results
          first={result}
          navigate={navigate}
          onSkills={() => setTab("Skills")}
        />
      )}
    </div>
  );
}

function Checks({ onFix }: { onFix: (checkId: string) => void }) {
  const [checks, setChecks] = useState<SiteCheck[] | null>(null),
    [selected, setSelected] = useState(""),
    [report, setReport] = useState<SiteCheck | null>(null),
    [url, setUrl] = useState(""),
    [sending, setSending] = useState(false),
    [error, setError] = useState("");
  const check = checks?.find((x) => x.id === selected) ?? checks?.[0];
  const load = async () => {
    try {
      setChecks(await call<SiteCheck[]>("checks.list"));
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  usePoll(load, 1000);
  const id = check?.status === "COMPLETED" ? check.id : "";
  useEffect(() => {
    if (!id) return;
    let on = true;
    void call<SiteCheck>("checks.get", { checkId: id })
      .then((x) => on && setReport(x))
      .catch((e) => on && setError(errorMessage(e)));
    return () => {
      on = false;
    };
  }, [id]);
  async function act(work: () => Promise<unknown>) {
    setError("");
    try {
      await work();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function start(address: string) {
    if (sending) return;
    setSending(true);
    await act(async () => {
      setSelected((await call<SiteCheck>("checks.start", { url: address })).id);
      setUrl("");
    });
    setSending(false);
  }
  const running = !!checks?.some((x) => x.status === "RUNNING");
  const found = report?.id === check?.id ? report?.report : null;
  return (
    <>
      <form
        className="task-form pane seo-form"
        onSubmit={(e) => {
          e.preventDefault();
          void start(url);
        }}
      >
        <label className="grow">
          Website address
          <input
            className="field"
            dir="ltr"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="example.com"
            maxLength={2000}
            required
          />
        </label>
        <button
          className="btn primary"
          disabled={sending || running || !url.trim()}
        >
          Check site
        </button>
        <p className="muted">
          This computer opens up to 40 pages of the site and looks for problems.
          No account needed.
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </form>
      {!checks ? null : !check ? (
        <Stage scene="SEO">
          <h2>No site checked yet</h2>
          <p>
            Type an address to see what keeps a site from being found, and let
            an agent fix it.
          </p>
        </Stage>
      ) : (
        <div className="split">
          <div className="rows pane" aria-label="Checks">
            {checks.map((x) => (
              <button
                key={x.id}
                aria-pressed={x.id === check.id}
                onClick={() => setSelected(x.id)}
              >
                <i
                  className={`dot ${x.status === "RUNNING" ? "busy" : x.status === "COMPLETED" ? "good" : x.status === "FAILED" ? "bad" : ""}`}
                />
                <b dir="ltr">{short(x.url)}</b>
                <time dateTime={x.created_at}>{when(x.created_at)}</time>
                <span>
                  {x.status === "FAILED"
                    ? "Could not check"
                    : x.status === "CANCELLED"
                      ? "Stopped"
                      : many(x.pages_seen, "page")}
                </span>
              </button>
            ))}
          </div>
          <section className="run-detail" aria-label="Result of the check">
            <div className="render-head">
              <h2>
                <bdi>{short(check.url)}</bdi>
              </h2>
              <div className="actions">
                {check.status === "RUNNING" ? (
                  <button
                    className="btn"
                    onClick={() =>
                      void act(() =>
                        call("checks.cancel", { checkId: check.id }),
                      )
                    }
                  >
                    Stop
                  </button>
                ) : (
                  <>
                    {!!found?.problems.length && (
                      <button
                        className="btn primary"
                        onClick={() => onFix(check.id)}
                      >
                        Fix with an agent
                      </button>
                    )}
                    <button
                      className="btn"
                      disabled={sending || running}
                      onClick={() => void start(check.url)}
                    >
                      Check again
                    </button>
                    <button
                      className="btn quiet"
                      onClick={() =>
                        void act(() =>
                          call("checks.remove", { checkId: check.id }),
                        )
                      }
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </div>
            {check.status === "RUNNING" && (
              <p className="image-wait" role="status">
                <i className="dot busy" />
                {check.pages_seen
                  ? `Reading the site, ${many(check.pages_seen, "page")} so far`
                  : "Opening the site"}
              </p>
            )}
            {check.status === "FAILED" && (
              <p className="error">{check.error}.</p>
            )}
            {check.status === "CANCELLED" && (
              <p className="muted">You stopped this check.</p>
            )}
            {found && <Report found={found} />}
          </section>
        </div>
      )}
    </>
  );
}

function Report({ found }: { found: NonNullable<SiteCheck["report"]> }) {
  return (
    <>
      <p className="muted">
        {`${many(found.pages.length, "page")} read. `}
        {found.more && "The site has more pages than one check reads. "}
        {found.problems.length
          ? "These are facts from the pages, not a prediction of your place in Google."
          : "None of the problems this check looks for."}
      </p>
      {levels.map(([level, name]) => {
        const list = found.problems.filter((p) => p.level === level);
        return (
          !!list.length && (
            <section key={level} className="seo-level">
              <h3>
                {name} <span className="muted">{list.length}</span>
              </h3>
              {list.map((p) => (
                <details key={p.id} className="pane">
                  <summary>
                    <i className={`dot ${level}`} />
                    <b>{p.title}</b>
                    <span className="muted">
                      {many(p.count, p.id === "broken" ? "link" : "page")}
                    </span>
                  </summary>
                  <p>{p.why}</p>
                  <p>
                    <b>What to do:</b> {p.fix}
                  </p>
                  <ul>
                    {p.pages.map((x, n) => (
                      <li key={n}>
                        <bdi dir="ltr">{short(x.url)}</bdi>
                        {x.detail && (
                          <span className="muted" dir={direction(x.detail)}>
                            {x.detail}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </section>
          )
        );
      })}
    </>
  );
}

const from = (s: SkillSource | null) =>
  s ? [s.author, s.license].filter(Boolean).join(", ") : "The Hive";

function Library({
  projects,
  job,
  navigate,
  onStart,
}: {
  projects: Project[];
  job: Job;
  navigate: Navigate;
  onStart: (runId: string) => void;
}) {
  const [skills, setSkills] = useState<Skill[] | null>(null),
    [agents, setAgents] = useState<Agent[] | null>(null),
    [checks, setChecks] = useState<SiteCheck[]>([]),
    [sites, setSites] = useState<string[]>([]),
    [accounts, setAccounts] = useState<AdsAccount[]>([]),
    [selected, setSelected] = useState(job.skillId),
    [adding, setAdding] = useState(false),
    [search, setSearch] = useState(""),
    [error, setError] = useState("");
  const load = async () => {
    const [list, all, done] = await Promise.all([
      call<Skill[]>("skills.list"),
      call<Agent[]>("agents.list", { rescan: false }),
      call<SiteCheck[]>("checks.list"),
    ]);
    setSkills(list);
    setAgents(all.filter((a) => a.state === "connected"));
    setChecks(done.filter((x) => x.status === "COMPLETED"));
  };
  useEffect(() => {
    void load().catch((e) => setError(errorMessage(e)));
    // The skills work without it, so a problem here shows on its own tab.
    void call<SearchStatus>("search.status")
      .then(async (x) => {
        if (x.state === "connected")
          setSites(await call<string[]>("search.sites"));
      })
      .catch(() => {});
    void call<SearchStatus>("ads.status")
      .then(async (x) => {
        if (x.state === "connected")
          setAccounts(await call<AdsAccount[]>("ads.accounts"));
      })
      .catch(() => {});
  }, []);
  if (!skills || !agents)
    return error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : null;
  const wanted = search.trim().toLowerCase();
  const shown = skills.filter((s) =>
    `${s.name} ${s.what} ${s.category} ${from(s.source)}`
      .toLowerCase()
      .includes(wanted),
  );
  const skill = skills.find((s) => s.id === selected) ?? skills[0]!;
  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="split">
        <section className="seo-library pane" aria-label="Skill library">
          <div className="seo-find">
            <input
              className="field"
              type="search"
              aria-label="Search skills"
              placeholder={`Search ${skills.length} skills`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              className="btn"
              aria-pressed={adding}
              onClick={() => setAdding(true)}
            >
              Add from GitHub
            </button>
          </div>
          <div className="rows">
            {[...new Set(shown.map((s) => s.category))].map((category) => (
              <section key={category} aria-label={category}>
                <h3>{category}</h3>
                {shown
                  .filter((s) => s.category === category)
                  .map((s) => (
                    <button
                      key={s.id}
                      aria-pressed={!adding && s.id === skill.id}
                      onClick={() => {
                        setSelected(s.id);
                        setAdding(false);
                      }}
                    >
                      <b dir={direction(s.name)}>{s.name}</b>
                      <span dir={direction(s.what)}>{s.what}</span>
                    </button>
                  ))}
              </section>
            ))}
            {!shown.length && (
              <p className="nothing muted">No skill has these words.</p>
            )}
          </div>
        </section>
        {adding ? (
          <Add
            onClose={() => setAdding(false)}
            onAdded={(s) => {
              setSelected(s.id);
              setAdding(false);
              setSearch("");
              void load().catch((e) => setError(errorMessage(e)));
            }}
          />
        ) : (
          <Use
            key={skill.id}
            skill={skill}
            agents={agents}
            checks={checks}
            checkId={skill.id === job.skillId ? job.checkId : ""}
            sites={sites}
            search={skill.id === job.skillId ? job.search : undefined}
            accounts={accounts}
            ads={skill.id === job.skillId ? job.ads : undefined}
            projects={projects}
            navigate={navigate}
            onStart={onStart}
            onRemoved={() =>
              void load().catch((e) => setError(errorMessage(e)))
            }
          />
        )}
      </div>
    </>
  );
}

function Use({
  skill,
  agents,
  checks,
  checkId: given,
  sites,
  search,
  accounts,
  ads,
  projects,
  navigate,
  onStart,
  onRemoved,
}: {
  skill: Skill;
  agents: Agent[];
  checks: SiteCheck[];
  checkId: string;
  sites: string[];
  search: SearchChoice | undefined;
  accounts: AdsAccount[];
  ads: AdsChoice | undefined;
  projects: Project[];
  navigate: Navigate;
  onStart: (runId: string) => void;
  onRemoved: () => void;
}) {
  const fixes = skill.id === "fix-check",
    reads = skill.id === "search-results",
    readsAds = skill.id === "ads-results";
  const [request, setRequest] = useState(skill.ask),
    [url, setUrl] = useState(""),
    [checkId, setCheckId] = useState(
      given || (fixes ? (checks[0]?.id ?? "") : ""),
    ),
    [picked, setPicked] = useState<string | null>(search?.site ?? null),
    [pickedAccount, setPickedAccount] = useState<string | null>(
      ads?.account ?? null,
    ),
    [project, setProject] = useState(""),
    [mayEdit, setMayEdit] = useState(false),
    [agentId, setAgentId] = useState(agents[0]?.id ?? ""),
    [choices, setChoices] = useState(savedChoices),
    [starting, setStarting] = useState(false),
    [removing, setRemoving] = useState(false),
    [error, setError] = useState("");
  // The one skill that is about these results starts with a site.
  const site = picked ?? (reads ? (sites[0] ?? "") : ""),
    days = search?.days ?? 28,
    siteList = [...new Set([...(search ? [search.site] : []), ...sites])];
  const account = pickedAccount ?? (readsAds ? (accounts[0]?.id ?? "") : ""),
    adsDays = ads?.days ?? 28,
    accountList = [
      ...new Set([...(ads ? [ads.account] : []), ...accounts.map((a) => a.id)]),
    ];
  const p = projects.find((x) => x.id === project);
  const pick = offered(agents, {
    agentId,
    model: choices[agentId]?.model ?? "",
    effort: choices[agentId]?.effort ?? "",
  });
  // The library's first words are only a start. Alone they ask for nothing.
  const unfinished =
    !request.trim() ||
    (/\s$/.test(skill.ask) && request.trim() === skill.ask.trim());
  async function start() {
    if (starting) return;
    setStarting(true);
    setError("");
    try {
      const run = await call<Run>("skills.start", {
        skillId: skill.id,
        projectId: project || null,
        agentId,
        request: request.trim(),
        url: (skill.url && url.trim()) || null,
        checkId: checkId || null,
        search: site ? { site, days } : null,
        ads: account ? { account, days: adsDays } : null,
        access: mayEdit && p?.git ? "edit" : "read",
        model: pick.model || null,
        effort: pick.effort || null,
      });
      onStart(run.id);
    } catch (e) {
      setError(errorMessage(e));
      setStarting(false);
    }
  }
  return (
    <section className="run-detail seo-use" aria-label={skill.name}>
      <div className="render-head">
        <h2 dir={direction(skill.name)}>{skill.name}</h2>
        {skill.added && (
          <button className="btn quiet" onClick={() => setRemoving(true)}>
            Remove
          </button>
        )}
      </div>
      {removing && (
        <div className="confirm-inline">
          <span>Remove this skill from your library?</span>
          <button
            className="btn danger"
            onClick={() =>
              void call("skills.remove", { skillId: skill.id })
                .then(onRemoved)
                .catch((e) => setError(errorMessage(e)))
            }
          >
            Remove
          </button>
          <button className="btn" onClick={() => setRemoving(false)}>
            Keep
          </button>
        </div>
      )}
      <p className="seo-what" dir={direction(skill.what)}>
        {skill.what}
      </p>
      {!agents.length ? (
        <div className="task-none">
          <p>An agent does the work. None is connected yet.</p>
          <button className="btn" onClick={() => navigate("Agent Manager")}>
            Open Agent Manager
          </button>
        </div>
      ) : (
        <form
          className="task-form pane"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <div className="task-text">
            <label htmlFor="seo-request">What do you need?</label>
            <div className="task-box">
              <textarea
                id="seo-request"
                className="field"
                dir={direction(request)}
                maxLength={20000}
                value={request}
                onChange={(e) => setRequest(e.target.value)}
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
                  setRequest((old) =>
                    old.trim() ? `${old.trimEnd()} ${text}` : text,
                  )
                }
              />
            </div>
          </div>
          {skill.url && (
            <label className="grow">
              Page to read, if there is one
              <input
                className="field"
                dir="ltr"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={2000}
                placeholder="example.com/page"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
          )}
          {skill.check && !!checks.length && (
            <label>
              Site check
              <select
                value={checkId}
                onChange={(e) => setCheckId(e.target.value)}
              >
                {!fixes && <option value="">None</option>}
                {checks.map((x) => (
                  <option key={x.id} value={x.id}>
                    {`${short(x.url)}, ${when(x.created_at)}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {skill.search && !!siteList.length && (
            <label>
              {`Search Console, ${days} days`}
              <select value={site} onChange={(e) => setPicked(e.target.value)}>
                {!reads && <option value="">None</option>}
                {siteList.map((x) => (
                  <option key={x} value={x}>
                    {siteName(x)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {skill.ads && !!accountList.length && (
            <label>
              {`Google Ads, ${adsDays} days`}
              <select
                value={account}
                onChange={(e) => setPickedAccount(e.target.value)}
              >
                {!readsAds && <option value="">None</option>}
                {accountList.map((x) => {
                  const found = accounts.find((a) => a.id === x);
                  return (
                    <option key={x} value={x}>
                      {found
                        ? adsAccountLabel(found)
                        : adsAccountLabel({
                            id: x,
                            name: "",
                            currency: "",
                            zone: "",
                            manager: null,
                          })}
                    </option>
                  );
                })}
              </select>
            </label>
          )}
          <label>
            Project
            <select
              value={project}
              onChange={(e) => {
                setProject(e.target.value);
                setMayEdit(false);
              }}
            >
              <option value="">No project</option>
              {projects.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <AgentPicker
            agents={agents}
            value={pick}
            onChange={(next) => {
              if (next.agentId === agentId) {
                const all = {
                  ...choices,
                  [agentId]: { model: next.model, effort: next.effort },
                };
                setChoices(all);
                try {
                  localStorage.setItem("the-hive.models", JSON.stringify(all));
                } catch {}
              } else setAgentId(next.agentId);
            }}
          />
          <div className="task-copy">
            {p?.git ? (
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={mayEdit}
                  onChange={(e) => setMayEdit(e.target.checked)}
                />
                May change files, in a separate copy that you review
              </label>
            ) : (
              <p className="muted">
                {p
                  ? "To allow file changes, the project needs a Git repository."
                  : fixes
                    ? "Choose the project of this site to let the agent change its files. Without one it writes the changes for you."
                    : "Choose a project if the agent should read the files of the site."}
              </p>
            )}
          </div>
          {site && (
            <p className="muted search-note">
              {`The searches and pages of this site go to ${agents.find((a) => a.id === agentId)?.name ?? "the agent"}, under your own account with it.`}
            </p>
          )}
          {account && (
            <p className="muted search-note">
              {`The campaigns, searches and spending of this account go to ${agents.find((a) => a.id === agentId)?.name ?? "the agent"}, under your own account with it.`}
            </p>
          )}
          {reads && !siteList.length && (
            <p className="muted">Connect Search Console first.</p>
          )}
          {readsAds && !accountList.length && (
            <p className="muted">Connect Google Ads first.</p>
          )}
          {fixes && !checks.length && (
            <p className="muted">Check a site first.</p>
          )}
          <button
            className="btn primary"
            disabled={
              starting ||
              unfinished ||
              (fixes && !checkId) ||
              (reads && !site) ||
              (readsAds && !account)
            }
          >
            {starting ? "Starting" : "Start"}
          </button>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </form>
      )}
      <Text skill={skill} />
    </section>
  );
}

/** Where a skill comes from, and all of its text. */
function Text({ skill }: { skill: Skill }) {
  const [open, setOpen] = useState(false),
    [full, setFull] = useState<{ text: string; license: string | null }>(),
    [error, setError] = useState("");
  useEffect(() => {
    if (!open || full) return;
    void call<{ text: string; license: string | null }>("skills.read", {
      skillId: skill.id,
    })
      .then(setFull)
      .catch((e) => setError(errorMessage(e)));
  }, [open, full, skill.id]);
  return (
    <details
      className="pane seo-text"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <b>Read this skill</b>
        <span className="muted">
          {skill.added ? "Added by you, from " : "By "}
          <bdi>{from(skill.source)}</bdi>
        </span>
      </summary>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {skill.source && <Where source={skill.source} />}
      {full && (
        <pre className="run-log" tabIndex={0} aria-label="Text of the skill">
          <Words text={full.text} />
        </pre>
      )}
      {full?.license && (
        <pre className="run-log" tabIndex={0} aria-label="License">
          {full.license}
        </pre>
      )}
    </details>
  );
}
const Where = ({ source: s }: { source: SkillSource }) => (
  <dl className="seo-where">
    <dt>Repository</dt>
    <dd>
      <code>github.com/{s.repo}</code>
    </dd>
    <dt>File</dt>
    <dd>
      <code>{s.path}</code>
    </dd>
    <dt>Version</dt>
    <dd>
      <code>{s.commit.slice(0, 12)}</code>
    </dd>
    <dt>License</dt>
    <dd>{s.license ?? "None that GitHub knows"}</dd>
  </dl>
);

function Add({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (skill: Skill) => void;
}) {
  const [link, setLink] = useState(""),
    [found, setFound] = useState<FoundSkills | null>(null),
    [preview, setPreview] = useState<SkillPreview | null>(null),
    [working, setWorking] = useState(false),
    [error, setError] = useState("");
  async function act(work: () => Promise<unknown>) {
    if (working) return;
    setWorking(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    }
    setWorking(false);
  }
  const look = (place: FoundSkills, path: string) =>
    act(async () =>
      setPreview(
        await call<SkillPreview>("skills.preview", {
          repo: place.repo,
          commit: place.commit,
          license: place.license,
          path,
        }),
      ),
    );
  return (
    <section className="run-detail" aria-label="Add a skill">
      <div className="render-head">
        <h2>Add a skill from GitHub</h2>
        <button className="btn quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
      <form
        className="task-form pane seo-form"
        onSubmit={(e) => {
          e.preventDefault();
          setFound(null);
          setPreview(null);
          void act(async () =>
            setFound(await call<FoundSkills>("skills.find", { link })),
          );
        }}
      >
        <label className="grow">
          Link to the repository
          <input
            className="field"
            dir="ltr"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={500}
            placeholder="https://github.com/owner/name"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            required
          />
        </label>
        <button className="btn primary" disabled={working || !link.trim()}>
          Find skills
        </button>
        <p className="muted">
          The Hive takes only the text of a skill, never its programs. You read
          it before it is added.
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </form>
      {working && (
        <p className="image-wait" role="status">
          <i className="dot busy" />
          Asking GitHub
        </p>
      )}
      {preview ? (
        <>
          <div className="render-head">
            <h3 dir={direction(preview.name)}>{preview.name}</h3>
            <div className="actions">
              <button
                className="btn"
                disabled={working}
                onClick={() => setPreview(null)}
              >
                Back to the list
              </button>
              <button
                className="btn primary"
                disabled={working}
                onClick={() =>
                  void act(async () =>
                    onAdded(
                      await call<Skill>("skills.add", { token: preview.token }),
                    ),
                  )
                }
              >
                Add to my library
              </button>
            </div>
          </div>
          {preview.what && (
            <p className="muted" dir={direction(preview.what)}>
              {preview.what}
            </p>
          )}
          <div className="seo-notes pane">
            <p>
              Someone outside The Hive wrote this, and nobody here has checked
              it. An agent will follow it, so read it first.
            </p>
            {!!preview.notes.length && (
              <ul>
                {preview.notes.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </div>
          <Where source={preview.source} />
          <pre className="run-log" tabIndex={0} aria-label="Text of the skill">
            <Words text={preview.text} />
          </pre>
        </>
      ) : (
        found && (
          <>
            <p className="muted">
              {found.skills.length
                ? `${many(found.skills.length, "skill")} in ${found.repo}. Pick one to read it.`
                : `No skill in ${found.repo}. A skill is a file with the name SKILL.md.`}
              {found.more && " There are more. Link to a folder to see them."}
            </p>
            {!!found.skills.length && (
              <div className="rows pane seo-found">
                {found.skills.map((x) => (
                  <button
                    key={x.path}
                    disabled={working}
                    onClick={() => void look(found, x.path)}
                  >
                    <b>{x.name}</b>
                    <span dir="ltr">{x.path}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )
      )}
    </section>
  );
}

function Results({
  first,
  navigate,
  onSkills,
}: {
  first: string;
  navigate: Navigate;
  onSkills: () => void;
}) {
  const [runs, setRuns] = useState<Run[] | null>(null),
    [agents, setAgents] = useState<Agent[]>([]),
    [selected, setSelected] = useState(first),
    [full, setFull] = useState<Run | null>(null),
    [copied, setCopied] = useState(false),
    [error, setError] = useState("");
  const run = runs?.find((r) => r.id === selected) ?? runs?.[0];
  const load = async () => {
    try {
      setRuns((await call<Run[]>("runs.list")).filter((r) => r.skill_name));
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  usePoll(load, 1000);
  useEffect(() => {
    void call<Agent[]>("agents.list", { rescan: false })
      .then(setAgents)
      .catch(() => {});
  }, []);
  const done = run && !busy(run) ? run.id : "";
  useEffect(() => {
    setCopied(false);
    if (!done) return;
    let on = true;
    void call<Run>("skills.result", { runId: done })
      .then((x) => on && setFull(x))
      .catch((e) => on && setError(errorMessage(e)));
    return () => {
      on = false;
    };
  }, [done]);
  const act = (work: () => Promise<unknown>) => {
    setError("");
    void work().catch((e) => setError(errorMessage(e)));
  };
  if (!runs)
    return error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : null;
  if (!run)
    return (
      <Stage scene="SEO">
        <h2>No results yet</h2>
        <p>What your agents write with a skill is kept here.</p>
        <button className="btn" onClick={onSkills}>
          Open the skills
        </button>
      </Stage>
    );
  const answer = full?.id === run.id ? full.summary : null;
  const agent = agents.find((a) => a.id === run.agent_id)?.name ?? run.agent_id;
  return (
    <div className="split">
      <div className="rows pane" aria-label="Results">
        {runs.map((r) => (
          <button
            key={r.id}
            aria-pressed={r.id === run.id}
            onClick={() => setSelected(r.id)}
          >
            <i
              className={`dot ${busy(r) ? "busy" : r.status === "COMPLETED" ? "good" : r.status === "FAILED" ? "bad" : ""}`}
            />
            <b dir={direction(r.command.split("\n")[0]!)}>
              {r.command.split("\n")[0]}
            </b>
            <time dateTime={r.created_at}>{when(r.created_at)}</time>
            <span>{r.skill_name}</span>
          </button>
        ))}
      </div>
      <section className="run-detail" aria-label="Result">
        <div className="render-head">
          <h2>{run.skill_name}</h2>
          <div className="actions">
            {busy(run) ? (
              <button
                className="btn"
                onClick={() =>
                  act(async () => {
                    await call("runs.cancel", { runId: run.id });
                    await load();
                  })
                }
              >
                Stop
              </button>
            ) : (
              <>
                {answer && (
                  <button
                    className="btn primary"
                    onClick={() =>
                      act(async () => {
                        await navigator.clipboard.writeText(answer);
                        setCopied(true);
                      })
                    }
                  >
                    {copied ? "Copied" : "Copy answer"}
                  </button>
                )}
                {run.worktree_id && (
                  <button
                    className="btn"
                    onClick={() =>
                      navigate("Git and Diff", run.project_id, run.worktree_id!)
                    }
                  >
                    View changes
                  </button>
                )}
                <button
                  className="btn quiet"
                  onClick={() =>
                    act(async () => {
                      await call("runs.remove", { runId: run.id });
                      await load();
                    })
                  }
                >
                  Delete
                </button>
              </>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <p className="seo-words">
          <Words text={run.command} />
        </p>
        <p className="muted">
          <bdi>{agent}</bdi>, {when(run.created_at)}
        </p>
        {busy(run) && (
          <p className="image-wait" role="status">
            <i className="dot busy" />
            {run.status === "QUEUED"
              ? "Waiting for the work before it"
              : "The agent is working. You can leave this page."}
          </p>
        )}
        {run.status === "FAILED" && (
          <p className="error">{failures[run.failure ?? "other"]}</p>
        )}
        {run.status === "CANCELLED" && (
          <p className="muted">You stopped this work.</p>
        )}
        {run.status === "BLOCKED" && (
          <p className="error">
            The Hive was closed before this was ready. Start it again.
          </p>
        )}
        {answer && (
          <div className="seo-answer pane" tabIndex={0} aria-label="Answer">
            <Words text={answer} />
          </div>
        )}
      </section>
    </div>
  );
}

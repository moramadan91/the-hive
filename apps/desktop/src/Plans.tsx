import { direction } from "@the-hive/ui/words.ts";
import { Words } from "./Words";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  call,
  errorMessage,
  type Agent,
  type Plan,
  type PlanTask,
  type UsageCard,
} from "./api";
import { AgentPicker, efforts, offered, type Pick } from "./AgentPicker";
import { Mic } from "./Mic";
import { Stage } from "./Stage";
import type { Project } from "./types";
export const planStatus: Record<Plan["status"], string> = {
  PLANNING: "The lead is planning",
  WAITING_APPROVAL: "Needs your approval",
  RUNNING: "Running",
  PAUSED: "Paused",
  READY: "Result is ready",
  APPLIED: "Added to the project",
  COMPLETED: "Done",
  FAILED: "Planning failed",
  CANCELLED: "Cancelled",
};
/** These wait for the person. */
export const needsYou = (plan: Plan) =>
  ["WAITING_APPROVAL", "PAUSED", "READY"].includes(plan.status);
const taskStatus: Record<PlanTask["status"], string> = {
  WAITING: "Waiting",
  RUNNING: "Working",
  REVIEWING: "In review",
  DONE: "Done",
  FAILED: "Failed",
  SKIPPED: "Left out",
};
const planDot = (s: Plan["status"]) =>
  s === "RUNNING" || s === "PLANNING"
    ? "busy"
    : s === "APPLIED" || s === "COMPLETED" || s === "READY"
      ? "good"
      : s === "FAILED"
        ? "bad"
        : "";
const taskDot = (s: PlanTask["status"]) =>
  s === "RUNNING" || s === "REVIEWING"
    ? "busy"
    : s === "DONE"
      ? "good"
      : s === "FAILED"
        ? "bad"
        : "";
const title = (goal: string) => goal.split("\n")[0];
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** A choice that cannot run any more: full or reset times are the provider's. */
const isFull = (card?: UsageCard) =>
  !!card?.limits?.windows.some(
    (w) =>
      w.used_percent >= 100 &&
      (!w.resets_at || Date.parse(w.resets_at) > Date.now()),
  );
type Draft = {
  project: string;
  goal: string;
  lead: Pick;
  review: boolean;
  fallback: boolean;
  check: string;
};

export function Plans({
  projects,
  navigate,
  initialProject,
  initialGoal,
  initialPlan,
  onGoalUsed,
}: {
  projects: Project[];
  navigate: (area: string, projectId?: string, worktreeId?: string) => void;
  initialProject?: string;
  initialGoal?: string;
  initialPlan?: string;
  onGoalUsed: () => void;
}) {
  const [plans, setPlans] = useState<Plan[] | null>(null),
    [agents, setAgents] = useState<Agent[]>([]),
    [selected, setSelected] = useState(initialPlan || ""),
    [making, setMaking] = useState(!!initialGoal),
    [error, setError] = useState(""),
    [draft, setDraft] = useState<Draft>({
      project: initialProject || projects[0]?.id || "",
      goal: initialGoal || "",
      lead: { agentId: "", model: "", effort: "" },
      review: true,
      fallback: true,
      check: "",
    });
  const mounted = useRef(true);
  const connected = agents.filter((a) => a.state === "connected");
  async function refresh() {
    try {
      const [list, found] = await Promise.all([
        call<Plan[]>("plans.list"),
        call<Agent[]>("agents.list", { rescan: false }),
      ]);
      if (!mounted.current) return;
      setPlans(list);
      setAgents(found);
      setError("");
    } catch (e) {
      if (mounted.current) setError(errorMessage(e));
    }
  }
  useEffect(() => {
    mounted.current = true;
    let timer = 0;
    const poll = async () => {
      await refresh();
      if (mounted.current) timer = window.setTimeout(poll, 1000);
    };
    void poll();
    return () => {
      mounted.current = false;
      clearTimeout(timer);
    };
  }, []);
  // What needs the person opens first.
  useEffect(() => {
    if (making || !plans?.length || plans.some((p) => p.id === selected))
      return;
    setSelected((plans.find(needsYou) ?? plans[0]).id);
  }, [plans, making, selected]);
  if (!plans && !error) return <div className="area-page wide" />;
  const plan = making ? undefined : plans?.find((p) => p.id === selected);
  const form = (
    <NewPlan
      projects={projects}
      agents={connected}
      draft={draft}
      onDraft={setDraft}
      navigate={navigate}
      onMade={(made) => {
        setPlans((old) => [made, ...(old ?? [])]);
        setSelected(made.id);
        setMaking(false);
        setDraft((old) => ({ ...old, goal: "" }));
        onGoalUsed();
      }}
    />
  );
  return (
    <div className="area-page wide">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!plans?.length ? (
        <>
          {form}
          <Stage scene="Plans">
            <h2>No plans yet</h2>
            <p>
              Write a goal. The lead agent splits it into tasks, and nothing
              starts until you approve them.
            </p>
          </Stage>
        </>
      ) : (
        <div className="split">
          <div className="plan-list">
            <button
              className="btn"
              aria-pressed={making}
              onClick={() => setMaking(true)}
            >
              New plan
            </button>
            <div className="rows pane" aria-label="Plans">
              {plans.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={!making && p.id === selected}
                  onClick={() => {
                    setSelected(p.id);
                    setMaking(false);
                  }}
                >
                  <i className={`dot ${planDot(p.status)}`} />
                  <b dir={direction(title(p.goal))}>{title(p.goal)}</b>
                  <time>
                    {p.tasks.length
                      ? `${p.tasks.filter((t) => t.status === "DONE").length}/${p.tasks.filter((t) => t.status !== "SKIPPED").length}`
                      : ""}
                  </time>
                  <span>{planStatus[p.status]}</span>
                  <span>
                    {projects.find((x) => x.id === p.project_id)?.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
          {plan ? (
            <Detail
              key={`${plan.id}-${plan.status === "WAITING_APPROVAL"}`}
              plan={plan}
              agents={agents}
              navigate={navigate}
              onPlan={(next) =>
                setPlans(
                  (old) =>
                    old?.map((p) => (p.id === next.id ? next : p)) ?? null,
                )
              }
              onRemoved={() => {
                setPlans((old) => old?.filter((p) => p.id !== plan.id) ?? null);
              }}
              onAgain={() => {
                setDraft({
                  project: plan.project_id,
                  goal: plan.goal,
                  lead: {
                    agentId: plan.lead_agent,
                    model: plan.lead_model ?? "",
                    effort: plan.lead_effort ?? "",
                  },
                  review: plan.review,
                  fallback: plan.fallback,
                  check: plan.check_command ?? "",
                });
                setMaking(true);
              }}
            />
          ) : (
            <div>{form}</div>
          )}
        </div>
      )}
    </div>
  );
}

function NewPlan({
  projects,
  agents,
  draft,
  onDraft,
  navigate,
  onMade,
}: {
  projects: Project[];
  agents: Agent[];
  draft: Draft;
  onDraft: React.Dispatch<React.SetStateAction<Draft>>;
  navigate: (area: string) => void;
  onMade: (plan: Plan) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const set = (next: Partial<Draft>) => onDraft((old) => ({ ...old, ...next }));
  const project =
    projects.find((p) => p.id === draft.project) ??
    (projects[0] as Project | undefined);
  const lead = agents.some((a) => a.id === draft.lead.agentId)
    ? offered(agents, draft.lead)
    : { agentId: agents[0]?.id ?? "", model: "", effort: "" };
  async function make() {
    if (busy || !project) return;
    setBusy(true);
    setError("");
    try {
      onMade(
        await call<Plan>("plans.create", {
          projectId: project.id,
          goal: draft.goal,
          agentId: lead.agentId,
          model: lead.model || null,
          effort: lead.effort || null,
          review: draft.review,
          fallback: draft.fallback,
          checkCommand: draft.check.trim() || null,
        }),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="task-form pane"
      onSubmit={(e) => {
        e.preventDefault();
        void make();
      }}
    >
      {!project ? (
        <div className="task-none">
          <p>A plan needs a project.</p>
          <button
            type="button"
            className="btn"
            onClick={() => navigate("Projects")}
          >
            Add a project
          </button>
        </div>
      ) : !agents.length ? (
        <div className="task-none">
          <p>No agent is connected yet.</p>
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
            <label htmlFor="plan-goal">Goal</label>
            <div className="task-box">
              <textarea
                id="plan-goal"
                className="field"
                dir={direction(draft.goal)}
                maxLength={10000}
                value={draft.goal}
                onChange={(e) => set({ goal: e.target.value })}
                placeholder="Add a dark theme to the settings page, with tests"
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
                  onDraft((old) => ({
                    ...old,
                    goal: old.goal.trim()
                      ? `${old.goal.trimEnd()} ${text}`
                      : text,
                  }))
                }
              />
            </div>
          </div>
          <label>
            Project
            <select
              value={project.id}
              onChange={(e) => set({ project: e.target.value })}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <AgentPicker
            label="Lead"
            agents={agents}
            value={lead}
            onChange={(next) => set({ lead: next })}
          />
          <label className="grow">
            Check at the end (optional)
            <input
              className="field mono"
              value={draft.check}
              onChange={(e) => set({ check: e.target.value })}
              placeholder="npm test"
            />
          </label>
          <div className="task-copy">
            <label className="check-line">
              <input
                type="checkbox"
                checked={draft.review}
                onChange={(e) => set({ review: e.target.checked })}
              />
              Review every change
            </label>
            <label className="check-line">
              <input
                type="checkbox"
                checked={draft.fallback}
                onChange={(e) => set({ fallback: e.target.checked })}
              />
              Let another agent take over at a plan limit
            </label>
          </div>
          <button className="btn primary" disabled={busy || !draft.goal.trim()}>
            Make a plan
          </button>
          <p className="muted task-copy">
            {project.git
              ? "The lead only reads now. Work happens in separate copies made from your last commit, so changes you have not committed are not in them."
              : "This project has no Git repository, so a plan can read and answer but not change files."}
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </>
      )}
    </form>
  );
}

function Detail({
  plan,
  agents,
  navigate,
  onPlan,
  onRemoved,
  onAgain,
}: {
  plan: Plan;
  agents: Agent[];
  navigate: (area: string, projectId?: string, worktreeId?: string) => void;
  onPlan: (plan: Plan) => void;
  onRemoved: () => void;
  onAgain: () => void;
}) {
  const [picks, setPicks] = useState<Record<string, Pick>>({}),
    [left, setLeft] = useState<string[]>([]),
    [usage, setUsage] = useState<UsageCard[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [ask, setAsk] = useState<
      { branch: string; commit: string; files: number } | "cancel" | null
    >(null);
  const asking = plan.status === "WAITING_APPROVAL";
  const connected = agents.filter((a) => a.state === "connected");
  const name = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const choice = (id: string, model: string | null, effort: string | null) =>
    [
      name(id),
      model &&
        (agents.find((a) => a.id === id)?.models.find((m) => m.id === model)
          ?.name ??
          model),
      effort && `${efforts[effort] ?? effort} effort`,
    ]
      .filter(Boolean)
      .join(", ");
  useEffect(() => {
    if (asking)
      void call<UsageCard[]>("usage.list", { refresh: false })
        .then(setUsage)
        .catch(() => {});
  }, [asking]);
  const pick = (t: PlanTask): Pick =>
    picks[t.key] ?? {
      agentId: t.agent_id,
      model: t.model ?? "",
      effort: t.effort ?? "",
    };
  const chosen = plan.tasks.filter((t) => !left.includes(t.key));
  const failed = plan.tasks.filter((t) => t.status === "FAILED");
  const ended = ["APPLIED", "COMPLETED", "FAILED", "CANCELLED"].includes(
    plan.status,
  );
  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setAsk(null);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const send = (method: string, fields: Record<string, unknown> = {}) =>
    act(async () => {
      onPlan(await call<Plan>(method, { planId: plan.id, ...fields }));
      setAsk(null);
    });
  return (
    <section className="run-detail plan-detail" aria-label="Plan">
      <div className="run-summary">
        <h2>
          <Words text={plan.goal} />
        </h2>
        <p className="muted">
          {planStatus[plan.status]}. Lead:{" "}
          {choice(plan.lead_agent, plan.lead_model, plan.lead_effort)}
        </p>
        {plan.summary && (
          <p>
            <Words text={plan.summary} />
          </p>
        )}
        {plan.error && (
          <p className={plan.status === "FAILED" ? "error" : "muted"}>
            <Words text={plan.error} />
          </p>
        )}
        {plan.check_exit !== null && (
          <p className={plan.check_exit ? "error" : undefined}>
            <code>{plan.check_command}</code>{" "}
            {plan.check_exit
              ? `failed with exit code ${plan.check_exit}. Its log is in Task Queue.`
              : "passed."}
          </p>
        )}
        {plan.status === "PAUSED" && !!failed.length && (
          <p>
            {count(failed.length, "task")} failed. Try again or leave it out to
            go on. Unfinished changes stay in Git and Diff.
          </p>
        )}
      </div>
      {ask && ask !== "cancel" ? (
        <div className="confirm-inline" role="alert">
          <span>
            Merge {count(ask.files, "changed file")} into{" "}
            <code>{ask.branch}</code> in your project folder?
            {plan.check_exit ? " The check failed." : ""}
          </span>
          <button
            className="btn primary"
            disabled={busy}
            onClick={() =>
              void send("plans.apply", {
                branch: ask.branch,
                commit: ask.commit,
              })
            }
          >
            Add to my project
          </button>
          <button className="btn" onClick={() => setAsk(null)}>
            Not now
          </button>
        </div>
      ) : ask === "cancel" ? (
        <div className="confirm-inline" role="alert">
          <span>
            Cancel this plan? Running agents stop. Changes made so far stay in
            Git and Diff.
          </span>
          <button
            className="btn danger"
            disabled={busy}
            onClick={() => void send("plans.cancel")}
          >
            Cancel plan
          </button>
          <button className="btn" onClick={() => setAsk(null)}>
            Keep it
          </button>
        </div>
      ) : (
        <div className="actions">
          {asking && (
            <button
              className="btn primary"
              disabled={
                busy ||
                !chosen.length ||
                chosen.some(
                  (t) => !connected.some((a) => a.id === pick(t).agentId),
                )
              }
              onClick={() =>
                void send("plans.approve", {
                  tasks: chosen.map((t) => {
                    const p = offered(connected, pick(t));
                    return {
                      key: t.key,
                      agentId: p.agentId,
                      model: p.model || null,
                      effort: p.effort || null,
                    };
                  }),
                })
              }
            >
              Approve and start {count(chosen.length, "task")}
            </button>
          )}
          {plan.status === "PAUSED" && !failed.length && (
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => void send("plans.resume")}
            >
              Continue
            </button>
          )}
          {plan.status === "READY" && (
            <button
              className="btn primary"
              disabled={busy}
              onClick={() =>
                void act(async () =>
                  setAsk(await call("plans.review", { planId: plan.id })),
                )
              }
            >
              Add to my project
            </button>
          )}
          {plan.worktree_id && (
            <button
              className="btn"
              onClick={() =>
                navigate("Git and Diff", plan.project_id, plan.worktree_id!)
              }
            >
              View changes
            </button>
          )}
          {(plan.status === "FAILED" || plan.status === "CANCELLED") && (
            <button className="btn" onClick={onAgain}>
              Plan it again
            </button>
          )}
          {ended ? (
            <button
              className="btn quiet"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await call("plans.remove", { planId: plan.id });
                  onRemoved();
                })
              }
            >
              Delete
            </button>
          ) : (
            <button
              className="btn quiet"
              disabled={busy}
              onClick={() => setAsk("cancel")}
            >
              Cancel plan
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!!plan.tasks.length && (
        <ol className="plan-tasks">
          {plan.tasks.map((t) => {
            const p = pick(t);
            const out = asking && left.includes(t.key);
            const after = plan.tasks
              .filter((o) => t.depends_on.includes(o.key))
              .map((o) => o.title);
            return (
              <li className="pane" key={t.key} data-out={out || undefined}>
                <div className="plan-task-head">
                  {asking ? (
                    <label className="check-line">
                      <input
                        type="checkbox"
                        checked={!out}
                        onChange={(e) =>
                          setLeft((old) =>
                            e.target.checked
                              ? old.filter((k) => k !== t.key)
                              : [...old, t.key],
                          )
                        }
                      />
                      <span dir={direction(t.title)}>{t.title}</span>
                    </label>
                  ) : (
                    <h3>
                      <i className={`dot ${taskDot(t.status)}`} />
                      <span dir={direction(t.title)}>{t.title}</span>
                    </h3>
                  )}
                  <span className="muted">
                    {asking
                      ? t.access === "edit"
                        ? "Changes files"
                        : "Only reads"
                      : `${taskStatus[t.status]}, ${choice(t.agent_id, t.model, t.effort)}`}
                  </span>
                </div>
                {!!after.length && (
                  <p className="muted">
                    After:{" "}
                    {after.map((x, i) => (
                      <Fragment key={i}>
                        {i > 0 && ", "}
                        <bdi>{x}</bdi>
                      </Fragment>
                    ))}
                  </p>
                )}
                {asking && !out && (
                  <div className="plan-picks">
                    <AgentPicker
                      agents={connected}
                      value={p}
                      onChange={(next) =>
                        setPicks((old) => ({ ...old, [t.key]: next }))
                      }
                    />
                    {isFull(usage.find((c) => c.agent_id === p.agentId)) && (
                      <p className="error">
                        {name(p.agentId)} has reached its plan limit.
                        {plan.fallback
                          ? " Another agent takes over if it stops."
                          : ""}
                      </p>
                    )}
                  </div>
                )}
                {t.note && (
                  <p className={t.status === "FAILED" ? "error" : ""}>
                    <Words text={t.note} />
                  </p>
                )}
                {t.summary && (
                  <p>
                    <Words text={t.summary} />
                  </p>
                )}
                <details>
                  <summary>Instructions</summary>
                  <p>
                    <Words text={t.instructions} />
                  </p>
                  {!!t.criteria.length && (
                    <>
                      <h4>It is done when</h4>
                      <ul dir={direction(t.criteria.join("\n"))}>
                        {t.criteria.map((c, i) => (
                          <li key={i} dir={direction(c)}>
                            {c}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {!!t.files.length && (
                    <>
                      <h4>Files</h4>
                      <p className="mono">{t.files.join("\n")}</p>
                    </>
                  )}
                </details>
                {["RUNNING", "PAUSED"].includes(plan.status) &&
                  (t.status === "FAILED" ||
                    (t.status === "WAITING" && plan.status === "PAUSED")) && (
                    <div className="actions">
                      {t.status === "FAILED" && (
                        <button
                          className="btn"
                          disabled={busy}
                          onClick={() =>
                            void send("plans.retry", { key: t.key })
                          }
                        >
                          Try again
                        </button>
                      )}
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() => void send("plans.skip", { key: t.key })}
                      >
                        Leave out
                      </button>
                    </div>
                  )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

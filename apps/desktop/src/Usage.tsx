import { useEffect, useState } from "react";
import { call, errorMessage, type UsageCard } from "./api";
import { Stage } from "./Stage";
const when = (iso: string) =>
  new Date(iso).toLocaleString("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
function windowName(minutes: number | null, label: string | null) {
  if (label) return label;
  if (!minutes) return "Plan limit";
  if (minutes === 10080) return "Weekly limit";
  if (minutes % 1440 === 0) return `${minutes / 1440}-day limit`;
  if (minutes % 60 === 0) return `${minutes / 60}-hour limit`;
  return `${minutes}-minute limit`;
}
const number = (n: number) => n.toLocaleString("en");
export function Usage({ navigate }: { navigate: (area: string) => void }) {
  const [cards, setCards] = useState<UsageCard[] | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  async function load(refresh: boolean) {
    setBusy(true);
    try {
      setCards(await call<UsageCard[]>("usage.list", { refresh }));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => void load(false), []);
  if (cards && !cards.length)
    return (
      <Stage scene="Usage">
        <h2>No agent is connected yet</h2>
        <p>
          Each connected agent gets a card with its plan limits and its work.
        </p>
        <button
          className="btn primary"
          onClick={() => navigate("Agent Manager")}
        >
          Open Agent Manager
        </button>
      </Stage>
    );
  return (
    <div className="area-page usage-page">
      <div className="page-tools">
        <p className="muted">
          Limits come from each provider's own program. The Hive counts only the
          work it started. Nothing here is an estimate.
        </p>
        <button className="btn" disabled={busy} onClick={() => void load(true)}>
          {busy ? "Reading" : "Refresh"}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="usage-cards" aria-busy={busy}>
        {!cards && !error && <p role="status">Reading the limits.</p>}
        {cards?.map((card) => (
          <section className="usage-card pane" key={card.agent_id}>
            <header>
              <h2>{card.name}</h2>
              {card.limits?.plan && (
                <span className="muted">Plan: {card.limits.plan}</span>
              )}
            </header>
            {card.limits?.windows.map((w, i) => {
              // The number is from before the reset, so it says nothing now.
              const over =
                !!w.resets_at && Date.parse(w.resets_at) < Date.now();
              const name = windowName(w.minutes, w.label);
              return (
                <div className="limit" key={i}>
                  <span>{name}</span>
                  <b>
                    {over
                      ? "Reset since"
                      : `${Math.round(w.used_percent)}% used`}
                  </b>
                  {!over && (
                    <meter
                      min={0}
                      max={100}
                      high={90}
                      value={w.used_percent}
                      aria-label={`${name}, percent used`}
                    />
                  )}
                  {w.resets_at && !over && (
                    <small>Resets {when(w.resets_at)}</small>
                  )}
                </div>
              );
            })}
            {!card.limits?.windows.length && (
              <p className="muted">
                {card.can_read
                  ? card.error
                    ? "The program did not report its limits. Check that it is signed in, then press Refresh."
                    : "The program reports no limits for this plan."
                  : card.agent_id === "claude"
                    ? "Claude Code reports its limits only while it works. They show up here after a task that includes them."
                    : `${card.name} has no documented way to report its limits.`}
              </p>
            )}
            {!!card.limits?.windows.length && card.checked_at && (
              <p className="muted">
                {card.error
                  ? "Could not read new numbers. These are from "
                  : "Read "}
                {when(card.checked_at)}
                {card.source ? `. Source: ${card.source}` : ""}
              </p>
            )}
            <table>
              <caption>Counted by The Hive</caption>
              <thead>
                <tr>
                  <th scope="col">Period</th>
                  <th scope="col">Tasks</th>
                  <th scope="col">Tokens in</th>
                  <th scope="col">Tokens out</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Today", card.counted.today],
                    ["7 days", card.counted.week],
                    ["30 days", card.counted.month],
                  ] as const
                ).map(([name, c]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{number(c.tasks)}</td>
                    <td>{number(c.input_tokens)}</td>
                    <td>{number(c.output_tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}

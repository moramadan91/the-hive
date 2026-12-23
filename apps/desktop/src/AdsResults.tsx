import { direction } from "@the-hive/ui/words.ts";
import { useEffect, useState } from "react";
import {
  call,
  connectAds,
  errorMessage,
  type AdsAccount,
  type AdsReport,
} from "./api";
import {
  Connection,
  Line,
  PERIODS,
  SHOWN,
  Tile,
  change,
  count,
  date,
  tone,
} from "./SearchResults";
import { Stage } from "./Stage";

export type AdsChoice = { account: string; days: number };

/** An account id as people write it: 123-456-7890. */
const accountId = (id: string) => {
  const digits = id.replace(/\D/g, "");
  return digits.length === 10
    ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
    : id;
};
/** An account the way a person picks it: its name and its number. */
export const adsAccountLabel = (a: AdsAccount) =>
  a.name ? `${a.name} (${accountId(a.id)})` : accountId(a.id);
const conversions = (n: number) =>
  n.toLocaleString("en", { maximumFractionDigits: 1 });
/** Money in the account currency, or a plain number if that cannot be named. */
function moneyIn(currency: string) {
  try {
    const format = new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    });
    return (n: number) => format.format(n);
  } catch {
    return (n: number) =>
      n.toLocaleString("en", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  }
}
const costPerConversion = (cost: number, countOf: number) =>
  countOf ? cost / countOf : null;

export function AdsResults({
  onWork,
}: {
  onWork: (choice: AdsChoice) => void;
}) {
  return (
    <Connection
      method="ads"
      connect={connectAds}
      heading="See what your ads bring"
      text="Connect Google Ads to see where the money goes, what comes back, and which searches bring nothing. The Hive only reads, although Google's page names more rights, because Google has no read-only permission for Ads. The numbers come straight to this computer."
      waitingText="Choose your Google account and allow The Hive to use Google Ads. This page continues by itself."
      unavailableText="This version of The Hive cannot connect to Google Ads yet."
      note="This part is new. Google has not checked it yet, so it shows a warning first, and only the first 100 people can connect. Google also asks for a passkey. A new passkey may work only after some days."
    >
      {({ disconnect, ended }) => (
        <Connected onWork={onWork} onDisconnect={disconnect} onEnded={ended} />
      )}
    </Connection>
  );
}

function Connected({
  onWork,
  onDisconnect,
  onEnded,
}: {
  onWork: (choice: AdsChoice) => void;
  onDisconnect: () => Promise<void>;
  onEnded: () => Promise<void>;
}) {
  const [accounts, setAccounts] = useState<AdsAccount[] | null>(null),
    [account, setAccount] = useState(""),
    [days, setDays] = useState(28),
    [report, setReport] = useState<AdsReport | null>(null),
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
    if (!accounts)
      void call<AdsAccount[]>("ads.accounts")
        .then((list) => {
          if (!on) return;
          setAccounts(list);
          const last = localStorage.getItem("the-hive.ads-account");
          setAccount(list.find((x) => x.id === last)?.id ?? list[0]?.id ?? "");
        })
        .catch((e) => on && failed(e));
    else if (account)
      void call<AdsReport>("ads.report", { account, days })
        .then((x) => on && setReport(x))
        .catch((e) => on && failed(e));
    return () => {
      on = false;
    };
  }, [accounts, account, days, again]);
  const ready =
    report?.account.id === account && report.days === days ? report : null;
  return (
    <>
      <div className="task-form pane seo-form search-tools">
        <label className="grow">
          Google Ads account
          <select
            value={account}
            disabled={!accounts?.length}
            onChange={(e) => {
              setAccount(e.target.value);
              try {
                localStorage.setItem("the-hive.ads-account", e.target.value);
              } catch {}
            }}
          >
            {accounts?.map((x) => (
              <option key={x.id} value={x.id}>
                {adsAccountLabel(x)}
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
          onClick={() => onWork({ account, days })}
        >
          Work on it with an agent
        </button>
        <button className="btn quiet" onClick={() => setLeaving(true)}>
          Disconnect
        </button>
        {leaving && (
          <div className="confirm-inline">
            <span>Disconnect Google Ads from this computer?</span>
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
      {accounts && !accounts.length ? (
        <Stage scene="SEO">
          <h2>No Google Ads account here</h2>
          <p>
            This Google account has no active Google Ads account. Disconnect and
            choose another one.
          </p>
        </Stage>
      ) : ready ? (
        <Report key={`${account} ${days}`} report={ready} />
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

function Report({ report: r }: { report: AdsReport }) {
  const [by, setBy] = useState<"campaigns" | "searches">("campaigns"),
    [search, setSearch] = useState("");
  const money = moneyIn(r.account.currency);
  const wanted = search.trim().toLowerCase();
  const campaigns = r.campaigns.filter((x) =>
    x.name.toLowerCase().includes(wanted),
  );
  const searches = r.searches.filter((x) =>
    x.key.toLowerCase().includes(wanted),
  );
  const found = by === "campaigns" ? campaigns : searches;
  const each = costPerConversion(r.now.cost, r.now.conversions),
    eachBefore = costPerConversion(r.before.cost, r.before.conversions);
  const nothing = !r.now.impressions && !r.now.cost;
  return (
    <div className="search-report">
      <p className="muted">
        {`${date(r.from)} to ${date(r.to)}, next to the ${r.days} days before. Conversions can still arrive for the newest days.`}
      </p>
      <dl className="search-totals">
        <Tile
          name="Spent"
          value={money(r.now.cost)}
          note={change(r.now.cost, r.before.cost, money)}
          tone=""
        />
        <Tile
          name="Clicks"
          value={count(r.now.clicks)}
          note={change(r.now.clicks, r.before.clicks)}
          tone={tone(r.now.clicks, r.before.clicks)}
        />
        <Tile
          name="Conversions"
          value={conversions(r.now.conversions)}
          note={change(r.now.conversions, r.before.conversions, conversions)}
          tone={tone(r.now.conversions, r.before.conversions)}
        />
        <Tile
          name="Cost per conversion"
          value={each === null ? "None" : money(each)}
          note={
            eachBefore === null
              ? "None before"
              : `Was ${money(eachBefore)}. Lower is better`
          }
          tone={
            each === null || eachBefore === null ? "" : tone(eachBefore, each)
          }
        />
      </dl>
      {r.now.cost > 0 && !r.now.conversions && (
        <p>
          No conversions were counted. Check in Google Ads that counting is set
          up before you judge a campaign.
        </p>
      )}
      {nothing ? (
        <p>No ads were shown in this period.</p>
      ) : (
        <>
          <div className="search-charts">
            <Line name="Spent" days={r.by_day} of="cost" format={money} />
            <Line
              name="Conversions"
              days={r.by_day}
              of="conversions"
              format={conversions}
            />
          </div>
          <div className="search-list-tools">
            <fieldset className="segmented">
              <legend className="sr-only">Show</legend>
              {(["campaigns", "searches"] as const).map((x) => (
                <label key={x}>
                  <input
                    type="radio"
                    name="ads-by"
                    checked={by === x}
                    onChange={() => setBy(x)}
                  />
                  {x === "campaigns" ? "Campaigns" : "Searches"}
                </label>
              ))}
            </fieldset>
            <input
              className="field"
              type="search"
              dir="auto"
              aria-label={
                by === "campaigns" ? "Find a campaign" : "Find a search"
              }
              placeholder={
                by === "campaigns" ? "Find a campaign" : "Find a search"
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {by === "campaigns" ? (
            <Campaigns rows={campaigns.slice(0, SHOWN)} money={money} />
          ) : (
            <Searches rows={searches.slice(0, SHOWN)} money={money} />
          )}
          <p className="muted">
            {found.length > SHOWN
              ? `The first ${SHOWN} of ${count(found.length)}. `
              : ""}
            {by === "searches" &&
              "Google leaves out rare searches, so these do not add up to the totals."}
          </p>
        </>
      )}
    </div>
  );
}

function Campaigns({
  rows,
  money,
}: {
  rows: AdsReport["campaigns"];
  money: (n: number) => string;
}) {
  if (!rows.length) return <p className="muted">Nothing found.</p>;
  return (
    <div className="pane search-table" tabIndex={0} role="group">
      <table>
        <thead>
          <tr>
            <th scope="col">Campaign</th>
            <th scope="col">Spent</th>
            <th scope="col">Before</th>
            <th scope="col">Clicks</th>
            <th scope="col">Conversions</th>
            <th scope="col">Cost per conversion</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => {
            const each = costPerConversion(x.cost, x.conversions);
            return (
              <tr key={x.id}>
                <th scope="row" title={x.name}>
                  <bdi dir={direction(x.name)}>{x.name}</bdi>
                  {x.status.toLowerCase() === "paused" && (
                    <span className="muted">, paused</span>
                  )}
                </th>
                <td>{money(x.cost)}</td>
                <td>{x.before ? money(x.before.cost) : "New"}</td>
                <td>{count(x.clicks)}</td>
                <td>{conversions(x.conversions)}</td>
                <td>{each === null ? "None" : money(each)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Searches({
  rows,
  money,
}: {
  rows: AdsReport["searches"];
  money: (n: number) => string;
}) {
  if (!rows.length) return <p className="muted">Nothing found.</p>;
  return (
    <div className="pane search-table" tabIndex={0} role="group">
      <table>
        <thead>
          <tr>
            <th scope="col">Search</th>
            <th scope="col">Spent</th>
            <th scope="col">Clicks</th>
            <th scope="col">Conversions</th>
            <th scope="col">Cost per conversion</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => {
            const each = costPerConversion(x.cost, x.conversions);
            return (
              <tr key={x.key}>
                <th scope="row" title={x.key}>
                  <bdi dir={direction(x.key)}>{x.key}</bdi>
                </th>
                <td>{money(x.cost)}</td>
                <td>{count(x.clicks)}</td>
                <td>{conversions(x.conversions)}</td>
                <td>{each === null ? "None" : money(each)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

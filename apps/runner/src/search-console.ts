import { fail } from "./common.ts";
import {
  GoogleSignIn,
  GOOGLE_CLIENT,
  type GoogleOptions,
  type GoogleStatus,
} from "./google.ts";

export { GOOGLE_CLIENT };
export type SearchStatus = GoogleStatus;
/** Reads results. It cannot change anything in Search Console. */
export const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export type Numbers = {
  clicks: number;
  impressions: number;
  /** Clicks for each impression, 0 to 1. */
  ctr: number;
  /** Null: not shown at all, so there is no place. */
  position: number | null;
};
export type SearchRow = Numbers & { key: string; before: Numbers | null };
export type SearchReport = {
  site: string;
  from: string;
  to: string;
  days: number;
  now: Numbers;
  before: Numbers;
  by_day: { date: string; clicks: number; impressions: number }[];
  queries: SearchRow[];
  pages: SearchRow[];
};
type Row = {
  keys?: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position?: number;
};
type Options = Omit<GoogleOptions, "scope" | "name">;

const ROWS = 1000;
const day = (d: Date) => d.toISOString().slice(0, 10);
const back = (date: string, n: number) =>
  day(new Date(Date.parse(date) - n * 86_400_000));
/** Google counts its days in Pacific time. */
const pacific = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
const numbers = (r: Row): Numbers => ({
  clicks: r.clicks,
  impressions: r.impressions,
  ctr: r.ctr,
  position: r.position ?? null,
});
/** The place of a period is the average over impressions, not over days. */
export function total(rows: Row[]): Numbers {
  const sum = (of: (r: Row) => number) => rows.reduce((n, r) => n + of(r), 0);
  const clicks = sum((r) => r.clicks),
    impressions = sum((r) => r.impressions);
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : 0,
    position: impressions
      ? sum((r) => (r.position ?? 0) * r.impressions) / impressions
      : null,
  };
}

export class SearchConsole extends GoogleSignIn {
  private readonly reports = new Map<
    string,
    { at: number; report: SearchReport }
  >();
  constructor(options: Options) {
    super({ ...options, scope: SCOPE, name: "Search Console" });
  }
  protected clearData() {
    this.reports.clear();
  }
  private async api(path: string, body?: unknown): Promise<any> {
    const token = await this.token();
    let response: Response;
    try {
      response = await this.fetch(`${this.google.api}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: `Bearer ${token}`,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw fail("NETWORK", "Could not reach Google");
    }
    if (response.status === 401) {
      this.dropAccess();
      throw fail("NETWORK", "Google did not accept the sign-in. Try again");
    }
    if (response.status === 403 || response.status === 404)
      throw fail(
        "NOT_FOUND",
        "This Google account cannot see the results of this site",
      );
    if (response.status === 429)
      throw fail(
        "LIMIT_REACHED",
        "Google answers a limited number of questions. Try again in a few minutes",
      );
    if (!response.ok)
      throw fail("NETWORK", "Google answered with an error. Try again later");
    return response.json().catch(() => {
      throw fail("NETWORK", "Google answered with an error. Try again later");
    });
  }
  /** The sites whose results this account may see. */
  async sites(): Promise<string[]> {
    const { siteEntry = [] } = await this.api("/sites");
    return (siteEntry as { siteUrl: string; permissionLevel: string }[])
      .filter(
        (x) =>
          x.permissionLevel !== "siteUnverifiedUser" &&
          /^(https?:\/\/|sc-domain:)/.test(x.siteUrl),
      )
      .map((x) => x.siteUrl)
      .sort();
  }
  private async rows(
    site: string,
    startDate: string,
    endDate: string,
    dimension: "date" | "query" | "page",
  ): Promise<Row[]> {
    const { rows = [] } = await this.api(
      `/sites/${encodeURIComponent(site)}/searchAnalytics/query`,
      { startDate, endDate, dimensions: [dimension], rowLimit: ROWS },
    );
    return rows;
  }
  /** One period and the same number of days before it. Kept in memory only. */
  async report(site: string, days: number): Promise<SearchReport> {
    const id = this.attempt,
      key = `${days} ${site}`,
      kept = this.reports.get(key);
    if (kept && Date.now() - kept.at < 600_000) return kept.report;
    // The newest days are not final yet, so they would look like a fall.
    const latest = back(pacific(this.today()), 1),
      sure = back(latest, 3);
    const dates = await this.rows(
      site,
      back(sure, days * 2 - 1),
      latest,
      "date",
    );
    const last = dates
      .map((r) => r.keys![0]!)
      .sort()
      .at(-1);
    const to = last && last > sure ? last : sure,
      from = back(to, days - 1),
      beforeTo = back(from, 1),
      beforeFrom = back(from, days);
    const [queries, oldQueries, pages, oldPages] = await Promise.all([
      this.rows(site, from, to, "query"),
      this.rows(site, beforeFrom, beforeTo, "query"),
      this.rows(site, from, to, "page"),
      this.rows(site, beforeFrom, beforeTo, "page"),
    ]);
    const join = (now: Row[], old: Row[]): SearchRow[] => {
      const past = new Map(old.map((r) => [r.keys![0]!, numbers(r)]));
      return now.map((r) => ({
        key: r.keys![0]!,
        ...numbers(r),
        before: past.get(r.keys![0]!) ?? null,
      }));
    };
    const within = (a: string, b: string) =>
      dates.filter((r) => r.keys![0]! >= a && r.keys![0]! <= b);
    const byDay = new Map(dates.map((r) => [r.keys![0]!, r]));
    const report: SearchReport = {
      site,
      from,
      to,
      days,
      now: total(within(from, to)),
      before: total(within(beforeFrom, beforeTo)),
      // Google leaves out a day on which nobody saw the site.
      by_day: Array.from({ length: days }, (_, n) => {
        const date = back(to, days - 1 - n),
          r = byDay.get(date);
        return {
          date,
          clicks: r?.clicks ?? 0,
          impressions: r?.impressions ?? 0,
        };
      }),
      queries: join(queries, oldQueries),
      pages: join(pages, oldPages),
    };
    if (id !== this.attempt)
      throw fail("INVALID_REQUEST", "Connect Search Console first");
    this.reports.set(key, { at: Date.now(), report });
    return report;
  }
}

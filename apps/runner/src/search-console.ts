import { createServer, type Server } from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { AddressInfo } from "node:net";
import { fail } from "./common.ts";
import type { SecretStore } from "./account.ts";

/**
 * The Hive's own Google client. Google asks for this secret but does not count
 * it as one, because every installed copy holds it. It still stays out of the
 * public code: prepare-runner.mjs puts it into the bundle. Without it the area
 * says that this version cannot connect.
 */
const secret = process.env.THE_HIVE_GOOGLE_SECRET ?? "";
export const GOOGLE_CLIENT = {
  id: secret
    ? "76727581433-mj59n5s52887trdo8man3p4l6t0lbrd1.apps.googleusercontent.com"
    : "",
  secret,
};
/** Reads results. It cannot change anything in Search Console. */
export const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const GOOGLE = {
  sign: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
  revoke: "https://oauth2.googleapis.com/revoke",
  api: "https://www.googleapis.com/webmasters/v3",
};
export type SearchStatus = {
  state: "unavailable" | "signed_out" | "waiting" | "working" | "connected";
  error: string | null;
};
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
type Options = {
  store: SecretStore<{ refresh_token: string }>;
  client?: { id: string; secret: string };
  google?: typeof GOOGLE;
  fetch?: typeof fetch;
  today?: () => Date;
};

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
const page = (title: string, text: string) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font:16px/1.5 system-ui;background:#0d0e14;color:#eef;display:grid;place-content:center;min-height:90vh;text-align:center"><h1 style="font-size:24px;margin:0">${title}</h1><p>${text}</p></body></html>`;

export class SearchConsole {
  private state: SearchStatus = { state: "signed_out", error: null };
  private refreshToken = "";
  private access = { token: "", until: 0 };
  private listener: Server | null = null;
  /** Goes up with each connect, cancel and disconnect: older answers are dropped. */
  private attempt = 0;
  private refreshing: Promise<string> | null = null;
  private readonly reports = new Map<
    string,
    { at: number; report: SearchReport }
  >();
  private readonly client: { id: string; secret: string };
  private readonly google: typeof GOOGLE;
  private readonly fetch: typeof fetch;
  private readonly today: () => Date;
  private readonly loaded: Promise<void>;
  private readonly store: Options["store"];
  constructor(options: Options) {
    this.store = options.store;
    this.client = options.client ?? GOOGLE_CLIENT;
    this.google = options.google ?? GOOGLE;
    this.fetch = options.fetch ?? fetch;
    this.today = options.today ?? (() => new Date());
    this.loaded = this.client.id
      ? this.store.load().then((saved) => {
          if (!saved?.refresh_token || this.attempt) return;
          this.refreshToken = saved.refresh_token;
          this.state = { state: "connected", error: null };
        })
      : Promise.resolve();
  }
  async status(): Promise<SearchStatus> {
    await this.loaded;
    return this.client.id ? this.state : { state: "unavailable", error: null };
  }
  private storing: Promise<unknown> = Promise.resolve();
  /**
   * Makes the credential store match the key of this moment. One at a time, so
   * a slow write of an old key never replaces a newer one.
   */
  private keepKey(): Promise<boolean> {
    const next = this.storing.then(async () => {
      if (this.refreshToken)
        return this.store.save({ refresh_token: this.refreshToken });
      await this.store.clear();
      return true;
    });
    this.storing = next.catch(() => {});
    return next.catch(() => false);
  }
  private closeListener() {
    this.listener?.close();
    this.listener = null;
  }
  private out(error: string | null = null) {
    this.refreshToken = "";
    this.access = { token: "", until: 0 };
    this.reports.clear();
    this.state = { state: "signed_out", error };
  }
  /** One question to Google's sign-in, without the answer's text in any error. */
  private async ask(url: string, fields: Record<string, string>) {
    let response: Response;
    try {
      response = await this.fetch(url, {
        method: "POST",
        body: new URLSearchParams(fields),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw fail("NETWORK", "Could not reach Google");
    }
    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return { ok: response.ok, status: response.status, data };
  }
  private who() {
    return {
      client_id: this.client.id,
      ...(this.client.secret ? { client_secret: this.client.secret } : {}),
    };
  }
  /** Gives the address of Google's own sign-in page, for the person's browser. */
  async connect(): Promise<SearchStatus & { url: string }> {
    await this.loaded;
    if (!this.client.id)
      throw fail("INVALID_REQUEST", "This version cannot connect to Google");
    if (this.state.state === "connected")
      throw fail("INVALID_REQUEST", "Search Console is already connected");
    if (this.state.state !== "signed_out")
      throw fail("BUSY", "Finish in your browser, or cancel first");
    const id = ++this.attempt,
      state = randomBytes(32).toString("hex"),
      verifier = randomBytes(32).toString("base64url");
    this.out();
    this.state = { state: "waiting", error: null };
    let redirect = "",
      used = false;
    const server = createServer((req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      const given = Buffer.from(u.searchParams.get("state") ?? ""),
        wanted = Buffer.from(state);
      if (
        used ||
        req.method !== "GET" ||
        `http://${req.headers.host}${u.pathname}` !== redirect ||
        given.length !== wanted.length ||
        !timingSafeEqual(given, wanted)
      ) {
        res.writeHead(404).end();
        return;
      }
      used = true;
      const code = u.searchParams.get("code");
      res
        .writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
          connection: "close",
        })
        .end(
          code
            ? page("Back to The Hive", "You can close this page.")
            : page("Not connected", "Go back to The Hive to try again."),
        );
      this.closeListener();
      if (id !== this.attempt) return;
      if (!code) this.out("Google did not connect. Try again");
      else {
        this.state = { state: "working", error: null };
        void this.finish(id, code, verifier, redirect);
      }
    });
    this.listener = server;
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
    } catch {
      if (id === this.attempt) this.cancel();
      throw fail("BUSY", "Could not wait for the browser. Try again");
    }
    redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`;
    if (id !== this.attempt) {
      server.close();
      return { ...this.state, url: "" };
    }
    setTimeout(() => {
      if (id !== this.attempt || this.state.state !== "waiting") return;
      this.closeListener();
      this.out("Connecting took too long. Try again");
    }, 300_000).unref();
    const url = new URL(this.google.sign);
    url.search = new URLSearchParams({
      client_id: this.client.id,
      redirect_uri: redirect,
      response_type: "code",
      scope: SCOPE,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      access_type: "offline",
      // Without this Google gives no lasting key to a person who connected before.
      prompt: "consent select_account",
    }).toString();
    return { ...this.state, url: url.href };
  }
  private async finish(
    id: number,
    code: string,
    verifier: string,
    redirect: string,
  ) {
    try {
      const { ok, data } = await this.ask(this.google.token, {
        ...this.who(),
        code,
        code_verifier: verifier,
        grant_type: "authorization_code",
        redirect_uri: redirect,
      });
      if (id !== this.attempt) return;
      if (!ok || !data.access_token || !data.refresh_token)
        return this.out("Google did not connect. Try again");
      // Google lets the person leave the permission out and still continue.
      if (
        !String(data.scope ?? "")
          .split(" ")
          .includes(SCOPE)
      )
        return this.out(
          "Google did not give access to Search Console. Try again and leave the permission on",
        );
      this.refreshToken = String(data.refresh_token);
      this.keep(data);
      const saved = await this.keepKey();
      // Cancelled while saving: that already put the store right.
      if (id !== this.attempt) return;
      this.state = {
        state: "connected",
        error: saved
          ? null
          : "Connected until you close The Hive. The sign-in could not be saved on this computer",
      };
    } catch {
      if (id === this.attempt)
        this.out("Could not reach Google. Check your internet connection");
    }
  }
  private keep(data: Record<string, unknown>) {
    this.access = {
      token: String(data.access_token),
      until: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60_000,
    };
  }
  cancel(): SearchStatus {
    if (this.state.state !== "waiting" && this.state.state !== "working")
      return this.state;
    this.attempt++;
    this.closeListener();
    this.out();
    void this.keepKey();
    return this.state;
  }
  /** Forgets the key here first, then asks Google to end it. */
  async disconnect(): Promise<SearchStatus> {
    await this.loaded;
    this.attempt++;
    this.closeListener();
    const token = this.refreshToken;
    this.out();
    await this.keepKey();
    if (token) {
      const ended = await this.ask(this.google.revoke, { token }).catch(
        () => null,
      );
      if (!ended?.ok && !this.refreshToken && this.state.state === "signed_out")
        this.state = {
          state: "signed_out",
          error:
            "Removed from this computer. Google could not be told, so also remove The Hive in your Google Account",
        };
    }
    return this.state;
  }
  private async token(): Promise<string> {
    await this.loaded;
    if (!this.refreshToken)
      throw fail("INVALID_REQUEST", "Connect Search Console first");
    if (Date.now() < this.access.until) return this.access.token;
    this.refreshing ??= this.renew().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }
  private async renew(): Promise<string> {
    const id = this.attempt;
    const { ok, data } = await this.ask(this.google.token, {
      ...this.who(),
      refresh_token: this.refreshToken,
      grant_type: "refresh_token",
    });
    if (id !== this.attempt)
      throw fail("INVALID_REQUEST", "Connect Search Console first");
    if (data.error === "invalid_grant") {
      this.attempt++;
      this.out("Google ended the connection. Connect again");
      await this.keepKey();
      throw fail("INVALID_REQUEST", "Google ended the connection");
    }
    if (!ok || !data.access_token)
      throw fail("NETWORK", "Google answered with an error. Try again later");
    this.keep(data);
    return this.access.token;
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
      this.access = { token: "", until: 0 };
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
  close() {
    this.attempt++;
    this.closeListener();
  }
}

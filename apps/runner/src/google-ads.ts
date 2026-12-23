import { fail } from "./common.ts";
import { GoogleSignIn, type GoogleOptions } from "./google.ts";

/**
 * Google has no read-only scope for Ads, so this class itself must be unable
 * to write: the one request function below only allows reading answers.
 */
export const ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
const ADS_API = "https://googleads.googleapis.com/v26";
export type AdsAccount = {
  id: string;
  name: string;
  currency: string;
  zone: string;
  manager: string | null;
};
export type AdsNumbers = {
  cost: number;
  clicks: number;
  impressions: number;
  conversions: number;
  value: number;
};
export type AdsCampaign = AdsNumbers & {
  id: string;
  name: string;
  status: string;
  kind: string;
  before: AdsNumbers | null;
};
export type AdsSearch = AdsNumbers & { key: string };
export type AdsReport = {
  account: AdsAccount;
  from: string;
  to: string;
  days: number;
  now: AdsNumbers;
  before: AdsNumbers;
  by_day: { date: string; cost: number; clicks: number; conversions: number }[];
  campaigns: AdsCampaign[];
  searches: AdsSearch[];
};
type Options = Omit<GoogleOptions, "scope" | "name">;

/** What a row's numbers add up to. Money stays in micros until the end. */
type Sum = {
  micros: bigint;
  clicks: number;
  impressions: number;
  conversions: number;
  value: number;
};
const zero = (): Sum => ({
  micros: 0n,
  clicks: 0,
  impressions: 0,
  conversions: 0,
  value: 0,
});
const numbers = (s: Sum): AdsNumbers => ({
  cost: Number(s.micros) / 1_000_000,
  clicks: s.clicks,
  impressions: s.impressions,
  conversions: s.conversions,
  value: s.value,
});
const network = () =>
  fail("NETWORK", "Google answered with an error. Try again later");
const record = (x: unknown): Record<string, unknown> | null =>
  typeof x === "object" && x !== null && !Array.isArray(x)
    ? (x as Record<string, unknown>)
    : null;
/** An int64 arrives as a string, such as "1230000". Nothing else is taken as one. */
const int64 = (x: unknown): bigint => {
  if (typeof x === "string" && /^-?\d+$/.test(x)) return BigInt(x);
  if (typeof x === "number" && Number.isInteger(x)) return BigInt(x);
  throw network();
};
const count = (x: unknown): number => Number(int64(x));
/** Conversions can be fractions: Google may share one between clicks. */
const amount = (x: unknown): number => {
  if (typeof x === "number" && Number.isFinite(x)) return x;
  if (typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x)))
    return Number(x);
  throw network();
};
const text = (x: unknown): string => {
  if (typeof x !== "string") throw network();
  return x;
};
/** A name Google left out is empty; a name of the wrong kind is an error. */
const named = (x: unknown): string => (x === undefined ? "" : text(x));
const idOf = (x: unknown): string => {
  if (typeof x === "string" && /^\d{1,20}$/.test(x)) return x;
  if (typeof x === "number" && Number.isInteger(x) && x >= 0) return String(x);
  throw network();
};
/** 1234567890 reads as 123-456-7890. */
const formatted = (id: string): string => {
  if (id.length <= 3) return id;
  if (id.length <= 6) return `${id.slice(0, 3)}-${id.slice(3)}`;
  return `${id.slice(0, 3)}-${id.slice(3, 6)}-${id.slice(6)}`;
};
const metrics = (row: Record<string, unknown>): Sum => {
  const raw = row.metrics;
  if (raw === undefined) return zero();
  const m = record(raw);
  if (!m) throw network();
  return {
    micros: m.costMicros === undefined ? 0n : int64(m.costMicros),
    clicks: m.clicks === undefined ? 0 : count(m.clicks),
    impressions: m.impressions === undefined ? 0 : count(m.impressions),
    conversions: m.conversions === undefined ? 0 : amount(m.conversions),
    value: m.conversionsValue === undefined ? 0 : amount(m.conversionsValue),
  };
};
const add = (into: Sum, from: Sum) => {
  into.micros += from.micros;
  into.clicks += from.clicks;
  into.impressions += from.impressions;
  into.conversions += from.conversions;
  into.value += from.value;
};
const rowsOf = (data: unknown): Record<string, unknown>[] => {
  const body = record(data);
  if (!body) throw network();
  if (body.results === undefined) return [];
  if (!Array.isArray(body.results)) throw network();
  return body.results.map((x) => {
    const row = record(x);
    if (!row) throw network();
    return row;
  });
};
const dayText = (d: Date) => d.toISOString().slice(0, 10);
const back = (date: string, n: number) =>
  dayText(new Date(Date.parse(date) - n * 86_400_000));
/** The account's own day, not the computer's. */
const inZone = (d: Date, zone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);

export class GoogleAds extends GoogleSignIn {
  private keptAccounts: { at: number; accounts: AdsAccount[] } | null = null;
  private loadingAccounts: Promise<AdsAccount[]> | null = null;
  private readonly reports = new Map<
    string,
    { at: number; report: AdsReport }
  >();
  private readonly loadingReports = new Map<string, Promise<AdsReport>>();
  constructor(options: Options) {
    super({
      ...options,
      scope: ADS_SCOPE,
      name: "Google Ads",
      google: options.google ?? {
        sign: "https://accounts.google.com/o/oauth2/v2/auth",
        token: "https://oauth2.googleapis.com/token",
        revoke: "https://oauth2.googleapis.com/revoke",
        api: ADS_API,
      },
    });
  }
  protected clearData() {
    this.keptAccounts = null;
    this.loadingAccounts = null;
    this.reports.clear();
    this.loadingReports.clear();
  }
  /**
   * The only way this class asks Google anything, and it can only read:
   * listing the accounts, and searching one account's numbers. Google dropped
   * the developer-token header in September 2026, so none is sent.
   */
  private async request(
    path: string,
    body?: unknown,
    loginCustomerId?: string,
  ): Promise<unknown> {
    const list = path === "/customers:listAccessibleCustomers";
    const search = /^\/customers\/\d+\/googleAds:search$/.test(path);
    if ((!list && !search) || (list && body !== undefined) || (search && !body))
      throw network();
    const token = await this.token();
    let response: Response;
    try {
      response = await this.fetch(`${this.google.api}${path}`, {
        method: list ? "GET" : "POST",
        headers: {
          authorization: `Bearer ${token}`,
          ...(list ? {} : { "content-type": "application/json" }),
          ...(loginCustomerId ? { "login-customer-id": loginCustomerId } : {}),
        },
        ...(list ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw fail("NETWORK", "Could not reach Google");
    }
    const data: unknown = await response.json().catch(() => ({}));
    if (response.ok) return data;
    if (response.status === 401) {
      // The sign-in is fine, but this Google account was never used for Ads.
      if (list && JSON.stringify(data).includes('"NOT_ADS_USER"'))
        return { resourceNames: [] };
      this.dropAccess();
      throw fail("NETWORK", "Google did not accept the sign-in. Try again");
    }
    const error = record(record(data)?.error);
    const status = typeof error?.status === "string" ? error.status : "";
    if (response.status === 429 || status === "RESOURCE_EXHAUSTED")
      throw fail(
        "LIMIT_REACHED",
        "Google answers a limited number of questions. Try again later",
      );
    if (response.status === 403) {
      const details = Array.isArray(error?.details) ? error.details : [];
      const codes: string[] = [],
        reasons: string[] = [];
      for (const d of details) {
        const detail = record(d);
        if (!detail) continue;
        if (typeof detail.reason === "string") reasons.push(detail.reason);
        const errs = Array.isArray(detail.errors) ? detail.errors : [];
        for (const e of errs) {
          const one = record(e),
            code = record(one?.errorCode);
          if (typeof code?.authorizationError === "string")
            codes.push(code.authorizationError);
        }
      }
      if (
        codes.includes("DEVELOPER_TOKEN_NOT_APPROVED") ||
        codes.includes("CLOUD_PROJECT_NOT_APPROVED") ||
        reasons.includes("SERVICE_DISABLED")
      )
        throw fail(
          "INVALID_REQUEST",
          "Google has not opened Google Ads for The Hive yet",
        );
      throw fail(
        "NOT_FOUND",
        "This Google account cannot see this Google Ads account",
      );
    }
    throw network();
  }
  private async search(
    customerId: string,
    query: string,
    loginCustomerId?: string,
  ): Promise<Record<string, unknown>[]> {
    return rowsOf(
      await this.request(
        `/customers/${customerId}/googleAds:search`,
        { query },
        loginCustomerId,
      ),
    );
  }
  /** One accessible account, through its manager when it has one. */
  private async accountOf(id: string): Promise<AdsAccount[]> {
    const rows = await this.search(
      id,
      "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.manager, customer.status FROM customer LIMIT 1",
    );
    if (!rows.length) return [];
    const customer = record(rows[0]!.customer);
    if (!customer) throw network();
    if (customer.manager === true) {
      const clients = await this.search(
        id,
        "SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.time_zone FROM customer_client WHERE customer_client.manager = FALSE AND customer_client.status = 'ENABLED'",
        id,
      );
      return clients.map((row) => {
        const client = record(row.customerClient);
        if (!client) throw network();
        const accountId = idOf(client.id);
        return {
          id: accountId,
          name: named(client.descriptiveName) || formatted(accountId),
          currency: named(client.currencyCode),
          zone: named(client.timeZone) || "UTC",
          manager: id,
        };
      });
    }
    if (customer.status !== "ENABLED") return [];
    const accountId = idOf(customer.id);
    return [
      {
        id: accountId,
        name: named(customer.descriptiveName) || formatted(accountId),
        currency: named(customer.currencyCode),
        zone: named(customer.timeZone) || "UTC",
        manager: null,
      },
    ];
  }
  private async loadAccounts(): Promise<{
    accounts: AdsAccount[];
    whole: boolean;
  }> {
    const data = record(
      await this.request("/customers:listAccessibleCustomers"),
    );
    if (!data) throw network();
    if (data.resourceNames !== undefined && !Array.isArray(data.resourceNames))
      throw network();
    const ids = [
      ...new Set(
        (data.resourceNames ?? []).map((x) => {
          const name = text(x);
          const found = /^customers\/(\d{1,20})$/.exec(name);
          if (!found) throw network();
          return found[1]!;
        }),
      ),
    ].slice(0, 20);
    const found: AdsAccount[] = [];
    let firstError: unknown = null,
      answered = 0;
    // Four at a time: Google allows only a small number of questions a day.
    for (let at = 0; at < ids.length; at += 4) {
      const batch = await Promise.all(
        ids.slice(at, at + 4).map(async (id) => {
          try {
            const accounts = await this.accountOf(id);
            return { accounts, error: null as unknown };
          } catch (error) {
            return { accounts: [] as AdsAccount[], error };
          }
        }),
      );
      for (const one of batch) {
        // A permission error skips one account; any other failure is kept, in
        // case every account fails that way, and is then the error thrown.
        if (
          one.error &&
          (one.error as { code?: string }).code !== "NOT_FOUND"
        ) {
          firstError ??= one.error;
          continue;
        }
        answered++;
        found.push(...one.accounts);
      }
    }
    if (!found.length && !answered && firstError) throw firstError;
    const byId = new Map<string, AdsAccount>();
    for (const account of found) {
      const held = byId.get(account.id);
      if (!held || (held.manager !== null && account.manager === null))
        byId.set(account.id, account);
    }
    return {
      accounts: [...byId.values()].sort((a, b) => a.name.localeCompare(b.name)),
      whole: !firstError,
    };
  }
  /** The accounts this sign-in can read. Kept for ten minutes. */
  async accounts(): Promise<AdsAccount[]> {
    const id = this.attempt;
    if (this.keptAccounts && Date.now() - this.keptAccounts.at < 600_000)
      return this.keptAccounts.accounts;
    this.loadingAccounts ??= this.loadAccounts()
      .then(({ accounts, whole }) => {
        // A list with a passing error in it is shown, but asked again next time.
        if (whole && id === this.attempt)
          this.keptAccounts = { at: Date.now(), accounts };
        return accounts;
      })
      .finally(() => {
        this.loadingAccounts = null;
      });
    const accounts = await this.loadingAccounts;
    if (id !== this.attempt)
      throw fail("INVALID_REQUEST", "Connect Google Ads first");
    return accounts;
  }
  private async loadReport(
    account: AdsAccount,
    days: number,
  ): Promise<AdsReport> {
    const zoneDay = inZone(this.today(), account.zone);
    const to = back(zoneDay, 1),
      from = back(to, days - 1),
      beforeTo = back(from, 1),
      beforeFrom = back(from, days);
    const login = account.manager ?? undefined;
    const ids =
      "campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, ";
    const fields =
      "metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value";
    const campaigns = (fromDate: string, toDate: string) =>
      this.search(
        account.id,
        `SELECT ${ids}${fields} FROM campaign WHERE segments.date BETWEEN '${fromDate}' AND '${toDate}' ORDER BY metrics.cost_micros DESC LIMIT 500`,
        login,
      );
    const [daily, nowRows, beforeRows, termRows] = await Promise.all([
      this.search(
        account.id,
        `SELECT segments.date, ${fields} FROM customer WHERE segments.date BETWEEN '${beforeFrom}' AND '${to}'`,
        login,
      ),
      campaigns(from, to),
      campaigns(beforeFrom, beforeTo),
      this.search(
        account.id,
        `SELECT search_term_view.search_term, ${fields} FROM search_term_view WHERE segments.date BETWEEN '${from}' AND '${to}' ORDER BY metrics.cost_micros DESC LIMIT 1000`,
        login,
      ),
    ]);
    const now = zero(),
      before = zero(),
      byDay = new Map<string, Sum>();
    for (const row of daily) {
      const date = text(record(row.segments)?.date);
      const sum = metrics(row);
      if (date >= from && date <= to) {
        add(now, sum);
        const held = byDay.get(date) ?? zero();
        add(held, sum);
        byDay.set(date, held);
      } else if (date >= beforeFrom && date <= beforeTo) add(before, sum);
    }
    const campaignOf = (
      row: Record<string, unknown>,
    ): Omit<AdsCampaign, "before"> & { sum: Sum } => {
      const campaign = record(row.campaign);
      if (!campaign) throw network();
      const sum = metrics(row);
      return {
        id: idOf(campaign.id),
        name: named(campaign.name),
        status: named(campaign.status),
        kind: named(campaign.advertisingChannelType),
        ...numbers(sum),
        sum,
      };
    };
    const past = new Map(
      beforeRows.map((row) => {
        const c = campaignOf(row);
        return [c.id, c.sum] as const;
      }),
    );
    const campaignList = nowRows
      .map(campaignOf)
      .filter((c) => c.sum.impressions !== 0 || c.sum.micros !== 0n)
      .map(({ sum, ...c }) => ({
        ...c,
        before: past.has(c.id) ? numbers(past.get(c.id)!) : null,
      }));
    const terms = new Map<string, Sum>();
    for (const row of termRows) {
      const view = record(row.searchTermView);
      if (!view) throw network();
      const term = view.searchTerm === undefined ? "" : text(view.searchTerm);
      const held = terms.get(term) ?? zero();
      add(held, metrics(row));
      terms.set(term, held);
    }
    const searches: AdsSearch[] = [...terms.entries()]
      .map(([key, sum]) => ({ key, ...numbers(sum), micros: sum.micros }))
      .sort((a, b) => (a.micros > b.micros ? -1 : a.micros < b.micros ? 1 : 0))
      .map(({ micros: _, ...searchRow }) => searchRow);
    return {
      account,
      from,
      to,
      days,
      now: numbers(now),
      before: numbers(before),
      // Google leaves out a day on which nothing was spent.
      by_day: Array.from({ length: days }, (_, n) => {
        const date = back(to, days - 1 - n),
          sum = byDay.get(date) ?? zero();
        return {
          date,
          cost: Number(sum.micros) / 1_000_000,
          clicks: sum.clicks,
          conversions: sum.conversions,
        };
      }),
      campaigns: campaignList,
      searches,
    };
  }
  /** One period and the same number of days before it. Kept in memory only. */
  async report(accountId: string, days: number): Promise<AdsReport> {
    const id = this.attempt,
      key = `${accountId} ${days}`,
      kept = this.reports.get(key);
    if (kept && Date.now() - kept.at < 600_000) return kept.report;
    if (!this.loadingReports.has(key))
      this.loadingReports.set(
        key,
        (async () => {
          // An answer that arrives after disconnect is dropped, not kept.
          const mine = this.attempt;
          const accounts = await this.accounts();
          const account = accounts.find((x) => x.id === accountId);
          if (!account)
            throw fail(
              "NOT_FOUND",
              "This Google account cannot see this Google Ads account",
            );
          const report = await this.loadReport(account, days);
          if (mine !== this.attempt)
            throw fail("INVALID_REQUEST", "Connect Google Ads first");
          this.reports.set(key, { at: Date.now(), report });
          return report;
        })().finally(() => {
          this.loadingReports.delete(key);
        }),
      );
    const report = await this.loadingReports.get(key)!;
    if (id !== this.attempt)
      throw fail("INVALID_REQUEST", "Connect Google Ads first");
    return report;
  }
}

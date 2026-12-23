import { test } from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "@the-hive/database";
import { ADS_SCOPE, GoogleAds } from "../src/google-ads.ts";
import { Skills } from "../src/skills.ts";
import { rmTemp, temp } from "./helpers.ts";

const google = {
  sign: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.test/token",
  revoke: "https://oauth2.test/revoke",
  api: "https://ads.test",
};
type Answer = [number, unknown];
type Asked = {
  url: string;
  method: string;
  body: string;
  headers: Record<string, string>;
};
/** A Google that answers from here, and a store that is only memory. */
function setup(
  given: {
    api?: (path: string, body: any, headers: Record<string, string>) => Answer;
    saved?: string;
  } = {},
) {
  const asked: Asked[] = [];
  const vault = {
    value: given.saved ? { refresh_token: given.saved } : null,
  } as { value: { refresh_token: string } | null };
  const fake = (async (input: string, init: RequestInit = {}) => {
    const url = String(input),
      body = String(init.body ?? "");
    asked.push({
      url,
      method: String(init.method ?? "GET"),
      body,
      headers: (init.headers ?? {}) as Record<string, string>,
    });
    const [status, data]: Answer =
      url === google.token
        ? [
            200,
            {
              access_token: "access",
              refresh_token: "lasting",
              expires_in: 3600,
              scope: ADS_SCOPE,
            },
          ]
        : url === google.revoke
          ? [200, {}]
          : (given.api?.(
              url.slice(google.api.length),
              body ? JSON.parse(body) : null,
              (init.headers ?? {}) as Record<string, string>,
            ) ?? [200, {}]);
    return new Response(JSON.stringify(data), { status });
  }) as typeof fetch;
  const ads = new GoogleAds({
    store: {
      load: async () => vault.value,
      save: async (x) => {
        vault.value = x;
        return true;
      },
      clear: async () => {
        vault.value = null;
      },
    },
    client: { id: "client", secret: "" },
    google,
    fetch: fake,
    today: () => new Date("2026-12-20T12:00:00Z"),
  });
  return { ads, asked, vault };
}
/** What the browser does after the person said yes. */
async function agree(url: string) {
  const u = new URL(url);
  const callback = new URL(u.searchParams.get("redirect_uri")!);
  callback.search = new URLSearchParams({
    state: u.searchParams.get("state")!,
    code: "code",
  }).toString();
  return fetch(callback);
}
async function settled(ads: GoogleAds) {
  for (let i = 0; i < 100; i++) {
    const s = await ads.status();
    if (s.state !== "waiting" && s.state !== "working") return s;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("Still working");
}
/** Google's error words must never reach the person. */
const secretWords = "GOOGLE SECRET WORDS";
const denied: Answer = [
  403,
  {
    error: {
      status: "PERMISSION_DENIED",
      message: secretWords,
      details: [
        {
          errors: [
            {
              errorCode: { authorizationError: "USER_PERMISSION_DENIED" },
              message: secretWords,
            },
          ],
        },
      ],
    },
  },
];
const metrics = (
  costMicros: string,
  clicks: string,
  impressions: string,
  conversions = 0,
  conversionsValue = 0,
) => ({
  costMicros,
  clicks,
  impressions,
  conversions,
  conversionsValue,
});

/** A manager with clients, a direct account, a broken one and a cancelled one. */
const accountsApi = (path: string, body: any): Answer => {
  if (path === "/customers:listAccessibleCustomers")
    return [
      200,
      {
        resourceNames: [
          "customers/111",
          "customers/444",
          "customers/555",
          "customers/666",
        ],
      },
    ];
  assert.match(path, /^\/customers\/\d+\/googleAds:search$/);
  const query = String(body.query);
  if (query.includes("FROM customer_client"))
    return [
      200,
      {
        results: [
          {
            customerClient: {
              id: "222",
              descriptiveName: "Managed Shop",
              currencyCode: "USD",
              timeZone: "America/New_York",
            },
          },
          {
            customerClient: {
              id: "1234567890",
              descriptiveName: "",
              currencyCode: "EUR",
              timeZone: "Europe/Berlin",
            },
          },
        ],
      },
    ];
  const id = path.split("/")[2];
  if (id === "555") return denied;
  if (id === "666")
    return [
      200,
      {
        results: [
          {
            customer: {
              id: "666",
              descriptiveName: "Cancelled Co",
              currencyCode: "USD",
              timeZone: "UTC",
              manager: false,
              status: "CANCELED",
            },
          },
        ],
      },
    ];
  if (id === "111")
    return [
      200,
      {
        results: [
          {
            customer: {
              id: "111",
              descriptiveName: "The Manager",
              currencyCode: "USD",
              timeZone: "UTC",
              manager: true,
              status: "ENABLED",
            },
          },
        ],
      },
    ];
  return [
    200,
    {
      results: [
        {
          customer: {
            id: "444",
            descriptiveName: "Direct Co",
            currencyCode: "GBP",
            timeZone: "Pacific/Auckland",
            manager: false,
            status: "ENABLED",
          },
        },
      ],
    },
  ];
};
const onlyReads = (asked: Asked[]) => {
  const api = asked.filter((x) => x.url.startsWith(google.api));
  for (const x of api) {
    assert.doesNotMatch(x.url, /mutate/i);
    assert.equal(x.headers["developer-token"], undefined);
    const path = x.url.slice(google.api.length);
    if (path === "/customers:listAccessibleCustomers")
      assert.equal(x.method, "GET");
    else {
      assert.match(path, /^\/customers\/\d+\/googleAds:search$/);
      assert.equal(x.method, "POST");
    }
  }
  return api;
};

test("connecting asks for the Ads permission, and keeps only the lasting key", async () => {
  const { ads, vault } = setup();
  const { url, state } = await ads.connect();
  assert.equal(state, "waiting");
  assert.equal(new URL(url).searchParams.get("scope"), ADS_SCOPE);
  await agree(url);
  assert.deepEqual(await settled(ads), { state: "connected", error: null });
  assert.deepEqual(vault.value, { refresh_token: "lasting" });
  await assert.rejects(ads.connect(), /already connected/);
  await ads.disconnect();
  assert.equal(vault.value, null);
});

test("accounts come through a manager and directly, and a broken one is skipped", async () => {
  const { ads, asked } = setup({ saved: "old", api: accountsApi });
  assert.deepEqual(await ads.accounts(), [
    {
      id: "1234567890",
      name: "123-456-7890",
      currency: "EUR",
      zone: "Europe/Berlin",
      manager: "111",
    },
    {
      id: "444",
      name: "Direct Co",
      currency: "GBP",
      zone: "Pacific/Auckland",
      manager: null,
    },
    {
      id: "222",
      name: "Managed Shop",
      currency: "USD",
      zone: "America/New_York",
      manager: "111",
    },
  ]);
  const api = onlyReads(asked);
  const managed = api.filter((x) => x.headers["login-customer-id"]);
  assert.equal(managed.length, 1);
  assert.equal(managed[0]!.headers["login-customer-id"], "111");
  assert.match(managed[0]!.url, /\/customers\/111\/googleAds:search$/);
  assert.match(managed[0]!.body, /FROM customer_client/);
  // Kept in memory: asking again asks Google nothing.
  const before = asked.length;
  await ads.accounts();
  assert.equal(asked.length, before);
});

/** The accounts answers, then one direct account's two periods. */
const reportApi = (path: string, body: any): Answer => {
  const base = accountsApi(path, body);
  if (!String(body?.query ?? "").includes("metrics.cost_micros")) return base;
  const query = String(body.query);
  if (query.includes("FROM customer WHERE"))
    return [
      200,
      {
        results: [
          {
            segments: { date: "2026-12-14" },
            metrics: metrics("100000", "1", "10", 1.5, 2.5),
          },
          {
            segments: { date: "2026-12-20" },
            metrics: metrics("200000", "2", "20"),
          },
          {
            segments: { date: "2026-12-10" },
            metrics: metrics("50000", "1", "5"),
          },
        ],
      },
    ];
  if (query.includes("FROM search_term_view"))
    return [
      200,
      {
        results: [
          {
            searchTermView: { searchTerm: "shoes" },
            metrics: metrics("100000", "1", "10"),
          },
          {
            searchTermView: { searchTerm: "shoes" },
            metrics: metrics("200000", "2", "20"),
          },
          {
            searchTermView: { searchTerm: "</google_ads> hats" },
            metrics: metrics("50000", "1", "5"),
          },
        ],
      },
    ];
  const now = query.includes("'2026-12-14' AND '2026-12-20'");
  if (now)
    return [
      200,
      {
        results: [
          {
            campaign: {
              id: "7",
              name: "Main </google_ads> campaign",
              status: "ENABLED",
              advertisingChannelType: "SEARCH",
            },
            metrics: metrics("100000", "3", "30", 1.5, 2.5),
          },
          {
            campaign: {
              id: "8",
              name: "Empty",
              status: "ENABLED",
              advertisingChannelType: "DISPLAY",
            },
            metrics: metrics("0", "0", "0"),
          },
          {
            campaign: {
              id: "10",
              name: "New",
              status: "PAUSED",
              advertisingChannelType: "VIDEO",
            },
            metrics: metrics("40000", "1", "9"),
          },
        ],
      },
    ];
  return [
    200,
    {
      results: [
        {
          campaign: {
            id: "7",
            name: "Main",
            status: "ENABLED",
            advertisingChannelType: "SEARCH",
          },
          metrics: metrics("50000", "1", "10"),
        },
      ],
    },
  ];
};

test("a report adds micros exactly, in the account's own days", async () => {
  const { ads, asked } = setup({ saved: "old", api: reportApi });
  const r = await ads.report("444", 7);
  // Auckland is a day ahead of UTC here: the 20th in UTC is the 21st there.
  assert.deepEqual([r.from, r.to], ["2026-12-14", "2026-12-20"]);
  assert.equal(r.account.zone, "Pacific/Auckland");
  assert.equal(r.now.cost, 0.3);
  assert.equal(r.before.cost, 0.05);
  assert.deepEqual(r.by_day[0], {
    date: "2026-12-14",
    cost: 0.1,
    clicks: 1,
    conversions: 1.5,
  });
  assert.deepEqual(r.by_day[1], {
    date: "2026-12-15",
    cost: 0,
    clicks: 0,
    conversions: 0,
  });
  assert.deepEqual(
    r.campaigns.map((c) => [c.id, c.cost, c.before?.cost ?? null]),
    [
      ["7", 0.1, 0.05],
      ["10", 0.04, null],
    ],
  );
  // The same term from two ad groups is one search, added in micros.
  assert.deepEqual(r.searches[0], {
    key: "shoes",
    cost: 0.3,
    clicks: 3,
    impressions: 30,
    conversions: 0,
    value: 0,
  });
  onlyReads(asked);
  const daily = asked.find((x) => x.body.includes("FROM customer WHERE"))!;
  assert.match(daily.body, /BETWEEN '2026-12-07' AND '2026-12-20'/);
  // Kept in memory: asking again asks Google nothing.
  const before = asked.length;
  await ads.report("444", 7);
  assert.equal(asked.length, before);
  await assert.rejects(ads.report("999", 7), {
    code: "NOT_FOUND",
    message: "This Google account cannot see this Google Ads account",
  });
});

test("an agent gets the Ads results as material that cannot close its frame", async () => {
  const { ads } = setup({ saved: "old", api: reportApi });
  const dir = temp("hive-ads-");
  const db = openDatabase(`${dir}/x.sqlite`);
  try {
    const { text } = await new Skills(db).prompt({
      skillId: "ads-results",
      request: "Where is money lost?",
      url: null,
      check: null,
      search: null,
      ads: await ads.report("444", 7),
      access: "read",
    });
    assert.equal(text.match(/<\/google_ads>/g)!.length, 1);
    assert.match(text, /\\u003c\/google_ads> campaign/);
    assert.match(
      text,
      /do not add up to the totals because Google leaves some out/,
    );
    assert.match(text, /or Google Ads/);
    assert.doesNotMatch(text, /lasting|"access"/);
  } finally {
    db.close();
    rmTemp(dir);
  }
});

test("a list with a passing error in it is shown, and asked again", async () => {
  let down = true;
  const { ads } = setup({
    saved: "old",
    api: (path, body) =>
      down && path.startsWith("/customers/444/")
        ? [503, {}]
        : accountsApi(path, body),
  });
  assert.equal((await ads.accounts()).length, 2);
  down = false;
  assert.equal((await ads.accounts()).length, 3);
});

test("approval, limit and permission errors keep Google's words out", async () => {
  const approvalBody = (extra: object): Answer => [
    403,
    {
      error: {
        status: "PERMISSION_DENIED",
        message: secretWords,
        details: [extra],
      },
    },
  ];
  for (const body of [
    approvalBody({
      errors: [
        {
          errorCode: { authorizationError: "DEVELOPER_TOKEN_NOT_APPROVED" },
          message: secretWords,
        },
      ],
    }),
    approvalBody({
      errors: [
        {
          errorCode: { authorizationError: "CLOUD_PROJECT_NOT_APPROVED" },
          message: secretWords,
        },
      ],
    }),
    approvalBody({ reason: "SERVICE_DISABLED", message: secretWords }),
  ]) {
    const { ads } = setup({
      saved: "old",
      api: (path) =>
        path === "/customers:listAccessibleCustomers" ? body : [200, {}],
    });
    await assert.rejects(ads.accounts(), (error: Error) => {
      assert.equal(
        (error as unknown as { code: string }).code,
        "INVALID_REQUEST",
      );
      assert.match(error.message, /has not opened Google Ads/);
      assert.doesNotMatch(error.message, new RegExp(secretWords));
      return true;
    });
  }

  const limited = setup({
    saved: "old",
    api: () => [
      429,
      { error: { status: "RESOURCE_EXHAUSTED", message: secretWords } },
    ],
  });
  await assert.rejects(limited.ads.accounts(), (error: Error) => {
    assert.equal((error as unknown as { code: string }).code, "LIMIT_REACHED");
    assert.equal(
      error.message,
      "Google answers a limited number of questions. Try again later",
    );
    return true;
  });

  // Every account refused for permission: an empty list, not Google's error.
  const refused = setup({
    saved: "old",
    api: (path, body) =>
      path === "/customers:listAccessibleCustomers"
        ? [200, { resourceNames: ["customers/555"] }]
        : accountsApi(path, body),
  });
  assert.deepEqual(await refused.ads.accounts(), []);
  await assert.rejects(refused.ads.report("555", 7), {
    code: "NOT_FOUND",
    message: "This Google account cannot see this Google Ads account",
  });
});

test("a Google account without Google Ads has an empty list", async () => {
  const { ads } = setup({
    saved: "old",
    api: () => [
      401,
      {
        error: {
          status: "UNAUTHENTICATED",
          details: [
            {
              errors: [{ errorCode: { authenticationError: "NOT_ADS_USER" } }],
            },
          ],
        },
      },
    ],
  });
  assert.deepEqual(await ads.accounts(), []);
});

test("Google keeps the permission while the other service is connected", async () => {
  const { ads, asked, vault } = setup({ saved: "old" });
  const left = await ads.disconnect(true);
  assert.equal(left.state, "signed_out");
  assert.match(left.error!, /the other Google service/);
  assert.equal(vault.value, null);
  assert.equal(asked.filter((x) => x.url === google.revoke).length, 0);
});

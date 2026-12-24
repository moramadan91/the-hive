import { mockIPC } from "@tauri-apps/api/mocks";
import type { Project } from "./types";
import type {
  Run,
  Worktree,
  TerminalInfo,
  Agent,
  Plan,
  PlanTask,
  Render,
  RenderJob,
  SiteCheck,
  AdsAccount,
  AdsReport,
  SearchReport,
  SearchStatus,
  Skill,
  UsageCard,
} from "./api";
import { markBlue, markPurple, markViewBox } from "./brand/mark";
// The tour on the website starts with an empty window.
const empty = location.pathname.endsWith("tour.html");
let projects: Project[] = [
  {
    id: "hive",
    name: "The Hive",
    root_path: "/Users/sara/The Hive",
    default_branch: "main",
    remote_enabled: 0,
    git: true,
  },
  {
    id: "notes",
    name: "Field Notes",
    root_path: "/Users/sara/Field Notes",
    default_branch: "",
    remote_enabled: 0,
    git: false,
  },
];
const task = (
  key: string,
  title: string,
  agent_id: string,
  more: Partial<PlanTask> = {},
): PlanTask => ({
  key,
  title,
  instructions: `${title}. Follow the style of the files around it.`,
  criteria: ["The tests pass", "Nothing else changes"],
  files: [`src/${key}.ts`],
  depends_on: [],
  access: "edit",
  agent_id,
  model: null,
  effort: null,
  status: "WAITING",
  note: null,
  summary: null,
  ...more,
});
const plan = (id: string, goal: string, more: Partial<Plan>): Plan => ({
  id,
  project_id: "hive",
  goal,
  status: "WAITING_APPROVAL",
  lead_agent: "claude",
  lead_model: null,
  lead_effort: null,
  review: true,
  fallback: true,
  check_command: null,
  check_exit: null,
  summary: null,
  error: null,
  worktree_id: null,
  tasks: [],
  ...more,
});
let plans: Plan[] = [
  plan("p1", "Add a dark theme to the settings page, with tests", {
    summary:
      "The colors move into variables first. Then the page gets a switch, and tests cover both themes.",
    tasks: [
      task("colors", "Move the colors into variables", "codex"),
      task("switch", "Add the theme switch to Settings", "claude", {
        depends_on: ["colors"],
      }),
      task("tests", "Test both themes", "muse", { depends_on: ["switch"] }),
      task("docs", "List the pages that still use fixed colors", "muse", {
        access: "read",
        files: [],
      }),
    ],
  }),
  plan("p2", "Make search ignore accents", {
    status: "READY",
    worktree_id: "w1",
    check_command: "npm test",
    check_exit: 0,
    tasks: [
      task("search", "Compare names without accents", "claude", {
        status: "DONE",
        note: "Codex CLI reached its plan limit. Claude Code took over.",
        summary: "Search folds accents before it compares. Three tests added.",
      }),
    ],
  }),
  plan("p3", "Speed up the first load", {
    status: "PAUSED",
    worktree_id: "w1",
    tasks: [
      task("images", "Load the images later", "codex", {
        status: "DONE",
        summary: "Images below the first screen load when they are near.",
      }),
      task("fonts", "Ship one font file", "muse", {
        status: "FAILED",
        note: "Claude Code still asks for changes: the bold weight is missing.",
      }),
    ],
  }),
];
const [darkTheme] = plans;
if (empty) plans = [];
const startedAt = new WeakMap<PlanTask, number>();
/** In the tour an approved plan runs to its end, one task after the other. */
function advance(p: Plan) {
  for (const t of p.tasks) {
    if (t.status !== "RUNNING") continue;
    if (!startedAt.has(t)) startedAt.set(t, Date.now());
    if (Date.now() - startedAt.get(t)! < 1900) continue;
    t.status = "DONE";
  }
  const done = (key: string) =>
    p.tasks.find((t) => t.key === key)?.status === "DONE";
  for (const t of p.tasks)
    if (t.status === "WAITING" && t.depends_on.every(done))
      t.status = "RUNNING";
  if (p.tasks.every((t) => t.status === "DONE")) {
    trees.unshift({ ...trees[0]!, id: `w${p.id}`, project_id: p.project_id });
    Object.assign(p, {
      status: "READY",
      worktree_id: `w${p.id}`,
      check_command: "npm test",
      check_exit: 0,
    });
  }
}
const count = (tasks: number) => ({
  tasks,
  input_tokens: tasks * 41830,
  output_tokens: tasks * 3120,
});
const hours = (n: number) => new Date(Date.now() + n * 3600000).toISOString();
const usageCards = (): UsageCard[] =>
  agentRows
    .filter((a) => a.state === "connected")
    .map((a) => ({
      agent_id: a.id,
      name: a.name,
      limits:
        a.id === "claude"
          ? null
          : {
              plan: a.id === "codex" ? "plus" : null,
              windows: [
                {
                  minutes: 300,
                  label: null,
                  used_percent: a.id === "codex" ? 100 : 12,
                  resets_at: hours(3),
                },
                {
                  minutes: 10080,
                  label: null,
                  used_percent: a.id === "codex" ? 64 : 22,
                  resets_at: hours(90),
                },
              ],
            },
      source:
        a.id === "codex"
          ? "codex app-server"
          : a.id === "muse"
            ? "muse usage"
            : null,
      checked_at: a.id === "claude" ? null : hours(0),
      can_read: a.id !== "claude",
      error: false,
      counted: { today: count(3), week: count(17), month: count(52) },
    }));
const speech = {
  ready: false,
  downloading: false,
  received: 0,
  size: 574041195,
  error: null,
};
if (empty) projects = [];
let runs: Run[] = [
  {
    id: "r1",
    project_id: "hive",
    worktree_id: "w1",
    command: "npm test",
    command_redacted: false,
    cwd: "/Users/sara/.the-hive/worktrees/r1",
    status: "RUNNING",
    reason: null,
    exit_code: null,
    created_at: new Date(Date.now() - 90000).toISOString(),
    started_at: new Date(Date.now() - 85000).toISOString(),
    ended_at: null,
    log_size: 88,
    log_truncated: false,
    agent_id: null,
    access: null,
    parent_run_id: null,
    summary: null,
    failure: null,
    input_tokens: null,
    output_tokens: null,
    may_delegate: false,
    model: null,
    effort: null,
    remote_device_id: null,
    skill_name: null,
  },
  {
    id: "r2",
    project_id: "hive",
    worktree_id: null,
    command: "npm run lint",
    command_redacted: false,
    cwd: "/Users/sara/The Hive",
    status: "COMPLETED",
    reason: null,
    exit_code: 0,
    created_at: new Date(Date.now() - 3600000).toISOString(),
    started_at: new Date(Date.now() - 3500000).toISOString(),
    ended_at: new Date(Date.now() - 3400000).toISOString(),
    log_size: 40,
    log_truncated: false,
    agent_id: null,
    access: null,
    parent_run_id: null,
    summary: null,
    failure: null,
    input_tokens: null,
    output_tokens: null,
    may_delegate: false,
    model: null,
    effort: null,
    remote_device_id: null,
    skill_name: null,
  },
  {
    id: "r3",
    project_id: "hive",
    worktree_id: null,
    command: "npm run build",
    command_redacted: false,
    cwd: "/Users/sara/The Hive",
    status: "FAILED",
    reason: "spawn_failed",
    exit_code: 1,
    created_at: new Date(Date.now() - 7200000).toISOString(),
    started_at: new Date(Date.now() - 7100000).toISOString(),
    ended_at: new Date(Date.now() - 7000000).toISOString(),
    log_size: 62,
    log_truncated: false,
    agent_id: null,
    access: null,
    parent_run_id: null,
    summary: null,
    failure: null,
    input_tokens: null,
    output_tokens: null,
    may_delegate: false,
    model: null,
    effort: null,
    remote_device_id: null,
    skill_name: null,
  },
];
if (empty) runs = [];
// Some of the library, see apps/runner/skills.
let searchStatus: SearchStatus = { state: "signed_out", error: null };
/** Made-up numbers of a made-up shop. */
function searchReport(site: string, days: number): SearchReport {
  const at = (n: number) =>
    new Date(Date.now() - (n + 3) * 86_400_000).toISOString().slice(0, 10);
  const by_day = Array.from({ length: days }, (_, n) => {
    const wave = 1 + 0.25 * Math.sin((n / 7) * Math.PI * 2) + n / days / 3;
    return {
      date: at(days - 1 - n),
      clicks: Math.round(42 * wave + ((n * 7) % 9)),
      impressions: Math.round(1350 * wave + ((n * 131) % 210)),
    };
  });
  const row = (
    key: string,
    clicks: number,
    impressions: number,
    position: number,
    old: [number, number, number] | null,
  ) => ({
    key,
    clicks,
    impressions,
    position,
    ctr: clicks / impressions,
    before: old && {
      clicks: old[0],
      impressions: old[1],
      position: old[2],
      ctr: old[0] / old[1],
    },
  });
  const clicks = by_day.reduce((n, d) => n + d.clicks, 0),
    impressions = by_day.reduce((n, d) => n + d.impressions, 0);
  return {
    site,
    days,
    from: at(days - 1),
    to: at(0),
    now: { clicks, impressions, ctr: clicks / impressions, position: 11.4 },
    before: {
      clicks: Math.round(clicks * 0.86),
      impressions: Math.round(impressions * 0.93),
      ctr: (clicks * 0.86) / (impressions * 0.93),
      position: 12.7,
    },
    by_day,
    queries: [
      row("storefront", 312, 640, 1.2, [298, 610, 1.2]),
      row("light running shoes", 184, 5210, 6.8, [96, 4120, 9.4]),
      row("أحذية جري خفيفة", 121, 2480, 5.1, [88, 2215, 6.3]),
      row("trail shoes women", 64, 3890, 11.2, [102, 4010, 8.9]),
      row("how to clean running shoes", 41, 6120, 8.7, null),
      row("summer sale shoes", 9, 1430, 14.6, [77, 3920, 5.2]),
    ],
    pages: [
      row("https://storefront.example/", 402, 9120, 7.9, [371, 8800, 8.1]),
      row(
        "https://storefront.example/shoes",
        288,
        11240,
        8.8,
        [190, 9410, 10.6],
      ),
      row("https://storefront.example/care", 41, 6120, 8.7, null),
      row("https://storefront.example/summer", 12, 1610, 14.1, [98, 4300, 5.4]),
    ],
  };
}
let adsStatus: SearchStatus = { state: "signed_out", error: null };
const adsAccounts: AdsAccount[] = [
  {
    id: "1234567890",
    name: "Storefront Egypt",
    currency: "EGP",
    zone: "Africa/Cairo",
    manager: "Nile Media",
  },
  {
    id: "9876543210",
    name: "Storefront US",
    currency: "USD",
    zone: "America/New_York",
    manager: null,
  },
];
/** Made-up numbers of a made-up shop spending money. */
function adsReport(accountId: string, days: number): AdsReport {
  const account =
    adsAccounts.find((a) => a.id === accountId) ?? adsAccounts[0]!;
  const at = (n: number) =>
    new Date(Date.now() - (n + 3) * 86_400_000).toISOString().slice(0, 10);
  const by_day = Array.from({ length: days }, (_, n) => {
    const wave = 1 + 0.25 * Math.sin((n / 7) * Math.PI * 2) + n / days / 3;
    const conversions = Math.round(9 * wave + ((n * 3) % 5));
    return {
      date: at(days - 1 - n),
      cost: Math.round(1800 * wave + ((n * 97) % 300)),
      clicks: Math.round(140 * wave + ((n * 11) % 40)),
      conversions: n % 9 === 4 ? conversions + 0.5 : conversions,
    };
  });
  const sum = (k: "cost" | "clicks" | "conversions") =>
    by_day.reduce((n, d) => n + d[k], 0);
  const now = {
    cost: sum("cost"),
    clicks: sum("clicks"),
    impressions: sum("clicks") * 34,
    conversions: sum("conversions"),
    value: sum("conversions") * 420,
  };
  const before = {
    cost: Math.round(now.cost * 0.88),
    clicks: Math.round(now.clicks * 0.91),
    impressions: Math.round(now.impressions * 0.94),
    conversions: Math.round(now.conversions * 0.82),
    value: Math.round(now.value * 0.8),
  };
  const campaign = (
    id: string,
    name: string,
    status: string,
    kind: string,
    cost: number,
    clicks: number,
    conversionsOf: number,
    old: [number, number, number] | null,
  ) => ({
    id,
    name,
    status,
    kind,
    cost,
    clicks,
    impressions: clicks * 34,
    conversions: conversionsOf,
    value: conversionsOf * 420,
    before: old && {
      cost: old[0],
      clicks: old[1],
      impressions: old[1] * 34,
      conversions: old[2],
      value: old[2] * 420,
    },
  });
  return {
    account,
    days,
    from: at(days - 1),
    to: at(0),
    now,
    before,
    by_day,
    campaigns: [
      campaign(
        "c1",
        "أحذية جري - عروض الصيف",
        "ENABLED",
        "search",
        Math.round(now.cost * 0.42),
        Math.round(now.clicks * 0.4),
        Math.round(now.conversions * 0.45),
        [
          Math.round(now.cost * 0.36),
          Math.round(now.clicks * 0.34),
          Math.round(now.conversions * 0.38),
        ],
      ),
      campaign(
        "c2",
        "Trail shoes women",
        "ENABLED",
        "search",
        Math.round(now.cost * 0.23),
        Math.round(now.clicks * 0.25),
        Math.round(now.conversions * 0.2),
        [
          Math.round(now.cost * 0.27),
          Math.round(now.clicks * 0.28),
          Math.round(now.conversions * 0.26),
        ],
      ),
      campaign(
        "c3",
        "Old summer sale",
        "PAUSED",
        "shopping",
        Math.round(now.cost * 0.08),
        Math.round(now.clicks * 0.07),
        0,
        [Math.round(now.cost * 0.12), Math.round(now.clicks * 0.11), 2],
      ),
      campaign(
        "c4",
        "New care guide",
        "ENABLED",
        "search",
        Math.round(now.cost * 0.05),
        Math.round(now.clicks * 0.06),
        Math.round(now.conversions * 0.04),
        null,
      ),
    ],
    searches: [
      {
        key: "light running shoes",
        cost: Math.round(now.cost * 0.18),
        clicks: Math.round(now.clicks * 0.17),
        impressions: Math.round(now.clicks * 0.17) * 34,
        conversions: Math.round(now.conversions * 0.19),
        value: Math.round(now.conversions * 0.19) * 420,
      },
      {
        key: "أحذية جري خفيفة",
        cost: Math.round(now.cost * 0.11),
        clicks: Math.round(now.clicks * 0.12),
        impressions: Math.round(now.clicks * 0.12) * 34,
        conversions: Math.round(now.conversions * 0.13),
        value: Math.round(now.conversions * 0.13) * 420,
      },
      {
        key: "cheap summer shoes",
        cost: Math.round(now.cost * 0.07),
        clicks: Math.round(now.clicks * 0.09),
        impressions: Math.round(now.clicks * 0.09) * 34,
        conversions: 0,
        value: 0,
      },
    ],
  };
}
let skillList: Skill[] = [
  {
    id: "ads-results",
    name: "Read the Google Ads results",
    category: "Technical",
    what: "Says where the money goes, which searches bring nothing and what to change, from your own numbers.",
    ask: "Tell me where money is lost and what to change first",
    url: false,
    check: false,
    search: false,
    ads: true,
    source: null,
    added: false,
  },
  {
    id: "search-results",
    name: "Read the Search Console results",
    category: "Technical",
    what: "Says what rose, what fell and which pages are close to more visits, from your own numbers.",
    ask: "Tell me what to work on first, from these results",
    url: false,
    check: true,
    search: true,
    source: null,
    added: false,
  },
  {
    id: "fix-check",
    name: "Fix the problems of a site check",
    category: "Technical",
    what: "Finds where each problem comes from and fixes it, or writes the exact change.",
    ask: "Fix the problems this check found",
    url: false,
    check: true,
    search: false,
    source: null,
    added: false,
  },
  {
    id: "seo-audit",
    name: "Full SEO review",
    category: "Technical",
    what: "Goes over a site and lists what to do first, with reasons.",
    ask: "Review this site and tell me what to fix first",
    url: true,
    source: {
      repo: "coreyhaines31/marketingskills",
      commit: "52e78c716af775e50b80f72025413872aa0b09b5",
      path: "skills/seo-audit/SKILL.md",
      author: "Corey Haines",
      license: "MIT",
    },
    check: true,
    search: true,
    added: false,
  },
  {
    id: "schema",
    name: "Structured data",
    category: "Technical",
    what: "Writes the JSON-LD that tells search engines what a page is about.",
    ask: "Write the structured data for this page",
    url: true,
    source: {
      repo: "coreyhaines31/marketingskills",
      commit: "52e78c716af775e50b80f72025413872aa0b09b5",
      path: "skills/schema/SKILL.md",
      author: "Corey Haines",
      license: "MIT",
    },
    check: false,
    search: true,
    added: false,
  },
  {
    id: "content-strategy",
    name: "Content plan",
    category: "Plan",
    what: "Picks subjects worth writing about and puts them in order.",
    ask: "Plan three months of articles for ",
    url: true,
    source: {
      repo: "coreyhaines31/marketingskills",
      commit: "52e78c716af775e50b80f72025413872aa0b09b5",
      path: "skills/content-strategy/SKILL.md",
      author: "Corey Haines",
      license: "MIT",
    },
    check: true,
    search: true,
    added: false,
  },
  {
    id: "article-outline",
    name: "Outline of an article",
    category: "Plan",
    what: "Titles, sections and the facts to collect before writing.",
    ask: "Outline an article about ",
    url: false,
    check: false,
    search: true,
    source: null,
    added: false,
  },
  {
    id: "arabic-article",
    name: "Arabic article",
    category: "Arabic",
    what: "A full article in clear Arabic, with title, description and address.",
    ask: "اكتب مقالًا عن ",
    url: false,
    check: false,
    search: true,
    source: null,
    added: false,
  },
  {
    id: "arabic-titles",
    name: "Arabic titles and descriptions",
    category: "Arabic",
    what: "Page titles and descriptions at the right length, based on the page.",
    ask: "اكتب عنوانًا ووصفًا لهذه الصفحة",
    url: true,
    check: false,
    search: true,
    source: null,
    added: false,
  },
  {
    id: "business-profile",
    name: "Google Business posts and replies",
    category: "Local",
    what: "Posts, replies to reviews, and the description of the business.",
    ask: "Write a reply to this review: ",
    url: false,
    check: false,
    search: true,
    source: null,
    added: false,
  },
  {
    id: "ai-seo",
    name: "Visible in AI answers",
    category: "AI answers",
    what: "What helps ChatGPT, Gemini and others to find and quote a page.",
    ask: "How can AI tools quote this page more often?",
    url: true,
    source: {
      repo: "coreyhaines31/marketingskills",
      commit: "52e78c716af775e50b80f72025413872aa0b09b5",
      path: "skills/ai-seo/SKILL.md",
      author: "Corey Haines",
      license: "MIT",
    },
    check: false,
    search: true,
    added: false,
  },
];
const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60000).toISOString();
const checkResult: NonNullable<SiteCheck["report"]> = {
  pages: Array.from({ length: 14 }, (_, n) => ({
    url: `https://storefront.example/${n || ""}`,
    status: 200,
  })),
  more: false,
  problems: [
    {
      id: "broken",
      level: "high",
      title: "Links that lead nowhere",
      why: "Visitors reach an error page, and a search engine stops there.",
      fix: "Correct the link, or send the old address to the page that took its place.",
      pages: [
        {
          url: "https://storefront.example/summer",
          detail: "Error 404. Linked from https://storefront.example/",
        },
      ],
      count: 1,
    },
    {
      id: "description",
      level: "medium",
      title: "Pages without a description",
      why: "Google can use this text under the title. Without it, Google picks some words from the page.",
      fix: "Write one or two sentences for each page that say what a visitor finds there.",
      pages: [
        { url: "https://storefront.example/shoes", detail: "" },
        { url: "https://storefront.example/عروض", detail: "عروض نهاية العام" },
        { url: "https://storefront.example/contact", detail: "" },
      ],
      count: 3,
    },
    {
      id: "sitemap",
      level: "medium",
      title: "No sitemap",
      why: "A sitemap tells search engines which pages the site has.",
      fix: "Add a sitemap.xml with the pages that people should find.",
      pages: [{ url: "https://storefront.example/", detail: "" }],
      count: 1,
    },
    {
      id: "alt",
      level: "low",
      title: "Pictures without alternative text",
      why: "People who cannot see a picture, and Google Images, depend on this text.",
      fix: "Describe each picture that says something. Leave the text empty for decoration.",
      pages: [
        { url: "https://storefront.example/shoes", detail: "6 pictures" },
      ],
      count: 1,
    },
  ],
};
const siteCheck = (id: string, url: string, minutes: number): SiteCheck => ({
  id,
  url,
  status: "COMPLETED",
  error: null,
  created_at: ago(minutes),
  ended_at: ago(minutes),
  pages_seen: checkResult.pages.length,
  report: checkResult,
});
let checks: SiteCheck[] = empty
  ? []
  : [
      siteCheck("c1", "https://storefront.example/", 12),
      {
        ...siteCheck("c2", "https://old-shop.example/", 1500),
        status: "FAILED",
        error: "Could not connect to this site",
        pages_seen: 0,
        report: null,
      },
    ];
const seoAnswers: Record<string, string> = {};
let terms: TerminalInfo[] = [];
const terminalOutput: Record<string, string> = {};
const typed: Record<string, string> = {};
const answers: Record<string, string> = {
  "git status":
    "On branch main\r\nChanges not staged for commit:\r\n\t\x1b[31mmodified:   src/App.tsx\x1b[0m\r\n",
};
const prompt = "\x1b[34mstorefront\x1b[0m $ ";
const testLog = [
  "> storefront@1.4.0 test",
  "PASS src/cart.test.ts",
  "PASS src/checkout.test.ts",
  "PASS src/App.test.tsx",
  "Tests: 24 passed, 24 total",
];
const age = (r: Run) => Date.now() - Date.parse(r.started_at!);
/** A line every 700 ms, as if the command were running. */
const logOf = (r: Run) =>
  testLog
    .slice(0, r.ended_at ? undefined : Math.floor(age(r) / 700))
    .map((line) => line + "\n")
    .join("");
const trees: Worktree[] = [
  {
    id: "w1",
    project_id: "hive",
    run_id: "r1",
    path: "/Users/sara/.the-hive/worktrees/r1",
    branch: "the-hive/r1",
    base_commit: "0123456789abcdef",
    created_at: new Date().toISOString(),
  },
];
const changes = [
  { path: "src/App.tsx", old_path: null, change: "modified" },
  { path: "src/new.ts", old_path: null, change: "added" },
  { path: "README.md", old_path: null, change: "untracked" },
];
const diff =
  "diff --git a/src/App.tsx b/src/App.tsx\n@@ -1,3 +1,4 @@\n import React from 'react';\n+import { useTheme } from './theme';\n-const text = '#20212b';\n+const text = useTheme().text;\n";
Object.assign(globalThis, { isTauri: true });
const out = { email: null, name: null, device: null, error: null };
const agentRows = [
  {
    id: "codex",
    name: "Codex CLI",
    installed: true,
    path: "/opt/homebrew/bin/codex",
    version: "0.171.0",
    supported: true,
    state: "not_connected",
    install_command: null,
    connected_at: null,
    problem: null,
  },
  {
    id: "claude",
    name: "Claude Code",
    installed: true,
    path: "/opt/homebrew/bin/claude",
    version: "2.1.330",
    supported: true,
    state: "not_connected",
    install_command: null,
    connected_at: null,
    problem: null,
  },
  {
    id: "muse",
    name: "Muse Code",
    installed: true,
    path: "/Users/sara/.local/bin/muse",
    version: "1.5.1",
    supported: true,
    state: "not_connected",
    install_command: null,
    connected_at: null,
    problem: null,
  },
  {
    id: "agy",
    name: "Antigravity",
    installed: true,
    path: "/Users/sara/.local/bin/agy",
    version: "1.6.3",
    supported: true,
    state: "connected",
    install_command:
      "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    connected_at: null,
    problem: null,
  },
] as Agent[];
for (const a of agentRows)
  Object.assign(a, {
    installed: true,
    state: "connected",
    install_command: null,
  });
const signed: Record<string, number> = {};
const tests: Record<string, { at: number; agent: string }> = {};
let account: Record<string, unknown> = {
  state: "signed_in",
  email: "sara@example.com",
  name: "Sara",
  device: "This device",
};
let remote = {
  signed_in: true,
  device: "This device",
  connected: true,
  policy: "read_only" as "read_only" | "standard",
  phones: [] as {
    id: string;
    name: string;
    platform: "ios" | "android";
    paired_at: string;
  }[],
  projects: projects.map((p) => ({ id: p.id, name: p.name, enabled: false })),
  pairing: null as null | {
    state: "waiting" | "confirm" | "failed";
    offer: string | null;
    expires_at: string;
    phone: { name: string; platform: "ios" | "android" } | null;
    error: "expired" | "wrong_proof" | "offline" | null;
  },
};

const renderBase = {
  id: "",
  project_id: projects[0]?.id ?? "",
  status: "RUNNING",
  reason: null,
  exit_code: null,
  created_at: new Date(Date.now() - 95_000).toISOString(),
  started_at: new Date(Date.now() - 95_000).toISOString(),
  ended_at: null,
  progress: 0,
  problem: null,
  file: null,
  bytes: null,
  width: null,
  height: null,
  duration_ms: null,
  checked: false,
  saved: false,
  expires_at: null,
  summary: null,
  title: "",
  job: { kind: "remotion", composition: "Launch", format: "mp4" },
} satisfies Render as Render;
let lookedAt = 0;
let renders: Render[] = empty
  ? []
  : [
      { ...renderBase, id: "r3", title: "Render Launch", progress: 41 },
      {
        ...renderBase,
        id: "r2",
        title: "Render cube.blend",
        job: {
          kind: "blender",
          file: "/Users/sara/Shop/cube.blend",
          frame: null,
        },
        status: "COMPLETED",
        exit_code: 0,
        started_at: new Date(Date.now() - 900_000).toISOString(),
        ended_at: new Date(Date.now() - 512_000).toISOString(),
        progress: 100,
        file: "cube.mp4",
        bytes: 18_400_000,
        width: 1920,
        height: 1080,
        duration_ms: 12_000,
        checked: true,
      },
      {
        ...renderBase,
        id: "r1",
        title: "Render film.mp4",
        job: {
          kind: "command",
          command: "node render.mjs",
          output: "out/film.mp4",
        },
        status: "FAILED",
        problem: "no_output",
        exit_code: 0,
        started_at: new Date(Date.now() - 1_900_000).toISOString(),
        ended_at: new Date(Date.now() - 1_860_000).toISOString(),
      },
      ...[
        "The Hive symbol on a light wall, tall picture",
        "A poster with the symbol, wide",
        "The symbol on a dark table",
      ].map((prompt, n) => ({
        ...renderBase,
        id: `i${n}`,
        job: {
          kind: "image" as const,
          prompt,
          model: null,
          pictures: [],
          of: null,
          change: false,
        },
        status: n === 2 ? ("FAILED" as const) : ("COMPLETED" as const),
        problem: n === 2 ? ("limit" as const) : null,
        summary: n === 2 ? "429 RESOURCE_EXHAUSTED" : null,
        ended_at: new Date().toISOString(),
        file: n === 2 ? null : `${prompt.split(",")[0]}.jpg`,
        bytes: 505_650,
        width: n ? 1248 : 832,
        height: n ? 832 : 1248,
        checked: n !== 2,
        saved: n === 1,
        expires_at: n === 0 ? hours(6 * 24 - 2) : null,
      })),
    ];
/** Stands for a frame of the video. */
function drawFrame(width = 960, height = 540) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#e9ebf5";
  c.fillRect(0, 0, width, height);
  const [x, y, w, h] = markViewBox.split(" ").map(Number);
  const scale = 260 / h!;
  c.translate(
    width / 2 - (x! + w! / 2) * scale,
    height / 2 - (y! + h! / 2) * scale,
  );
  c.scale(scale, scale);
  c.fillStyle = "#75BCE8";
  c.fill(new Path2D(markBlue));
  c.fillStyle = "#7868C6";
  c.fill(new Path2D(markPurple));
  return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
}

mockIPC(async (cmd, payload) => {
  if (cmd === "search_connect")
    return (searchStatus = { state: "waiting", error: null });
  if (cmd === "ads_connect")
    return (adsStatus = { state: "waiting", error: null });
  if (cmd.startsWith("account_")) {
    if (cmd === "account_sign_in" || cmd === "account_google")
      account = {
        state: "signed_in",
        email: "you@example.com",
        name: "Your account",
        device: "This device",
      };
    if (cmd === "account_sign_out" || cmd === "account_cancel")
      account = { ...out, state: "signed_out" };
    return account;
  }
  if (cmd === "projects_list") return projects;
  if (cmd === "projects_add") {
    const path = (payload as { path: string }).path;
    projects = [
      ...projects,
      {
        id: path,
        name: path.split(/[\\/]/).pop() || path,
        root_path: path,
        default_branch: "main",
        remote_enabled: 0,
        git: true,
      },
    ];
    return projects.at(-1);
  }
  if (cmd === "projects_remove") return;
  if (cmd === "disk_access") return empty ? null : false;
  if (cmd === "speech_status") {
    if (speech.downloading) {
      speech.received = Math.min(speech.size, speech.received + 6e7);
      speech.ready = speech.received === speech.size;
      speech.downloading = !speech.ready;
    }
    return { ...speech };
  }
  if (cmd === "speech_download") return void (speech.downloading = true);
  if (cmd === "speech_stop") return void (speech.downloading = false);
  if (cmd === "speech_remove")
    return void Object.assign(speech, { ready: false, received: 0 });
  if (cmd === "speech_text") return "ضيف صفحة login جديدة وشغل الاختبارات";
  if (cmd === "open_privacy" || cmd === "open_install") return;
  if (cmd === "pick_file")
    return (payload as { kind: string }).kind === "blend"
      ? "/Users/sara/Shop/cube.blend"
      : "/Users/sara/Shop/launch.mov";
  if (cmd === "pick_pictures")
    return ["/Users/sara/Pictures/logo.png", "/Users/sara/Pictures/cup.jpg"];
  if (cmd === "folder_pictures")
    return {
      name: (payload as { project: string | null }).project
        ? "Shop"
        : "Summer campaign",
      pictures: Array.from(
        { length: 14 },
        (_, n) => `/Users/sara/Pictures/photo ${n + 1}.jpg`,
      ),
      more: false,
    };
  if (cmd === "read_reference")
    return Uint8Array.from(atob(drawFrame(480, 480)!), (x) => x.charCodeAt(0))
      .buffer;
  if (cmd === "download_picture")
    return Object.assign(
      renders.find((r) => r.id === (payload as { id: string }).id)!,
      { saved: true, expires_at: null },
    );
  if (cmd === "open_render") return;
  if (cmd === "read_picture") {
    const made = renders.find((r) => r.id === (payload as { id: string }).id);
    return Uint8Array.from(
      atob(drawFrame(made?.width ?? 960, made?.height ?? 540)!),
      (x) => x.charCodeAt(0),
    ).buffer;
  }
  if (cmd === "pick_folder") return "/Users/sara/New Project";
  if (cmd === "runner_status")
    return {
      state: "running",
      version: "preview",
      data_location: "Browser preview, nothing is saved",
    };
  if (cmd === "update_status")
    return {
      state: "idle",
      current: "1.0.0",
      version: null,
      progress: null,
      checked_at: Date.now(),
      auto: true,
      store: false,
      error: null,
    };
  if (cmd === "update_check" || cmd === "update_install") return;
  if (cmd === "update_set_auto")
    return {
      state: "idle",
      current: "1.0.0",
      version: null,
      progress: null,
      checked_at: Date.now(),
      auto: (payload as { enabled: boolean }).enabled,
      store: false,
      error: null,
    };
  if (cmd !== "runner_request") return;
  const { method, fields } = payload as {
    method: string;
    fields: Record<string, unknown>;
  };
  if (method === "remote.status") return structuredClone(remote);
  if (method === "remote.pair_start") {
    remote.pairing = {
      state: "waiting",
      offer: JSON.stringify({ version: 1, code: "preview-pairing-offer" }),
      expires_at: new Date(Date.now() + 90000).toISOString(),
      phone: null,
      error: null,
    };
    setTimeout(() => {
      if (remote.pairing?.state === "waiting")
        remote.pairing = {
          ...remote.pairing,
          state: "confirm",
          phone: { name: "Sara's iPhone", platform: "ios" },
        };
    }, 4000);
    return structuredClone(remote);
  }
  if (method === "remote.pair_cancel") {
    remote.pairing = null;
    return structuredClone(remote);
  }
  if (method === "remote.pair_answer") {
    if (fields.accept)
      remote.phones.push({
        id: "phone-sara",
        name: "Sara's iPhone",
        platform: "ios",
        paired_at: new Date().toISOString(),
      });
    remote.pairing = null;
    return structuredClone(remote);
  }
  if (method === "remote.remove_phone") {
    remote.phones = remote.phones.filter((p) => p.id !== fields.phoneId);
    return structuredClone(remote);
  }
  if (method === "remote.set_policy") {
    remote.policy = fields.policy as "read_only" | "standard";
    return structuredClone(remote);
  }
  if (method === "remote.set_project") {
    remote.projects = remote.projects.map((p) =>
      p.id === fields.projectId ? { ...p, enabled: !!fields.enabled } : p,
    );
    return structuredClone(remote);
  }
  if (method === "terminal.list") return [...terms];
  if (method === "terminal.open") {
    const t = {
      id: `t${Date.now()}`,
      project_id: String(fields.projectId),
      worktree_id: null,
      title: "Shell",
      cwd: "/Users/sara/storefront",
      exited: false,
      exit_code: null,
    };
    terms.push(t);
    terminalOutput[t.id] = prompt;
    return t;
  }
  if (method === "terminal.read") {
    const t = terms.find((x) => x.id === fields.terminalId);
    const after = Number(fields.after) || 0;
    const read = () => terminalOutput[String(fields.terminalId)] || "";
    // The runner waits for output too. Without this the page reads in a spin.
    for (let i = 0; i < 40 && read().length <= after; i++)
      await new Promise((done) => setTimeout(done, 50));
    const output = read();
    return {
      data: output.slice(after),
      next: output.length,
      truncated: false,
      exited: t?.exited || false,
      exit_code: t?.exit_code ?? null,
    };
  }
  if (method === "terminal.write") {
    const id = String(fields.terminalId),
      data = String(fields.data);
    for (const key of data) {
      if (key === "\r") {
        const answer = answers[typed[id] ?? ""] ?? "";
        terminalOutput[id] += `\r\n${answer}${prompt}`;
        typed[id] = "";
      } else {
        typed[id] = (typed[id] ?? "") + key;
        terminalOutput[id] += key;
      }
    }
    return { ok: true };
  }
  if (method === "terminal.close")
    terms = terms.filter((x) => x.id !== fields.terminalId);
  if (method === "terminal.resize" || method === "terminal.close")
    return { ok: true };
  if (method === "runs.list") {
    for (const r of runs) {
      if (r.status === "RUNNING" && r.id !== "r1" && age(r) > 4200)
        Object.assign(r, {
          status: "COMPLETED",
          exit_code: 0,
          ended_at: new Date().toISOString(),
        });
      r.log_size = logOf(r).length;
    }
    return runs;
  }
  if (method === "runs.start") {
    const id = `r${Date.now()}`;
    if (fields.isolated)
      trees.unshift({
        id: `w${id}`,
        project_id: String(fields.projectId),
        run_id: id,
        path: `/Users/sara/.the-hive/worktrees/${id}`,
        branch: `the-hive/${id.slice(-8)}`,
        base_commit: "0123456789abcdef",
        created_at: new Date().toISOString(),
      });
    const r: Run = {
      id,
      project_id: String(fields.projectId),
      worktree_id: fields.isolated ? `w${id}` : null,
      command: String(fields.command),
      command_redacted: false,
      cwd: "/Users/sara/storefront",
      status: "RUNNING",
      reason: null,
      exit_code: null,
      created_at: new Date().toISOString(),
      started_at: new Date().toISOString(),
      ended_at: null,
      log_size: 0,
      log_truncated: false,
      agent_id: null,
      access: null,
      parent_run_id: null,
      summary: null,
      failure: null,
      input_tokens: null,
      output_tokens: null,
      may_delegate: false,
      model: null,
      effort: null,
      remote_device_id: null,
      skill_name: null,
    };
    runs.unshift(r);
    return r;
  }
  if (method === "runs.log") {
    const run = runs.find((x) => x.id === fields.runId);
    const agentText = (globalThis as any).__agentLogs?.[String(fields.runId)];
    if (agentText) {
      const after = Number(fields.after) || 0;
      return {
        data: agentText.slice(after),
        next: agentText.length,
        size: agentText.length,
      };
    }
    const render = renders.find((x) => x.id === fields.runId);
    const text = run
      ? logOf(run)
      : !render || render.job.kind === "command"
        ? "Loading the scene\nDone in 38 s\n"
        : Array.from(
            { length: Math.max(1, Math.round(render.progress / 10)) },
            (_, n) => `Rendered ${(n + 1) * 90}/900\n`,
          ).join("");
    return {
      data: text.slice(Number(fields.after) || 0),
      next: text.length,
      size: text.length,
    };
  }
  if (method === "runs.cancel") {
    const r = runs.find((x) => x.id === fields.runId);
    if (r) r.status = "CANCELLED";
    return r;
  }
  if (method === "runs.remove") {
    runs = runs.filter((x) => x.id !== fields.runId);
    return { removed: true };
  }
  if (method === "worktrees.list") return trees;
  if (method === "git.status")
    return {
      branch: fields.worktreeId ? "the-hive/r1" : "main",
      head: "012345",
      base: "012345",
      files: changes,
      truncated: false,
    };
  if (method === "git.diff")
    return { text: diff, truncated: false, binary: false };
  if (method === "worktrees.remove")
    return fields.discard
      ? { removed: true }
      : Promise.reject({
          code: "WORKTREE_HAS_WORK",
          message: "This worktree has changes.",
        });
  if (method === "agents.list")
    return agentRows.map((a) => ({
      ...a,
      models:
        a.id === "claude"
          ? [
              "Fable 5.2",
              "Opus 5.6",
              "Opus 5.5",
              "Opus 5",
              "Sonnet 5.6",
              "Haiku 5.5",
            ].map((name) => ({
              id: `claude-${name.toLowerCase().replace(/[ .]/g, "-")}`,
              name,
            }))
          : a.id === "agy"
            ? ["Gemini Helium (High)", "Gemini Helium (Low)"].map((name) => ({
                id: name.toLowerCase().replace(/[ ()]+/g, "-"),
                name,
              }))
            : [],
      efforts:
        a.id === "claude" ? ["low", "medium", "high", "xhigh", "max"] : [],
    }));
  if (method === "agents.check") {
    const id = String(fields.agentId);
    return {
      installed: agentRows.find((a) => a.id === id)?.installed || false,
      signed_in: !!signed[id],
    };
  }
  if (method === "agents.sign_in") {
    const id = String(fields.agentId),
      t = {
        id: `sign-${Date.now()}`,
        project_id: null,
        worktree_id: null,
        title: "Sign in",
        cwd: "/Users/sara",
        exited: false,
        exit_code: null,
      };
    terms.push(t as any);
    terminalOutput[t.id] =
      "Starting sign-in…\r\nComplete sign-in in the provider program.\r\n";
    signed[id] = 0;
    setTimeout(() => {
      signed[id] = 1;
    }, 3000);
    return t;
  }
  if (method === "agents.test") {
    const id = `test-${Date.now()}`;
    tests[id] = { at: Date.now(), agent: String(fields.agentId) };
    return { testId: id };
  }
  if (method === "agents.test_result") {
    const t = tests[String(fields.testId)];
    return {
      done: !!t && Date.now() - t.at > 2000,
      ok: true,
      text: "The agent is ready.",
      failure: null,
    };
  }
  if (method === "agents.connect") {
    const a = agentRows.find((a) => a.id === fields.agentId)!;
    a.state = "connected";
    a.connected_at = new Date().toISOString();
    return a;
  }
  if (method === "agents.disconnect") {
    const a = agentRows.find((a) => a.id === fields.agentId)!;
    a.state = "not_connected";
    a.connected_at = null;
    return a;
  }
  if (method === "tasks.start") {
    const id = `agent-${Date.now()}`,
      other = agentRows.find(
        (a) => a.id !== fields.agentId && a.state === "connected",
      );
    const r: Run = {
      id,
      project_id: String(fields.projectId),
      worktree_id: fields.access === "edit" ? `w${id}` : null,
      command: String(fields.prompt),
      command_redacted: false,
      cwd: "/Users/sara/storefront",
      status: "COMPLETED",
      reason: null,
      exit_code: 0,
      created_at: new Date().toISOString(),
      started_at: new Date().toISOString(),
      ended_at: new Date().toISOString(),
      log_size: 90,
      log_truncated: false,
      agent_id: String(fields.agentId),
      access: fields.access as "read" | "edit",
      parent_run_id: null,
      summary: "Reviewed the project and completed the requested task.",
      failure: null,
      input_tokens: 1245,
      output_tokens: 678,
      may_delegate: !!fields.mayDelegate,
      model: (fields.model as string) ?? null,
      effort: (fields.effort as string) ?? null,
      remote_device_id: null,
      skill_name: null,
    };
    runs.unshift(r);
    const text = `I’ll inspect the project and work through: ${r.command.split("\n")[0]}\n[tool] Read project files\nThe task is complete.\n`;
    answers[id] = text;
    (globalThis as any).__agentLogs ??= {};
    (globalThis as any).__agentLogs[id] = text;
    if (fields.mayDelegate && other) {
      const w = {
        ...r,
        id: `worker-${Date.now()}`,
        agent_id: other.id,
        parent_run_id: id,
        command: "Review the implementation",
        may_delegate: false,
      };
      runs.splice(1, 0, w);
      (globalThis as any).__agentLogs[w.id] = "Reviewed the implementation.\n";
    }
    return r;
  }
  if (method === "checks.list") {
    for (const c of checks)
      if (c.status === "RUNNING") {
        c.pages_seen = Math.min(14, c.pages_seen + 5);
        if (c.pages_seen === 14)
          Object.assign(c, { status: "COMPLETED", report: checkResult });
      }
    return checks.map((c) => ({ ...c, report: null }));
  }
  if (method === "checks.get")
    return structuredClone(checks.find((c) => c.id === fields.checkId));
  if (method === "checks.start") {
    const typed = String(fields.url);
    checks.unshift({
      ...siteCheck(
        `c${Date.now()}`,
        typed.includes("://") ? typed : `https://${typed}/`,
        0,
      ),
      status: "RUNNING",
      pages_seen: 0,
      report: null,
    });
    return structuredClone(checks[0]);
  }
  if (method === "checks.cancel") {
    checks.find((c) => c.id === fields.checkId)!.status = "CANCELLED";
    return { ok: true };
  }
  if (method === "checks.remove") {
    checks = checks.filter((c) => c.id !== fields.checkId);
    return { ok: true };
  }
  if (method === "search.status") {
    if (searchStatus.state === "waiting")
      setTimeout(
        () => (searchStatus = { state: "connected", error: null }),
        1500,
      );
    return searchStatus;
  }
  if (method === "search.cancel" || method === "search.disconnect")
    return (searchStatus = { state: "signed_out", error: null });
  if (method === "search.sites")
    return ["https://blog.storefront.example/", "sc-domain:storefront.example"];
  if (method === "search.report")
    return searchReport(String(fields.site), Number(fields.days));
  if (method === "ads.status") {
    if (adsStatus.state === "waiting")
      setTimeout(() => (adsStatus = { state: "connected", error: null }), 1500);
    return adsStatus;
  }
  if (method === "ads.cancel" || method === "ads.disconnect")
    return (adsStatus = { state: "signed_out", error: null });
  if (method === "ads.accounts") return structuredClone(adsAccounts);
  if (method === "ads.report")
    return adsReport(String(fields.account), Number(fields.days));
  if (method === "skills.list") return structuredClone(skillList);
  if (method === "skills.read")
    return {
      text: "Read the page and say what a visitor learns in ten seconds.",
      license: null,
    };
  if (method === "skills.find")
    return {
      repo: "someone/seo-notes",
      commit: "0123456789abcdef0123456789abcdef01234567",
      license: null,
      more: false,
      skills: [
        { path: "skills/page-check/SKILL.md", name: "Page check" },
        { path: "skills/headlines/SKILL.md", name: "Headlines" },
      ],
    };
  if (method === "skills.preview")
    return {
      token: "t1",
      name: "Page check",
      what: "Checks one page the way a visitor reads it.",
      text: "# Page check\n\nRead the page and say what a visitor learns in ten seconds.\nThen run scripts/score.py.",
      source: {
        repo: fields.repo,
        commit: fields.commit,
        path: fields.path,
        author: "someone",
        license: null,
      },
      notes: [
        "The author gave no license that GitHub knows. Use it for yourself, and do not pass it on.",
        "It mentions programs. The Hive takes only the text, so those parts will not run.",
      ],
    };
  if (method === "skills.add") {
    const added: Skill = {
      id: "added-1",
      name: "Page check",
      category: "Added by you",
      what: "Checks one page the way a visitor reads it.",
      ask: "",
      url: true,
      check: true,
      search: true,
      source: {
        repo: "someone/seo-notes",
        commit: "0123456789abcdef0123456789abcdef01234567",
        path: "skills/page-check/SKILL.md",
        author: "someone",
        license: null,
      },
      added: true,
    };
    skillList = [added, ...skillList.filter((x) => x.id !== added.id)];
    return added;
  }
  if (method === "skills.remove") {
    skillList = skillList.filter((x) => x.id !== fields.skillId);
    return { ok: true };
  }
  if (method === "skills.start") {
    const id = `seo-${Date.now()}`;
    const r: Run = {
      id,
      project_id: String(fields.projectId),
      worktree_id: fields.access === "edit" ? `w${id}` : null,
      command: String(fields.request),
      command_redacted: false,
      cwd: "/Users/sara/storefront",
      status: "RUNNING",
      reason: null,
      exit_code: null,
      created_at: new Date().toISOString(),
      started_at: new Date().toISOString(),
      ended_at: null,
      log_size: 0,
      log_truncated: false,
      agent_id: String(fields.agentId),
      access: fields.access as "read" | "edit",
      parent_run_id: null,
      summary: null,
      failure: null,
      input_tokens: 3100,
      output_tokens: 900,
      may_delegate: false,
      model: null,
      effort: null,
      remote_device_id: null,
      skill_name: skillList.find((x) => x.id === fields.skillId)!.name,
    };
    seoAnswers[id] = /[\u0600-\u06ff]/.test(r.command)
      ? "العنوان المقترح\nحذاء جري خفيف للطرق الطويلة\n\nوصف الصفحة\nأحذية جري خفيفة بنعل مرن، مع مقاسات من 36 إلى 46 وتبديل مجاني خلال 14 يومًا.\n\nملاحظة: لم أجد سعر الشحن في الصفحة، فتركته خارج النص."
      : "Change first\n\n1. On the home page, link to /sale. The address /summer is gone.\n2. Give /shoes, /offers and /contact a description of their own.\n3. Add a sitemap.xml with the 14 pages.\n\nLeft for you\nThe six pictures on /shoes need a text from someone who knows the products.";
    runs.unshift(r);
    return structuredClone(r);
  }
  if (method === "skills.result") {
    const r = runs.find((x) => x.id === fields.runId)!;
    return { ...r, summary: seoAnswers[r.id] ?? r.summary };
  }
  if (method === "usage.list") return usageCards();
  if (method === "renders.list") {
    const now = renders.find(
      (r) => r.status === "RUNNING" && r.job.kind !== "image",
    );
    if (now) {
      now.progress = Math.min(99, now.progress + 1);
      if (now.progress === 99) now.progress = 40;
    }
    return structuredClone(
      renders.filter((r) => (r.job.kind === "image") === !!fields.images),
    );
  }
  if (method === "renders.tools")
    return { ffmpeg: true, blender: true, remotion: true };
  if (method === "renders.compositions") {
    if (fields.refresh) lookedAt = Date.now();
    return Date.now() - lookedAt < 1500
      ? { state: "loading", list: [], error: null }
      : {
          state: "ready",
          error: null,
          list: [
            {
              id: "Launch",
              width: 1920,
              height: 1080,
              fps: 30,
              frames: 900,
              still: false,
            },
            {
              id: "Poster",
              width: 1080,
              height: 1350,
              fps: null,
              frames: null,
              still: true,
            },
          ],
        };
  }
  if (method === "renders.start" || method === "renders.again") {
    const old = renders.find((r) => r.id === fields.renderId);
    const job = (fields.job as RenderJob) ?? old!.job;
    const made: Render = {
      ...renderBase,
      id: crypto.randomUUID(),
      project_id: String(fields.projectId ?? old?.project_id),
      title: `Render ${job.kind === "remotion" ? job.composition : job.kind === "command" ? job.output : job.kind === "image" ? job.prompt : job.file.split("/").at(-1)}`,
      job,
      status:
        job.kind !== "image" && renders.some((r) => r.status === "RUNNING")
          ? "QUEUED"
          : "RUNNING",
      started_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };
    renders = [made, ...renders];
    if (job.kind === "image")
      setTimeout(() => {
        if (made.status === "RUNNING")
          Object.assign(made, {
            status: "COMPLETED",
            file: `${job.prompt.slice(0, 40)}.jpg`,
            bytes: 471_296,
            width: 1152,
            height: 864,
            checked: true,
            ended_at: new Date().toISOString(),
            expires_at: hours(7 * 24),
          });
      }, 4000);
    return made;
  }
  if (method === "renders.cancel") {
    const r = renders.find((x) => x.id === fields.renderId)!;
    return Object.assign(r, {
      status: "CANCELLED",
      ended_at: new Date().toISOString(),
    });
  }
  if (method === "renders.remove") {
    renders = renders.filter((r) => r.id !== fields.renderId);
    return { removed: true };
  }
  if (method === "renders.picture") return { jpeg: drawFrame() };
  if (method === "plans.list") {
    if (empty) plans.filter((p) => p.status === "RUNNING").forEach(advance);
    return plans;
  }
  if (method === "plans.create") {
    const made = plan(`p${Date.now()}`, String(fields.goal), {
      project_id: String(fields.projectId),
      status: "PLANNING",
      lead_agent: String(fields.agentId),
    });
    plans = [made, ...plans];
    setTimeout(
      () =>
        Object.assign(made, {
          status: "WAITING_APPROVAL",
          summary: empty ? darkTheme!.summary : "One task does this.",
          tasks: empty
            ? structuredClone(darkTheme!.tasks)
            : [task("work", made.goal.split("\n")[0], made.lead_agent)],
        }),
      empty ? 1800 : 3000,
    );
    return made;
  }
  if (method === "plans.review")
    return { branch: "main", commit: "0".repeat(40), files: 4 };
  if (method === "plans.remove") {
    plans = plans.filter((p) => p.id !== fields.planId);
    return { removed: true };
  }
  if (method.startsWith("plans.")) {
    const p = plans.find((x) => x.id === fields.planId)!;
    const one = p.tasks.find((t) => t.key === fields.key);
    if (method === "plans.approve") {
      const chosen = fields.tasks as { key: string; agentId: string }[];
      for (const t of p.tasks) {
        const c = chosen.find((x) => x.key === t.key);
        if (c) t.agent_id = c.agentId;
        t.status = !c ? "SKIPPED" : t.depends_on.length ? "WAITING" : "RUNNING";
      }
    }
    if (one)
      Object.assign(one, {
        status: method === "plans.skip" ? "SKIPPED" : "RUNNING",
        note: null,
      });
    p.status =
      method === "plans.cancel"
        ? "CANCELLED"
        : method === "plans.apply"
          ? "APPLIED"
          : "RUNNING";
    return p;
  }
  if (method === "settings.get")
    return {
      retention_days: 30,
      parallel_runs: 2,
      time_limit_min: 60,
      silence_limit_min: 10,
    };
  if (method === "settings.set")
    return {
      retention_days: 30,
      parallel_runs: 2,
      time_limit_min: 60,
      silence_limit_min: 10,
    };
  return {};
});
Object.assign(window, { __HIVE_PREVIEW__: true });
await import("./main");

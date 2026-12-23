import { lookup } from "node:dns/promises";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { Parser } from "htmlparser2";
import { fail } from "./common.ts";

const PAGES = 40;
const AT_ONCE = 4;
const PAGE_BYTES = 3_000_000;
const PAGE_MS = 15_000;
const CHECK_MS = 180_000;
const KEEP = 20;
const AGENT = "TheHive-SiteCheck/1.0";
const NAME = AGENT.split("/")[0]!.toLowerCase();

export type Level = "high" | "medium" | "low";
export type Problem = {
  id: string;
  level: Level;
  title: string;
  why: string;
  fix: string;
  /** Where it was found, with a detail when there is one. */
  pages: { url: string; detail: string }[];
  count: number;
};
export type CheckedPage = {
  url: string;
  status: number;
  ms: number;
  title: string;
  description: string;
  h1: string;
  words: number;
};
export type SiteCheck = {
  id: string;
  url: string;
  status: "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  error: string | null;
  created_at: string;
  ended_at: string | null;
  pages_seen: number;
  report: { pages: CheckedPage[]; problems: Problem[]; more: boolean } | null;
};

/** What the person typed, as an address. */
export function siteAddress(input: string): URL {
  const text = input.trim();
  const local = /^(localhost|127\.|\[::1\])/i.test(text);
  let url: URL;
  try {
    url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
        ? text
        : `${local ? "http" : "https"}://${text}`,
    );
  } catch {
    throw fail("INVALID_REQUEST", "This is not a web address");
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password)
    throw fail("INVALID_REQUEST", "This is not a web address");
  url.hash = "";
  return url;
}
/** An address inside a home or office network, or this computer. */
export function isPrivate(host: string): boolean {
  const name = host
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (name === "localhost" || /\.(localhost|local|internal|lan)$/.test(name))
    return true;
  if (name.includes(":"))
    return /^(::|::1|f[cd]|fe[89ab])/.test(name) || name.startsWith("::ffff:");
  // A name without a dot only means something inside a network.
  if (!name.includes(".")) return true;
  const part = name.split(".").map(Number);
  if (part.length !== 4 || part.some((n) => !Number.isInteger(n))) return false;
  const [a, b] = part as [number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && b === 168)
  );
}
/** Also a public name can point to an address inside the network. */
async function leadsInside(host: string) {
  if (isPrivate(host)) return true;
  const found = await lookup(host, { all: true }).catch(() => []);
  return found.some((x) => isPrivate(x.address));
}
const places = (map: string) =>
  [...map.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((x) =>
    x[1]!.replaceAll("&amp;", "&"),
  );
const site = (url: URL) => `${url.hostname.replace(/^www\./, "")}:${url.port}`;

type Answer = {
  url: URL;
  status: number;
  hops: number;
  ms: number;
  type: string;
  headers: Headers;
  body: string;
};
function decode(bytes: Buffer, type: string) {
  const named =
    /charset=["']?([\w-]+)/i.exec(type)?.[1] ??
    /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(
      bytes.subarray(0, 4096).toString("latin1"),
    )?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(named).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
/** Gets one address. A public site cannot send this into a private network. */
export async function get(start: URL, stop?: AbortSignal): Promise<Answer> {
  const signal = AbortSignal.any([
    AbortSignal.timeout(PAGE_MS),
    ...(stop ? [stop] : []),
  ]);
  const began = Date.now();
  let url = start;
  for (let hops = 0; ; hops++) {
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      headers: { "user-agent": AGENT, accept: "text/html,*/*;q=0.5" },
    });
    const ms = Date.now() - began;
    const to = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && to) {
      await response.body?.cancel();
      if (hops === 5)
        throw fail("SITE", "The address keeps sending visitors elsewhere");
      const next = new URL(to, url);
      if (
        !/^https?:$/.test(next.protocol) ||
        (!isPrivate(start.hostname) &&
          next.hostname !== start.hostname &&
          (await leadsInside(next.hostname)))
      )
        throw fail("SITE", "The address leads to a place that is not a site");
      url = next;
      continue;
    }
    const type = response.headers.get("content-type") ?? "";
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (/html|xml|text\//i.test(type) || !type)
      for await (const chunk of response.body ?? []) {
        chunks.push(chunk as Uint8Array);
        size += (chunk as Uint8Array).length;
        if (size > PAGE_BYTES) break;
      }
    else await response.body?.cancel();
    return {
      url,
      status: response.status,
      hops,
      ms,
      type,
      headers: response.headers,
      body: decode(Buffer.concat(chunks), type),
    };
  }
}

export type Read = {
  title: string;
  description: string;
  robots: string;
  canonical: string;
  lang: string;
  dir: string;
  viewport: boolean;
  shared: boolean;
  headings: { level: number; text: string }[];
  images: number;
  bare: string[];
  links: string[];
  data: string[];
  insecure: string[];
  scripts: number;
  text: string;
};
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
/** Words between these do not touch each other on the screen. */
const INLINE = new Set(
  "a abbr b bdi bdo cite code em i mark s small span strong sub sup time u".split(
    " ",
  ),
);
/** What a search engine reads in the page as the server sent it. */
export function readPage(html: string): Read {
  const page: Read = {
    title: "",
    description: "",
    robots: "",
    canonical: "",
    lang: "",
    dir: "",
    viewport: false,
    shared: false,
    headings: [],
    images: 0,
    bare: [],
    links: [],
    data: [],
    insecure: [],
    scripts: 0,
    text: "",
  };
  let hidden = 0,
    svg = 0,
    title = false,
    titled = false,
    json: string | null = null;
  let heading: { level: number; text: string } | null = null;
  const text: string[] = [];
  const parser = new Parser(
    {
      onopentag(name, a) {
        if (name === "svg") svg++;
        if (svg) return;
        if (name === "html") {
          page.lang = a.lang ?? "";
          page.dir = (a.dir ?? "").toLowerCase();
        } else if (name === "body" && a.dir) page.dir = a.dir.toLowerCase();
        else if (name === "title") title = !titled;
        else if (name === "meta") {
          const key = (a.name ?? a.property ?? "").toLowerCase();
          const value = tidy(a.content ?? "");
          if (key === "description") page.description ||= value;
          else if (key === "robots" || key === "googlebot")
            page.robots += ` ${value.toLowerCase()}`;
          else if (key === "viewport") page.viewport = true;
          else if (key === "og:title" || key === "og:image") page.shared = true;
        } else if (name === "link") {
          if (/(^|\s)canonical(\s|$)/i.test(a.rel ?? ""))
            page.canonical ||= a.href ?? "";
          else if (
            /stylesheet/i.test(a.rel ?? "") &&
            /^http:/i.test(a.href ?? "")
          )
            page.insecure.push(a.href!);
        } else if (name === "script") {
          page.scripts++;
          if (/^application\/ld\+json/i.test(a.type ?? "")) json = "";
          if (/^http:/i.test(a.src ?? "")) page.insecure.push(a.src!);
        } else if (/^h[1-6]$/.test(name))
          heading = { level: Number(name[1]), text: "" };
        else if (name === "img") {
          page.images++;
          const src = a.src || a["data-src"] || "";
          if (
            a.alt === undefined &&
            a["aria-hidden"] !== "true" &&
            a.role !== "presentation"
          )
            page.bare.push(src.startsWith("data:") ? "" : src);
          else if (heading) heading.text += ` ${a.alt ?? ""} `;
          if (/^http:/i.test(src)) page.insecure.push(src);
        } else if (name === "iframe" && /^http:/i.test(a.src ?? ""))
          page.insecure.push(a.src!);
        else if (name === "a" && a.href) page.links.push(a.href);
        if (/^(script|style|noscript|template)$/.test(name)) hidden++;
        else if (!INLINE.has(name)) text.push(" ");
      },
      ontext(data) {
        if (json !== null) json += data;
        else if (title) page.title += data;
        else if (!hidden && !svg) {
          text.push(data);
          if (heading) heading.text += data;
        }
      },
      onclosetag(name) {
        if (name === "svg") {
          svg = Math.max(0, svg - 1);
          return;
        }
        if (svg) return;
        if (name === "title" && title) {
          title = false;
          titled = true;
        }
        if (name === "script" && json !== null) {
          page.data.push(json);
          json = null;
        }
        if (/^h[1-6]$/.test(name) && heading) {
          heading.text = tidy(heading.text);
          page.headings.push(heading);
          heading = null;
        }
        if (/^(script|style|noscript|template)$/.test(name))
          hidden = Math.max(0, hidden - 1);
        else if (!INLINE.has(name)) text.push(" ");
      },
    },
    { decodeEntities: true },
  );
  parser.write(html);
  parser.end();
  page.title = tidy(page.title);
  page.text = tidy(text.join(""));
  return page;
}
const wordsIn = (s: string) => s.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
/** More Arabic letters than any others. */
function mostlyArabic(s: string) {
  const arabic = s.match(/\p{Script=Arabic}/gu)?.length ?? 0;
  return arabic > 40 && arabic > (s.match(/\p{L}/gu)?.length ?? 0) / 2;
}

/** One rule of robots.txt, where * is anything and $ is the end. */
function matches(rule: string, path: string) {
  const end = rule.endsWith("$");
  const parts = (end ? rule.slice(0, -1) : rule).split("*");
  if (!path.startsWith(parts[0]!)) return false;
  let at = parts[0]!.length;
  for (const [n, part] of parts.slice(1).entries()) {
    if (end && n === parts.length - 2)
      return path.length - part.length >= at && path.endsWith(part);
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return !end || at === path.length;
}
export function robotsRules(text: string) {
  const groups: {
    agents: string[];
    rules: { allow: boolean; path: string }[];
  }[] = [];
  const sitemaps: string[] = [];
  let open = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0]!;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "sitemap") sitemaps.push(value);
    else if (key === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value.toLowerCase());
      open = true;
    } else if (key === "allow" || key === "disallow") {
      open = false;
      if (value)
        groups.at(-1)?.rules.push({ allow: key === "allow", path: value });
    }
  }
  return {
    sitemaps,
    allows(agent: string, url: URL) {
      const own = groups.filter((g) => g.agents.includes(agent));
      const rules = (
        own.length ? own : groups.filter((g) => g.agents.includes("*"))
      )
        .flatMap((g) => g.rules)
        .filter((r) => matches(r.path, url.pathname + url.search))
        .sort(
          (a, b) =>
            b.path.length - a.path.length || Number(b.allow) - Number(a.allow),
        );
      return rules[0]?.allow ?? true;
    },
  };
}

type Seen = Omit<Answer, "body"> & { asked: string; page: Read | null };
type Site = {
  start: URL;
  robots: "missing" | "found";
  /** Google may not open the first page. */
  shut: boolean;
  sitemap: boolean;
  /** Links between pages: the address asked for, and one page that has it. */
  from: Map<string, string>;
  dead: { url: string; why: string }[];
};
const KNOWN: Record<string, Omit<Problem, "id" | "pages" | "count">> = {
  shut: {
    level: "high",
    title: "robots.txt keeps Google out",
    why: "Google may not read the first page, so it cannot show what is on it.",
    fix: "Change the Disallow line in robots.txt, if this site is meant for everyone.",
  },
  noindex: {
    level: "high",
    title: "The page asks not to be in search",
    why: "A noindex mark takes the page out of search results.",
    fix: "Remove noindex if people should find this page.",
  },
  broken: {
    level: "high",
    title: "Links that lead nowhere",
    why: "Visitors and search engines reach an error instead of a page.",
    fix: "Correct the link, or send the old address to the right page.",
  },
  insecure: {
    level: "high",
    title: "The site opens without a secure connection",
    why: "Browsers warn visitors about pages that do not use https.",
    fix: "Turn on https at your host and send http addresses to it.",
  },
  title: {
    level: "high",
    title: "No page title",
    why: "The title is the line people click in search results.",
    fix: "Give the page a title that says what is on it.",
  },
  script: {
    level: "high",
    title: "Almost no text without JavaScript",
    why: "The page arrives empty and fills in later. Some search and AI tools see only the empty page.",
    fix: "Send the main text in the page itself, from the server or at build time.",
  },
  same_title: {
    level: "medium",
    title: "Pages with the same title",
    why: "Google cannot tell these pages apart by their titles.",
    fix: "Give every page its own title.",
  },
  description: {
    level: "medium",
    title: "No description",
    why: "Google then picks a piece of the page by itself for the text under the link.",
    fix: "Write one or two sentences about what the page gives.",
  },
  same_description: {
    level: "medium",
    title: "Pages with the same description",
    why: "The text under the link does not help people choose the right page.",
    fix: "Write a description for each page.",
  },
  h1: {
    level: "medium",
    title: "No main heading",
    why: "An h1 tells readers and search engines what the page is about.",
    fix: "Make the main line of the page an h1.",
  },
  alt: {
    level: "medium",
    title: "Pictures without alternative text",
    why: "People who cannot see the picture, and Google Images, do not know what it shows.",
    fix: 'Say what each picture shows. Use alt="" when it is only decoration.',
  },
  mixed: {
    level: "medium",
    title: "Files that load without https",
    why: "Browsers block or warn about these files on a secure page.",
    fix: "Change http:// to https:// in these addresses.",
  },
  lang: {
    level: "medium",
    title: "The language of the page is not set right",
    why: "Browsers, readers and translators use it to handle the text.",
    fix: 'Set lang on the html tag, for example lang="ar" for Arabic.',
  },
  rtl: {
    level: "medium",
    title: "Arabic page without right to left direction",
    why: "Punctuation, numbers and Latin names can land in the wrong place.",
    fix: 'Set dir="rtl" on the html tag.',
  },
  viewport: {
    level: "medium",
    title: "Not set up for phones",
    why: "Phones show the page as a small desktop page. Google reads the phone version.",
    fix: "Add the viewport meta tag and check the page on a phone.",
  },
  data: {
    level: "medium",
    title: "Structured data with a mistake in it",
    why: "Search engines skip structured data they cannot read.",
    fix: "Correct the JSON of the application/ld+json block.",
  },
  sitemap: {
    level: "medium",
    title: "No sitemap found",
    why: "A sitemap helps search engines find every page, also the ones with few links.",
    fix: "Make a sitemap.xml and name it in robots.txt.",
  },
  slow: {
    level: "medium",
    title: "Slow to answer",
    why: "The server took more than 2 seconds to start sending the page, measured once from this computer.",
    fix: "Look at caching, the host and heavy plugins.",
  },
  thin: {
    level: "low",
    title: "Very little text",
    why: "Fewer than 80 words may not answer what people search for. Some pages, such as a contact page, are fine like this.",
    fix: "Add what a visitor would ask, if the page should be found in search.",
  },
  long_title: {
    level: "low",
    title: "Title may be cut off",
    why: "Google shows about 60 characters.",
    fix: "Put the important words first, or make it shorter.",
  },
  long_description: {
    level: "low",
    title: "Description may be cut off",
    why: "Google shows about 160 characters.",
    fix: "Say the important part first.",
  },
  many_h1: {
    level: "low",
    title: "More than one main heading",
    why: "It is allowed, but one h1 makes the subject clearer.",
    fix: "Keep one h1 and make the others h2.",
  },
  canonical: {
    level: "low",
    title: "The page points to another address as the original",
    why: "Google may show the other address instead. This is right for copies and wrong for a page of its own.",
    fix: "Check that the canonical address is the one you want in search.",
  },
  shared: {
    level: "low",
    title: "No card for sharing",
    why: "WhatsApp and Facebook show a link without a title and picture of your choice.",
    fix: "Add og:title, og:description and og:image.",
  },
  robots: {
    level: "low",
    title: "No robots.txt",
    why: "Search engines work without it, but it is where they look for your sitemap.",
    fix: "Add a robots.txt that names the sitemap.",
  },
  no_data: {
    level: "low",
    title: "No structured data on the first page",
    why: "It tells search engines who you are in a form they can read, such as a business with an address.",
    fix: "Add JSON-LD that fits the business, with facts that are on the page.",
  },
};
const weight: Record<Level, number> = { high: 0, medium: 1, low: 2 };
export function findProblems(seen: Seen[], about: Site): Problem[] {
  const found = new Map<string, { url: string; detail: string }[]>();
  const add = (id: string, url: string, detail = "") =>
    found.set(id, [...(found.get(id) ?? []), { url, detail }]);
  const start = about.start.href;
  const local = isPrivate(about.start.hostname);
  if (about.shut) add("shut", new URL("/robots.txt", start).href);
  if (about.start.protocol === "http:" && !local) add("insecure", start);
  if (about.robots === "missing") add("robots", start);
  if (!about.sitemap) add("sitemap", start);
  const linked = (url: string) =>
    about.from.has(url) ? `Linked from ${about.from.get(url)}` : "";
  for (const x of about.dead)
    add("broken", x.url, [x.why, linked(x.url)].filter(Boolean).join(". "));
  const titles = new Map<string, string[]>(),
    descriptions = new Map<string, string[]>();
  for (const x of seen) {
    const url = x.url.href;
    // A server that is busy, or turns programs away, says nothing about the link.
    if ([404, 410].includes(x.status) || x.status >= 500)
      add(
        "broken",
        x.asked,
        [`Error ${x.status}`, linked(x.asked)].filter(Boolean).join(". "),
      );
    const p = x.page;
    if (!p) continue;
    if (x.ms > 2000) add("slow", url, `${(x.ms / 1000).toFixed(1)} seconds`);
    if (
      /noindex|none/.test(
        `${p.robots} ${x.headers.get("x-robots-tag")?.toLowerCase() ?? ""}`,
      )
    ) {
      add("noindex", url);
      // It is out of search on purpose, or that comes first.
      continue;
    }
    if (!p.title) add("title", url);
    else {
      titles.set(p.title, [...(titles.get(p.title) ?? []), url]);
      if ([...p.title].length > 65)
        add("long_title", url, `${[...p.title].length} characters`);
    }
    if (!p.description) add("description", url);
    else {
      descriptions.set(p.description, [
        ...(descriptions.get(p.description) ?? []),
        url,
      ]);
      if ([...p.description].length > 170)
        add("long_description", url, `${[...p.description].length} characters`);
    }
    const tops = p.headings.filter((h) => h.level === 1);
    const words = wordsIn(p.text);
    if (words < 20 && p.scripts) add("script", url, `${words} words`);
    else {
      if (words < 80) add("thin", url, `${words} words`);
      if (!tops.length) add("h1", url);
    }
    if (tops.length > 1) add("many_h1", url, `${tops.length} headings`);
    if (p.bare.length)
      add(
        "alt",
        url,
        `${p.bare.length} of ${p.images}: ${
          p.bare
            .filter(Boolean)
            .slice(0, 3)
            .map((s) => s.slice(0, 120))
            .join(", ") || "no address"
        }`,
      );
    if (x.url.protocol === "https:" && p.insecure.length)
      add("mixed", url, p.insecure.slice(0, 3).join(", ").slice(0, 400));
    const arabic = mostlyArabic(p.text);
    if (!p.lang) add("lang", url, "Not set");
    else if (arabic && !/^(ar|fa|ur|ps|ckb|ug|sd)\b/i.test(p.lang))
      add("lang", url, `Set to ${p.lang.slice(0, 20)}, but the text is Arabic`);
    if (arabic && p.dir !== "rtl") add("rtl", url);
    if (!p.viewport) add("viewport", url);
    for (const block of p.data)
      try {
        JSON.parse(block);
      } catch {
        add("data", url);
        break;
      }
    if (p.canonical) {
      try {
        const to = new URL(p.canonical, url);
        to.hash = "";
        if (to.href.replace(/\/$/, "") !== url.replace(/\/$/, ""))
          add("canonical", url, to.href);
      } catch {
        add("canonical", url, p.canonical.slice(0, 200));
      }
    }
    if (!p.shared) add("shared", url);
  }
  if (seen[0]?.page && !seen[0].page.data.length)
    add("no_data", seen[0].url.href);
  for (const [id, groups] of [
    ["same_title", titles],
    ["same_description", descriptions],
  ] as const)
    for (const [value, urls] of groups)
      if (new Set(urls).size > 1)
        for (const url of new Set(urls)) add(id, url, value.slice(0, 200));
  return [...found]
    .map(([id, pages]) => ({
      id,
      ...KNOWN[id]!,
      pages: pages.slice(0, PAGES),
      count: pages.length,
    }))
    .sort((a, b) => weight[a.level] - weight[b.level] || b.count - a.count);
}

const reason = (e: unknown) => {
  const x = e as {
    name?: string;
    code?: string;
    message?: string;
    cause?: any;
  };
  if (x.name === "TimeoutError") return "No answer in 15 seconds";
  if (x.code === "SITE") return x.message!;
  const code = x.cause?.code ?? "";
  if (code === "ENOTFOUND") return "No site has this address";
  if (/CERT|SSL|TLS/.test(code)) return "The security certificate is not valid";
  return "Could not connect";
};
/** Follows the links of one site from the page given. */
export async function crawl(
  first: URL,
  stop: AbortSignal,
  progress: (pages: number) => void,
) {
  const home = await get(first, stop).catch((e) => {
    throw fail("SITE", reason(e));
  });
  if (!/html/i.test(home.type) || home.status >= 400)
    throw fail(
      "SITE",
      home.status >= 400
        ? `The site answered with error ${home.status}`
        : "This address is not a web page",
    );
  const start = home.url;
  const side = (path: string | URL) =>
    get(new URL(path, start), stop).catch(() => null);
  const file = await side("/robots.txt");
  // Many sites answer every address with a page.
  const rules = robotsRules(
    file?.status === 200 && !/html/i.test(file.type)
      ? file.body.slice(0, 100_000)
      : "",
  );
  const map = await (async () => {
    for (const address of [...rules.sitemaps.slice(0, 3), "/sitemap.xml"]) {
      let to: URL;
      try {
        to = new URL(address, start);
      } catch {
        continue;
      }
      if (site(to) !== site(start)) continue;
      const found = await side(to);
      if (found?.status === 200 && /<(urlset|sitemapindex)\b/.test(found.body))
        return /<sitemapindex\b/.test(found.body)
          ? [
              found.body,
              ...(await Promise.all(
                places(found.body)
                  .slice(0, 3)
                  .flatMap((x) => {
                    const child = URL.parse(x, to);
                    return child && site(child) === site(start) ? [child] : [];
                  })
                  .map(async (x) => (await side(x))?.body ?? ""),
              )),
            ].join("\n")
          : found.body;
    }
    return null;
  })();
  const queue: string[] = [],
    known = new Set<string>([start.href, first.href]),
    from = new Map<string, string>();
  let more = false;
  const add = (href: string, base: string, page?: string) => {
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      return;
    }
    url.hash = "";
    if (!/^https?:$/.test(url.protocol) || site(url) !== site(start)) return;
    if (/\.(?!html?$|php$|aspx?$)[a-z0-9]{2,5}$/i.test(url.pathname)) return;
    if (page && !from.has(url.href)) from.set(url.href, page);
    if (known.has(url.href) || more) return;
    if (!rules.allows(NAME, url)) return;
    if (known.size > PAGES) {
      more = true;
      return;
    }
    known.add(url.href);
    queue.push(url.href);
  };
  const seen: Seen[] = [];
  const dead: Site["dead"] = [];
  const done = new Set<string>();
  const take = (asked: string, { body, ...x }: Answer) => {
    // Two links can end at one page.
    if (done.has(x.url.href) || site(x.url) !== site(start)) return;
    done.add(x.url.href);
    const page = x.status < 300 && /html/i.test(x.type) ? readPage(body) : null;
    seen.push({ ...x, asked, page });
    for (const link of page?.links.slice(0, 2000) ?? [])
      add(link, x.url.href, x.url.href);
    progress(seen.length);
  };
  take(first.href, home);
  for (const address of places(map ?? "").slice(0, 2000))
    if (!/\.xml$/i.test(address)) add(address, start.href);
  const until = Date.now() + CHECK_MS;
  while (queue.length) {
    if (Date.now() > until) {
      more = true;
      break;
    }
    await Promise.all(
      queue.splice(0, AT_ONCE).map(async (href) => {
        try {
          take(href, await get(new URL(href), stop));
        } catch (e) {
          if (!stop.aborted) dead.push({ url: href, why: reason(e) });
        }
      }),
    );
    stop.throwIfAborted();
  }
  const problems = findProblems(seen, {
    start,
    robots:
      file?.status === 200 && !/html/i.test(file.type) ? "found" : "missing",
    shut: !rules.allows("googlebot", start),
    sitemap: !!map,
    from,
    dead,
  });
  return {
    problems,
    more,
    pages: seen.map(({ url, status, ms, page }): CheckedPage => ({
      url: url.href,
      status,
      ms,
      title: page?.title.slice(0, 300) ?? "",
      description: page?.description.slice(0, 500) ?? "",
      h1: page?.headings.find((h) => h.level === 1)?.text.slice(0, 300) ?? "",
      words: page ? wordsIn(page.text) : 0,
    })),
  };
}

type Row = Omit<SiteCheck, "report"> & { report_json: string | null };
export class SiteChecks {
  private readonly db: DatabaseSync;
  private readonly stops = new Map<string, AbortController>();
  constructor(db: DatabaseSync) {
    this.db = db;
    db.prepare(
      "UPDATE site_checks SET status='FAILED',error='The Hive was closed before the check was over',ended_at=? WHERE status='RUNNING'",
    ).run(new Date().toISOString());
  }
  private show({ report_json, ...row }: Row): SiteCheck {
    return { ...row, report: report_json ? JSON.parse(report_json) : null };
  }
  get(id: string): SiteCheck {
    const row = this.db
      .prepare("SELECT * FROM site_checks WHERE id=?")
      .get(id) as Row | undefined;
    if (!row) throw fail("NOT_FOUND", "Check not found");
    return this.show(row);
  }
  /** Without the reports, which are asked for one at a time. */
  list(): SiteCheck[] {
    return (
      this.db
        .prepare(
          "SELECT id,url,status,error,created_at,ended_at,pages_seen,NULL AS report_json FROM site_checks ORDER BY created_at DESC,rowid DESC",
        )
        .all() as Row[]
    ).map((row) => this.show(row));
  }
  start(address: string): SiteCheck {
    const url = siteAddress(address);
    if (this.stops.size)
      throw fail("BUSY", "Another check is running. Wait for it or stop it");
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO site_checks(id,url,created_at) VALUES(?,?,?)")
      .run(id, url.href, new Date().toISOString());
    this.db
      .prepare(
        "DELETE FROM site_checks WHERE id NOT IN (SELECT id FROM site_checks ORDER BY created_at DESC,rowid DESC LIMIT ?)",
      )
      .run(KEEP);
    const stop = new AbortController();
    this.stops.set(id, stop);
    const end = (status: string, error: string | null, report?: unknown) =>
      this.db
        .prepare(
          "UPDATE site_checks SET status=?,error=?,report_json=?,ended_at=? WHERE id=? AND status='RUNNING'",
        )
        .run(
          status,
          error,
          report ? JSON.stringify(report) : null,
          new Date().toISOString(),
          id,
        );
    void crawl(url, stop.signal, (pages) =>
      this.db
        .prepare("UPDATE site_checks SET pages_seen=? WHERE id=?")
        .run(pages, id),
    )
      .then((report) => end("COMPLETED", null, report))
      .catch((e) => {
        if (stop.signal.aborted) end("CANCELLED", null);
        else
          end(
            "FAILED",
            e?.code === "SITE" ? e.message : "The check stopped with an error",
          );
      })
      // The database can be closed by now.
      .catch(() => {})
      .finally(() => this.stops.delete(id));
    return this.get(id);
  }
  cancel(id: string): SiteCheck {
    this.stops.get(id)?.abort();
    this.db
      .prepare(
        "UPDATE site_checks SET status='CANCELLED',ended_at=? WHERE id=? AND status='RUNNING'",
      )
      .run(new Date().toISOString(), id);
    return this.get(id);
  }
  remove(id: string) {
    if (this.get(id).status === "RUNNING")
      throw fail("RUN_ACTIVE", "This check is not over");
    this.db.prepare("DELETE FROM site_checks WHERE id=?").run(id);
    return { ok: true };
  }
  shutdown() {
    for (const stop of this.stops.values()) stop.abort();
  }
}

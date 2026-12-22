import { readFile, writeFile } from "node:fs/promises";

function trustedVersion(signature) {
  const candidates = [signature];
  for (const line of signature.split(/\r?\n/)) {
    try {
      candidates.push(Buffer.from(line.trim(), "base64").toString("utf8"));
    } catch {
      /* not base64 */
    }
  }
  for (const text of candidates) {
    const trusted = text.match(/^trusted comment:\s*([^\r\n]+)/im)?.[1] ?? text;
    const version = trusted
      .split("\t")
      .map((part) => part.trim())
      .find((part) => part.startsWith("version:"))
      ?.slice(8);
    if (version) return version;
  }
  return null;
}

export function createManifest({
  version,
  notes,
  macUrl,
  macSig,
  windowsUrl,
  windowsSig,
  pubDate = new Date().toISOString(),
}) {
  const values = { version, notes, macUrl, macSig, windowsUrl, windowsSig };
  for (const [name, value] of Object.entries(values))
    if (
      typeof value !== "string" ||
      (!value.trim() && !name.toLowerCase().includes("sig"))
    )
      throw new Error(`Missing ${name}`);
  for (const [name, url] of [
    ["macUrl", macUrl],
    ["windowsUrl", windowsUrl],
  ]) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(`${name} must be an https URL`);
    }
    if (parsed.protocol !== "https:")
      throw new Error(`${name} must be an https URL`);
  }
  const artifacts = [
    ["macSig", macSig],
    ["windowsSig", windowsSig],
  ];
  for (const [name, signature] of artifacts) {
    if (!signature.trim()) throw new Error(`${name} is empty`);
    if (trustedVersion(signature.trim()) !== version)
      throw new Error(`${name} trusted comment version must match ${version}`);
  }
  if (Number.isNaN(Date.parse(pubDate)) || !/[zZ]|[+-]\d\d:\d\d$/.test(pubDate))
    throw new Error("pubDate must be RFC 3339");
  return {
    version,
    notes,
    pub_date: pubDate,
    platforms: {
      "darwin-aarch64": { url: macUrl, signature: macSig.trim() },
      "windows-x86_64": { url: windowsUrl, signature: windowsSig.trim() },
    },
  };
}

async function main(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    if (!flag?.startsWith("--") || !argv[i + 1])
      throw new Error(`Expected ${flag ?? "an option"} and its value`);
    args[flag.slice(2)] = argv[i + 1];
  }
  const required = [
    "version",
    "notes",
    "mac-url",
    "mac-sig",
    "windows-url",
    "windows-sig",
    "out",
  ];
  for (const key of required)
    if (!args[key]) throw new Error(`Missing --${key}`);
  const [macSig, windowsSig] = await Promise.all([
    readFile(args["mac-sig"], "utf8"),
    readFile(args["windows-sig"], "utf8"),
  ]);
  const manifest = createManifest({
    version: args.version,
    notes: args.notes,
    macUrl: args["mac-url"],
    macSig,
    windowsUrl: args["windows-url"],
    windowsSig,
  });
  await writeFile(args.out, `${JSON.stringify(manifest, null, 2)}\n`);
}
if (
  process.argv[1] &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href
) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

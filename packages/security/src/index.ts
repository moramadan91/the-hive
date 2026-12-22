import {
  createHmac,
  createPublicKey,
  createPrivateKey,
  sign,
  timingSafeEqual,
  verify,
} from "node:crypto";
const marker = "[redacted]";
const ansi = /\x1b\[[0-?]*[ -/]*[@-~]/g;
/** `max_tokens` and `tokenizer` name an amount or a tool, not a secret. */
const isCount = (key: string) => /tokens$|tokenizer/.test(key);
const patterns: { pattern: RegExp; replace: (args: string[]) => string }[] = [
  {
    pattern: /\beyJ[A-Za-z0-9_-]{0,4096}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
    replace: () => marker,
  },
  { pattern: /\bsk-ant-[A-Za-z0-9_-]{8,}\b/g, replace: () => marker },
  { pattern: /\bsk-[A-Za-z0-9_-]{8,}\b/g, replace: () => marker },
  {
    pattern: /\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{8,}\b/g,
    replace: () => marker,
  },
  { pattern: /\bgithub_pat_[A-Za-z0-9_]{8,}\b/g, replace: () => marker },
  { pattern: /\bglpat-[A-Za-z0-9_-]{8,}\b/g, replace: () => marker },
  { pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, replace: () => marker },
  { pattern: /\bxox[baprs]-[A-Za-z0-9-]{8,}\b/g, replace: () => marker },
  { pattern: /\bAIza[A-Za-z0-9_-]{20,}\b/g, replace: () => marker },
  { pattern: /\bsb(?:_secret_|p_)[A-Za-z0-9_-]{8,}\b/g, replace: () => marker },
  { pattern: /\bnpm_[A-Za-z0-9]{8,}\b/g, replace: () => marker },
  {
    pattern: /\b(Authorization\s*:\s*(?:Bearer|Basic)\s+)\S+/gi,
    replace: (a) => a[1]! + marker,
  },
  {
    pattern: /\b([a-z][a-z0-9+.-]{0,20}:\/\/[^\s/:@]+:)([^\s/@]+)(@)/gi,
    replace: (a) => a[1]! + marker + a[3]!,
  },
  {
    pattern:
      /((?:["']?\b[a-z0-9_-]{0,64}(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY)[a-z0-9_-]{0,64}["']?)\s*(?:=|:)\s*)(?:["'])([^"']*)(["'])/gi,
    replace: (a) => {
      const key = a[1]!
        .split(/[=:]/, 1)[0]!
        .replace(/["']/g, "")
        .trim()
        .toLowerCase();
      return isCount(key) ? a[0]! : a[1]! + marker + a[3]!;
    },
  },
  {
    pattern:
      /((?:["']?\b[a-z0-9_-]{0,64}(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY)[a-z0-9_-]{0,64}["']?)\s*(?:=|:)\s*)([^\s,;]+)/gi,
    replace: (a) => {
      const key = a[1]!
        .split(/[=:]/, 1)[0]!
        .replace(/["']/g, "")
        .trim()
        .toLowerCase();
      return isCount(key) ? a[0]! : a[1]! + marker;
    },
  },
];

function redactLine(input: string, inPem: { value: boolean }): string {
  let text = input.replace(ansi, "");
  if (inPem.value) {
    const end =
      /-----END (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/.exec(
        text,
      );
    if (!end) return "";
    text = marker + text.slice(end.index + end[0].length);
    inPem.value = false;
  }
  const wholePem =
    /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g;
  text = text.replace(wholePem, marker);
  const begin =
    /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/.exec(
      text,
    );
  if (begin) {
    const end =
      /-----END (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/.exec(
        text.slice(begin.index),
      );
    if (!end) {
      inPem.value = true;
      text = text.slice(0, begin.index) + marker;
    }
  }
  for (const { pattern, replace } of patterns) {
    pattern.lastIndex = 0;
    text = text.replace(pattern, (...args: unknown[]) =>
      replace(args.map(String)),
    );
  }
  return text;
}

/** A place in a very long line that does not lie inside a possible secret. */
function safeCut(text: string): number {
  const last = text.length - 1024;
  for (let cut = last; cut > last - 8192; cut--)
    if (
      /[^\w.+/=:"'~-]/.test(text[cut]!) &&
      !/(?:[=:]|Bearer|Basic)\s*$/i.test(text.slice(cut - 16, cut))
    )
      return cut;
  return last;
}

export function createRedactor(): {
  push(chunk: string): string;
  end(): string;
} {
  let pending = "";
  const pem = { value: false };
  const process = (value: string): string =>
    value
      .split(/(?<=\n)/)
      .map((line) => {
        const newline = line.endsWith("\n") ? "\n" : "";
        return redactLine(newline ? line.slice(0, -1) : line, pem) + newline;
      })
      .join("");
  return {
    push(chunk) {
      pending += chunk;
      const lines = pending.split(/(?<=\n)/);
      pending = lines.pop() ?? "";
      let output = process(lines.join(""));
      while (pending.length > 65536) {
        const cut = safeCut(pending);
        const prefix = pending.slice(0, cut);
        output += process(prefix);
        pending = pending.slice(cut);
      }
      return output;
    },
    end() {
      const result = process(pending);
      pending = "";
      return result;
    },
  };
}

export function redact(text: string): string {
  const redactor = createRedactor();
  return redactor.push(text) + redactor.end();
}

const publicPrefix = Buffer.from("302a300506032b6570032100", "hex");
const privatePrefix = Buffer.from("302e020100300506032b657004220420", "hex");
const commandBytes = (payload: string) =>
  Buffer.from(`hive-command-v1\n${payload}`, "utf8");
export function signCommand(payload: string, privateKey: string): string {
  const encoded = Buffer.from(privateKey, "base64");
  const key =
    encoded.length === 32
      ? createPrivateKey({
          key: Buffer.concat([privatePrefix, encoded]),
          format: "der",
          type: "pkcs8",
        })
      : createPrivateKey({ key: encoded, format: "der", type: "pkcs8" });
  return sign(null, commandBytes(payload), key).toString("base64");
}
export function verifyCommand(
  payload: unknown,
  signature: unknown,
  publicKey: unknown,
): boolean {
  try {
    if (
      typeof payload !== "string" ||
      typeof signature !== "string" ||
      typeof publicKey !== "string"
    )
      return false;
    const key = Buffer.from(publicKey, "base64"),
      sig = Buffer.from(signature, "base64");
    if (
      key.length !== 32 ||
      sig.length !== 64 ||
      key.toString("base64") !== publicKey ||
      sig.toString("base64") !== signature
    )
      return false;
    return verify(
      null,
      commandBytes(payload),
      createPublicKey({
        key: Buffer.concat([publicPrefix, key]),
        format: "der",
        type: "spki",
      }),
      sig,
    );
  } catch {
    return false;
  }
}
export function pairingProof(
  secret: string | Uint8Array,
  pairingId: string,
  desktopKey: string,
  mobileId: string,
  mobileKey: string,
): string {
  const key =
    typeof secret === "string"
      ? Buffer.from(secret, "base64url")
      : Buffer.from(secret);
  if (key.length !== 32) throw new Error("Pairing secret must be 32 bytes");
  return createHmac("sha256", key)
    .update(
      `hive-pairing-v1\n${pairingId}\n${desktopKey}\n${mobileId}\n${mobileKey}`,
      "utf8",
    )
    .digest("base64");
}
export function sameProof(a: string, b: string): boolean {
  try {
    const x = Buffer.from(a, "base64"),
      y = Buffer.from(b, "base64");
    return (
      x.length === 32 &&
      y.length === 32 &&
      x.toString("base64") === a &&
      y.toString("base64") === b &&
      timingSafeEqual(x, y)
    );
  } catch {
    return false;
  }
}

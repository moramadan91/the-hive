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

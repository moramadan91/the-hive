import { direction, lines, pieces } from "./words.ts";

export type Part = { text: string; look?: "bold" | "code" };
export type Block =
  | { kind: "code"; text: string }
  | { kind: "line"; dir: "rtl" | "ltr"; heading: boolean; parts: Part[] };

// Unicode marks that keep code left to right inside an Arabic line.
const keep = (text: string) => `\u2066${text}\u2069`;

/** Turns an agent's Markdown answer into what the phone draws. */
export function blocks(answer: string): Block[] {
  const whole = direction(answer);
  const out: Block[] = [];
  let code: string[] | null = null;
  for (const raw of answer.split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) {
      if (code) out.push({ kind: "code", text: code.join("\n") });
      code = code ? null : [];
      continue;
    }
    if (code) {
      code.push(raw);
      continue;
    }
    const heading = /^#{1,6}\s+/.test(raw);
    const line = raw.replace(/^#{1,6}\s+/, "").replace(/^(\s*)[-*]\s+/, "$1• ");
    const parts = line
      .split(/(`[^`]+`|\*\*[^*]+\*\*)/)
      .flatMap((text): Part[] => {
        if (/^`.+`$/.test(text))
          return [{ text: keep(text.slice(1, -1)), look: "code" }];
        if (/^\*\*.+\*\*$/.test(text))
          return [{ text: text.slice(2, -2), look: "bold" }];
        return pieces(text).map((p) => ({
          text: p.code ? keep(p.text) : p.text,
        }));
      });
    // A line of code alone follows the rest of the answer.
    const dir = /[A-Za-z\u0590-\u08ff]/.test(raw.replace(/`[^`]*`/g, ""))
      ? lines(raw)[0]!.dir
      : whole;
    out.push({ kind: "line", dir, heading, parts });
  }
  if (code?.length) out.push({ kind: "code", text: code.join("\n") });
  return out;
}

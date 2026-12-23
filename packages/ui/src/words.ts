const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]+/g;
// Code, addresses and file paths do not say which language a line is in.
const CODE = /```[^]*?(?:```|$)|`[^`\n]*`|\S*[\w-][/\\.:_]+[\w-]\S*/g;

const lean = (text: string) => {
  const words = text.replace(CODE, " ");
  const rtl = words.match(RTL)?.length ?? 0;
  const ltr = words.match(/[A-Za-z]+/g)?.length ?? 0;
  if (!rtl && !ltr) return null;
  return rtl && rtl * 2 >= ltr ? "rtl" : "ltr";
};

/** Arabic stays right to left even when it opens with an English name. */
export const direction = (text: string) => lean(text) ?? "ltr";

/** The direction of every line. Fenced code always reads left to right. */
export function lines(text: string) {
  const whole = direction(text);
  let code = false;
  return text.split("\n").map((line) => {
    const fence = /^\s*(```|~~~)/.test(line);
    const dir = code || fence ? "ltr" : (lean(line) ?? whole);
    if (fence) code = !code;
    return { line, dir } as const;
  });
}

/** Splits out code and words like --flag, which break inside Arabic. */
export const pieces = (line: string) =>
  line
    .split(/(`[^`\n]+`|[\s(]+)/)
    .flatMap((text) => {
      if (/^`.+`$/.test(text)) return [{ text, code: true }];
      const flag = /^[-./~@$#][^\s\u0590-\u08ff]*[\w/]/.exec(text)?.[0] ?? "";
      return [
        { text: flag, code: true },
        { text: text.slice(flag.length), code: false },
      ];
    })
    .filter((p) => p.text);

/** The stretches of a terminal line that must be drawn as one piece. */
export const rtlRuns = (line: string): [number, number][] =>
  [
    ...line.matchAll(
      /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc](?:.*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc])?/g,
    ),
  ].map((m) => [m.index, m.index + m[0].length]);

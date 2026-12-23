import { lines, pieces, rtlRuns } from "@the-hive/ui/words.ts";

/** Words from a person or an agent, each line in its own direction. */
export function Words({ text }: { text: string }) {
  if (!rtlRuns(text).length) return text;
  return lines(text).map(({ line, dir }, i) => (
    <span className="line" dir={dir} key={i}>
      {dir === "ltr"
        ? line || "\n"
        : pieces(line).map((p, n) =>
            p.code ? (
              <bdi dir="ltr" key={n}>
                {p.text}
              </bdi>
            ) : (
              p.text
            ),
          )}
      {dir === "rtl" && !line && "\n"}
    </span>
  ));
}

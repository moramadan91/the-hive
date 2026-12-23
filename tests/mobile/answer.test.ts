import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { blocks } from "../../apps/mobile/src/answer.ts";

const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("the phone reads directions as the desktop app does", () => {
  assert.equal(
    read("apps/mobile/src/words.ts"),
    read("packages/ui/src/words.ts"),
  );
});
test("an Arabic answer keeps its code readable on the phone", () => {
  const out = blocks(
    "## خلصت **الدخول**\n- `src/login.ts`\n- Codex شغّل --watch\n```sh\nnpm test\n\nnpm run dev\n```\nDone.",
  );
  assert.deepEqual(
    out.map((b) => (b.kind === "code" ? b.text : b.dir)),
    ["rtl", "rtl", "rtl", "npm test\n\nnpm run dev", "ltr"],
  );
  assert.deepEqual(out[0], {
    kind: "line",
    dir: "rtl",
    heading: true,
    parts: [{ text: "خلصت" }, { text: " " }, { text: "الدخول", look: "bold" }],
  });
  const item = out[1];
  assert.deepEqual(item?.kind === "line" && item.parts.at(-1), {
    text: "\u2066src/login.ts\u2069",
    look: "code",
  });
});
test("an answer cut off inside code still shows it", () => {
  assert.deepEqual(blocks("```\nnpm te"), [{ kind: "code", text: "npm te" }]);
});

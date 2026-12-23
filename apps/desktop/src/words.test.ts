import assert from "node:assert/strict";
import { test } from "node:test";
import { direction, lines, pieces, rtlRuns } from "@the-hive/ui/words.ts";

test("Arabic reads from the right, even after an English name", () => {
  assert.equal(direction("Codex خلص الشغل"), "rtl");
  assert.equal(direction("ضيف صفحة login جديدة"), "rtl");
  assert.equal(direction("صلّح `const a = await load(b, c, d)`"), "rtl");
  assert.equal(direction("Translate the word مرحبا into English"), "ltr");
  assert.equal(direction("شغّل ده:\n```\nnpm run dev in a new tab\n```"), "rtl");
  assert.equal(direction("Add a login page"), "ltr");
  assert.equal(direction(""), "ltr");
});
test("code inside an Arabic answer stays left to right", () => {
  const dirs = lines(
    "خلصت التعديل:\n- `src/app.ts`\n```\nnpm test # تجربة\n```\n\nThe tests pass.",
  ).map((l) => l.dir);
  assert.deepEqual(dirs, ["rtl", "rtl", "ltr", "ltr", "ltr", "rtl", "ltr"]);
  assert.deepEqual(
    pieces("شغّل `npm test` مع --watch.").filter((p) => p.code),
    [
      { text: "`npm test`", code: true },
      { text: "--watch", code: true },
    ],
  );
});
test("a terminal line joins its Arabic words", () => {
  assert.deepEqual(rtlRuns("$ echo مرحبا يا Codex تمام ok"), [[7, 26]]);
  assert.deepEqual(rtlRuns("npm test"), []);
});

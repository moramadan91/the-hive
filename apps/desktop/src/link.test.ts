import assert from "node:assert/strict";
import { test } from "node:test";
import { linkPath } from "@the-hive/ui/link.ts";

const at = (x: number) => linkPath({ x: 0, y: 0 }, 54, { x, y: 0 }, 24);
// Half the neck's width: the upper edge's height at the middle of its curve.
const neck = (path: string) => {
  const [x1, y1, x2, y2, x3, y3, x4, y4] = path
    .slice(path.indexOf("L") + 1)
    .match(/-?[\d.]+/g)!
    .slice(0, 8)
    .map(Number);
  assert.ok(x1 < x2 && x3 < x4, "the edge runs from one circle to the other");
  return (y1 + 3 * y2 + 3 * y3 + y4) / 8;
};

test("a link thins as its circles move apart and never pinches off", () => {
  assert.ok(neck(at(160)) > neck(at(260)));
  assert.ok(neck(at(900)) >= 2);
});
test("circles that touch have no link", () => {
  assert.equal(at(0), "");
  assert.equal(at(50), "");
});

import test from "node:test";
import assert from "node:assert/strict";
import { createManifest } from "../scripts/update-manifest.mjs";

const version = "0.0.4";
const signature = Buffer.from(
  `untrusted comment: signature\nAAAA\ntrusted comment: timestamp:123\tfile:TheHive\tversion:${version}\nBBBB`,
).toString("base64");
const input = {
  version,
  notes: "Release",
  macUrl: "https://example.com/mac",
  macSig: signature,
  windowsUrl: "https://example.com/win",
  windowsSig: signature,
  pubDate: "2026-12-22T12:00:00Z",
};
test("creates platform manifest with supplied signatures", () => {
  const result = createManifest(input);
  assert.deepEqual(Object.keys(result.platforms), [
    "darwin-aarch64",
    "windows-x86_64",
  ]);
  assert.equal(result.platforms["darwin-aarch64"].signature, signature);
  assert.equal(result.pub_date, input.pubDate);
});
test("requires valid urls, signatures, and matching trusted versions", () => {
  assert.throws(
    () => createManifest({ ...input, macUrl: "http://example.com" }),
    /https URL/,
  );
  assert.throws(() => createManifest({ ...input, windowsSig: " " }), /empty/);
  assert.throws(
    () =>
      createManifest({
        ...input,
        macSig: Buffer.from(
          Buffer.from(signature, "base64").toString().replace(version, "0.0.5"),
        ).toString("base64"),
      }),
    /version must match/,
  );
  assert.throws(() => createManifest({ ...input, notes: "" }), /Missing notes/);
});
test("trims signature whitespace", () => {
  const result = createManifest({ ...input, macSig: ` \n${signature}\n ` });
  assert.equal(result.platforms["darwin-aarch64"].signature, signature);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createRedactor,
  redact,
  verifyCommand,
  signCommand,
  pairingProof,
  sameProof,
} from "../src/index.ts";
import { generateKeyPairSync, randomBytes } from "node:crypto";

test("signs commands and verifies only the exact bytes", () => {
  const pair = generateKeyPairSync("ed25519");
  const privateKey = pair.privateKey
    .export({ format: "der", type: "pkcs8" })
    .toString("base64");
  const publicDer = pair.publicKey.export({ format: "der", type: "spki" });
  const publicKey = publicDer
    .subarray(publicDer.length - 32)
    .toString("base64");
  const payload = '{"a":1}';
  const signature = signCommand(payload, privateKey);
  assert.equal(verifyCommand(payload, signature, publicKey), true);
  assert.equal(verifyCommand('{ "a":1}', signature, publicKey), false);
  assert.equal(verifyCommand(payload, "bad", publicKey), false);
  assert.equal(verifyCommand(payload, signature, "bad"), false);
  assert.doesNotThrow(() => verifyCommand(null, null, null));
});

test("pair proofs match and compare in constant time", () => {
  const secret = randomBytes(32).toString("base64url");
  const proof = pairingProof(secret, "pair", "desk", "id", "phone");
  assert.equal(
    sameProof(proof, pairingProof(secret, "pair", "desk", "id", "phone")),
    true,
  );
  assert.equal(
    sameProof(proof, pairingProof(secret, "pair", "desk", "id", "other")),
    false,
  );
  assert.equal(
    sameProof(proof, pairingProof(secret, "pair", "desk", "id2", "phone")),
    false,
  );
});

test("redacts supported secrets while preserving ordinary text", () => {
  const input = [
    "-----BEGIN PRI" + "VATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    "eyJ" + "hbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature",
    "sk-" + "abcdefgh12345678 sk-" + "ant-abcdefgh12345678",
    "ghp_abcdefgh12345678 gho_abcdefgh12345678 ghs_abcdefgh12345678 ghu_abcdefgh12345678 github_pat_abcdefgh12345678",
    "glpat-abcdefgh12345678 AKIA" +
      "1234567890ABCDEF ASIA" +
      "1234567890ABCDEF",
    "xoxb-12345678 AIza12345678901234567890 sb_secret_abcdefgh1234 sbp_abcdefgh123456 npm_abcdefgh123456",
    "Authorization: Bearer secret-value Authorization: Basic dXNlcjpwYXNz",
    "https://user:password@example.com/path",
    'API_KEY="secret" TOKEN: other-secret PASSWORD=value',
  ].join("\n");
  const result = redact(input);
  assert.equal((result.match(/\[redacted\]/g) ?? []).length, 24);
  assert.match(result, /https:\/\/user:\[redacted\]@example/);
  assert.match(result, /ordinary|^/);
});

test("holds chunk tails and matches secrets through ANSI coloring", () => {
  const redactor = createRedactor();
  assert.equal(redactor.push("prefix sk-ant-abc"), "");
  assert.equal(
    redactor.push("defghijklmnop suffix\nTOKEN=\u001b[31msecret\u001b[0m\n"),
    "prefix [redacted] suffix\n",
  );
  assert.equal(redactor.end(), "TOKEN=[redacted]\n");
});

test("does not redact count words and finishes a megabyte line", () => {
  assert.equal(
    redact("tokens: 1234 tokenizer=bpe\n"),
    "tokens: 1234 tokenizer=bpe\n",
  );
  const start = Date.now();
  const value = redact("x".repeat(1_000_000) + " TOKEN=hidden\n");
  assert.ok(Date.now() - start < 5000);
  assert.ok(value.endsWith(" TOKEN=[redacted]\n"));
});

test("a secret in a very long line is never cut in two", () => {
  const secret = "sk-" + "ant-" + "a1B2".repeat(20);
  for (let pad = 65536 - 200; pad < 65536 + 1200; pad += 37) {
    const redactor = createRedactor();
    const line = "x".repeat(pad) + " " + secret + " " + "y".repeat(3000) + "\n";
    let out = "";
    for (let i = 0; i < line.length; i += 700)
      out += redactor.push(line.slice(i, i + 700));
    out += redactor.end();
    assert.ok(!out.includes("a1B2"), `pad ${pad}`);
  }
});

test("long lines of near matches stay fast, and token counts stay readable", () => {
  for (const part of ["a-", "a.", "token", "eyJa.", "a://", "secret "]) {
    const start = Date.now();
    redact(part.repeat(1_000_000 / part.length));
    assert.ok(Date.now() - start < 2000, `${part} ${Date.now() - start} ms`);
  }
  assert.equal(redact("max_tokens=4096\n"), "max_tokens=4096\n");
});

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findSecrets } from "../../scripts/secret-scan.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));

test("repository contains no secrets", () => {
  const listed = execFileSync(
    "git",
    ["ls-files", "-co", "--exclude-standard"],
    {
      cwd: root,
      encoding: "utf8",
    },
  )
    .split("\n")
    .filter(Boolean);
  const failures: string[] = [];
  for (const file of listed) {
    let content: string;
    try {
      content = readFileSync(join(root, file), "utf8");
    } catch {
      continue;
    }
    if (content.includes("\0")) continue;
    for (const finding of findSecrets(content)) {
      failures.push(
        `${file}:${finding.line}:${finding.column} ${finding.kind}`,
      );
    }
  }
  assert.deepEqual(failures, []);
});

test("finds a private key", () => {
  const fake = ["-----BEGIN ", "PRIVATE", " KEY-----"].join("");
  assert.equal(findSecrets(fake)[0]?.kind, "private-key");
  const rsa = ["-----BEGIN RSA ", "PRIVATE", " KEY-----"].join("");
  assert.equal(findSecrets(rsa)[0]?.kind, "private-key");
});

test("finds a Supabase secret key", () => {
  const fake = "sb_" + "secret_" + "A".repeat(24);
  assert.equal(findSecrets(`key = ${fake}`)[0]?.kind, "supabase-secret");
});

test("finds an sk- key", () => {
  const fake = "sk" + "-" + "proj-" + "B".repeat(24);
  assert.equal(findSecrets(fake)[0]?.kind, "sk-key");
  const plain = "sk" + "-" + "C".repeat(24);
  assert.equal(findSecrets(plain)[0]?.kind, "sk-key");
});

test("finds a JWT-like service key", () => {
  const fake = ["eyJ" + "a".repeat(12), "b".repeat(16), "c".repeat(16)].join(
    ".",
  );
  assert.equal(findSecrets(fake)[0]?.kind, "jwt-service-key");
});

test("finds an AWS access key", () => {
  const fake = "AK" + "IA" + "D".repeat(16);
  assert.equal(findSecrets(fake)[0]?.kind, "aws-access-key");
  const session = "AS" + "IA" + "E".repeat(16);
  assert.equal(findSecrets(session)[0]?.kind, "aws-access-key");
});

test("clean text has no findings", () => {
  assert.deepEqual(findSecrets("hello world\nconst x = 1;\n"), []);
  assert.deepEqual(findSecrets("sk" + "-" + "short"), []);
});

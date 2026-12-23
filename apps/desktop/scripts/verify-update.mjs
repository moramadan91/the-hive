// Does the signature fit the update file and the key inside the app?
// Usage: node verify-update.mjs <file> <signature file>
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [file, signatureFile] = process.argv.slice(2);
const config = JSON.parse(
  readFileSync(join(import.meta.dirname, "../src-tauri/tauri.conf.json")),
);
const lines = (base64) =>
  Buffer.from(base64, "base64").toString("utf8").split("\n");
const key = Buffer.from(lines(config.plugins.updater.pubkey)[1], "base64");
const sig = lines(readFileSync(signatureFile, "utf8"));
const signed = Buffer.from(sig[1], "base64");
const publicKey = createPublicKey({
  key: {
    kty: "OKP",
    crv: "Ed25519",
    x: key.subarray(10).toString("base64url"),
  },
  format: "jwk",
});
const hash = createHash("blake2b512").update(readFileSync(file)).digest();
const comment = Buffer.from(sig[2].replace("trusted comment: ", ""));
const ok =
  signed.subarray(2, 10).equals(key.subarray(2, 10)) &&
  verify(null, hash, publicKey, signed.subarray(10)) &&
  verify(
    null,
    Buffer.concat([signed.subarray(10), comment]),
    publicKey,
    Buffer.from(sig[3], "base64"),
  );
console.log(`${ok ? "signature fits" : "WRONG SIGNATURE"}: ${comment}`);
process.exitCode = ok ? 0 : 1;

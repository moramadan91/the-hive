import test from "node:test";
import assert from "node:assert/strict";
import {
  keyPair,
  commandPayload,
  signCommand,
  pairingProof,
  secretHash,
  parseOffer,
  toBase64,
  toBase64Url,
} from "../../apps/mobile/src/protocol.ts";
import {
  verifyCommand,
  pairingProof as checkProof,
} from "../../packages/security/src/index.ts";
const random = (n: number) => Uint8Array.from({ length: n }, (_, i) => i + 1);
test("mobile command signatures and pairing proof match desktop", () => {
  const kp = keyPair(random);
  const payload = commandPayload({
    requestId: "00000000-0000-4000-8000-000000000001",
    senderDeviceId: "00000000-0000-4000-8000-000000000002",
    targetDeviceId: "00000000-0000-4000-8000-000000000003",
    now: Date.parse("2026-12-23T12:00:00Z"),
    lifetime: 60_000,
    command: {
      type: "task_control",
      task_id: "00000000-0000-4000-8000-000000000004",
      action: "cancel",
    },
  });
  assert.equal(
    verifyCommand(
      payload,
      signCommand(payload, kp.privateKey),
      toBase64(kp.publicKey),
    ),
    true,
  );
  const sec = random(32);
  const proof = pairingProof(
    sec,
    "pair",
    "desktop",
    "phone",
    toBase64(kp.publicKey),
  );
  assert.equal(
    proof,
    checkProof(sec, "pair", "desktop", "phone", toBase64(kp.publicKey)),
  );
  assert.equal(secretHash(sec).length, 64);
});
test("pairing offers are strict, valid, and unexpired", () => {
  const kp = keyPair(random),
    now = Date.parse("2026-12-23T12:00:00Z"),
    offer = {
      version: 1,
      pairing_id: "00000000-0000-4000-8000-000000000001",
      secret: toBase64Url(random(32)),
      desktop_device_id: "00000000-0000-4000-8000-000000000002",
      desktop_public_key: toBase64(kp.publicKey),
      expires_at: new Date(now + 60000).toISOString(),
    };
  assert.deepEqual(parseOffer(JSON.stringify(offer), now), offer);
  assert.throws(
    () => parseOffer(JSON.stringify({ ...offer, extra: true }), now),
    /not valid/,
  );
  assert.throws(
    () =>
      parseOffer(
        JSON.stringify({
          ...offer,
          expires_at: new Date(now - 1).toISOString(),
        }),
        now,
      ),
    /expired/,
  );
});

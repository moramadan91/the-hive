import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hmac } from "@noble/hashes/hmac.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export type PairingOffer = {
  version: 1;
  pairing_id: string;
  secret: string;
  desktop_device_id: string;
  desktop_public_key: string;
  expires_at: string;
};
export const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
export const fromBase64 = (text: string) => {
  const s = atob(text);
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
export const toBase64Url = (bytes: Uint8Array) =>
  toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromBase64Url = (text: string) =>
  fromBase64(
    text.replace(/-/g, "+").replace(/_/g, "/") +
      "=".repeat((4 - (text.length % 4)) % 4),
  );
export function keyPair(random: (length: number) => Uint8Array) {
  const privateKey = random(32);
  if (privateKey.length !== 32) throw new Error("Could not create phone key.");
  return { privateKey, publicKey: ed25519.getPublicKey(privateKey) };
}
export function commandPayload(input: {
  requestId: string;
  senderDeviceId: string;
  targetDeviceId: string;
  command: unknown;
  now: number;
  /** At most 24 hours. */
  lifetime: number;
}) {
  return JSON.stringify({
    protocol_version: 1,
    request_id: input.requestId,
    sender_device_id: input.senderDeviceId,
    target_device_id: input.targetDeviceId,
    issued_at: new Date(input.now).toISOString(),
    expires_at: new Date(input.now + input.lifetime).toISOString(),
    command: input.command,
  });
}
export function signCommand(payload: string, privateKey: Uint8Array) {
  return toBase64(
    ed25519.sign(
      new TextEncoder().encode(`hive-command-v1\n${payload}`),
      privateKey,
    ),
  );
}
export function pairingProof(
  secret: Uint8Array,
  pairingId: string,
  desktopKey: string,
  mobileId: string,
  mobileKey: string,
) {
  const msg = new TextEncoder().encode(
    `hive-pairing-v1\n${pairingId}\n${desktopKey}\n${mobileId}\n${mobileKey}`,
  );
  return toBase64(hmac(sha256, secret, msg));
}
export const secretHash = (secret: Uint8Array) => bytesToHex(sha256(secret));
export function parseOffer(raw: string, now: number): PairingOffer {
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    throw new Error("This code is not valid.");
  }
  if (!x || typeof x !== "object" || Array.isArray(x))
    throw new Error("This code is not valid.");
  const o = x as Record<string, unknown>;
  if (
    Object.keys(o).sort().join(",") !==
      "desktop_device_id,desktop_public_key,expires_at,pairing_id,secret,version" ||
    o.version !== 1 ||
    typeof o.pairing_id !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(o.pairing_id) ||
    typeof o.desktop_device_id !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(o.desktop_device_id) ||
    typeof o.desktop_public_key !== "string" ||
    typeof o.secret !== "string" ||
    typeof o.expires_at !== "string"
  )
    throw new Error("This code is not valid.");
  try {
    if (
      fromBase64(o.desktop_public_key).length !== 32 ||
      toBase64(fromBase64(o.desktop_public_key)) !== o.desktop_public_key ||
      fromBase64Url(o.secret).length !== 32 ||
      toBase64Url(fromBase64Url(o.secret)) !== o.secret
    )
      throw 0;
  } catch {
    throw new Error("This code is not valid.");
  }
  const expiry = Date.parse(o.expires_at);
  if (!Number.isFinite(expiry) || expiry <= now)
    throw new Error("This code has expired. Ask your computer for a new code.");
  if (expiry > now + 5 * 60_000 + 60_000)
    throw new Error("This code is not valid.");
  return o as PairingOffer;
}

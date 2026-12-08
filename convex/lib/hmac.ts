/**
 * HMAC-SHA256 signing for Convex <-> n8n webhooks.
 *
 * Signed string:   `${timestamp}.${rawBody}`
 * Headers:         X-LendLoop-Timestamp (unix seconds), X-LendLoop-Signature (hex)
 *
 * Uses the Web Crypto API so the same code runs in Convex's default runtime
 * (HTTP actions cannot use "use node"), in Node 20+ and in Vitest.
 */

export const TIMESTAMP_HEADER = "X-LendLoop-Timestamp";
export const SIGNATURE_HEADER = "X-LendLoop-Signature";
export const MAX_SKEW_SECONDS = 300;

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

export async function signPayload(
  secret: string,
  rawBody: string,
  timestamp: number = Math.floor(Date.now() / 1000),
): Promise<{ timestamp: string; signature: string }> {
  const ts = String(timestamp);
  return { timestamp: ts, signature: await hmacSha256Hex(secret, `${ts}.${rawBody}`) };
}

/**
 * Constant-time comparison. Node's crypto.timingSafeEqual is not available in
 * Convex's default runtime, so this is the same algorithm: always walk the
 * full length and fold differences with XOR/OR, never return early.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "MISSING_HEADERS" | "BAD_TIMESTAMP" | "EXPIRED" | "BAD_SIGNATURE" };

export async function verifySignature(params: {
  secret: string;
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  nowSeconds?: number;
}): Promise<VerifyResult> {
  const { secret, rawBody, timestamp, signature } = params;
  if (!timestamp || !signature) return { ok: false, reason: "MISSING_HEADERS" };
  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "BAD_TIMESTAMP" };

  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  // Replay window: reject anything older or further in the future than 5 min.
  if (Math.abs(now - Number(timestamp)) > MAX_SKEW_SECONDS) return { ok: false, reason: "EXPIRED" };

  const expected = await hmacSha256Hex(secret, `${timestamp}.${rawBody}`);
  // Accept an optional "sha256=" prefix some tools add.
  const provided = signature.trim().toLowerCase().replace(/^sha256=/, "");
  if (!timingSafeEqual(expected, provided)) return { ok: false, reason: "BAD_SIGNATURE" };
  return { ok: true };
}

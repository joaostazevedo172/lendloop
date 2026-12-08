import { describe, expect, it } from "vitest";
import { hmacSha256Hex, signPayload, timingSafeEqual, verifySignature } from "../convex/lib/hmac";

const secret = "test-secret-please-change";
const body = JSON.stringify({ type: "loan.overdue", loanId: "abc" });

describe("HMAC-SHA256 signatures", () => {
  it("matches a known HMAC-SHA256 vector (RFC 4231 case 2)", async () => {
    expect(await hmacSha256Hex("Jefe", "what do ya want for nothing?")).toBe(
      "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
    );
  });

  it("signs `${timestamp}.${rawBody}` and verifies a fresh signature", async () => {
    const now = 1_800_000_000;
    const { timestamp, signature } = await signPayload(secret, body, now);
    expect(timestamp).toBe(String(now));
    expect(signature).toBe(await hmacSha256Hex(secret, `${now}.${body}`));
    expect(await verifySignature({ secret, rawBody: body, timestamp, signature, nowSeconds: now + 10 })).toEqual({ ok: true });
  });

  it("accepts a 'sha256=' prefix", async () => {
    const now = 1_800_000_000;
    const { timestamp, signature } = await signPayload(secret, body, now);
    const res = await verifySignature({ secret, rawBody: body, timestamp, signature: `sha256=${signature}`, nowSeconds: now });
    expect(res.ok).toBe(true);
  });

  it("rejects an expired timestamp (> 5 minutes old) even with a valid signature", async () => {
    const signedAt = 1_800_000_000;
    const { timestamp, signature } = await signPayload(secret, body, signedAt);
    const res = await verifySignature({ secret, rawBody: body, timestamp, signature, nowSeconds: signedAt + 301 });
    expect(res).toEqual({ ok: false, reason: "EXPIRED" });
  });

  it("accepts exactly at the 300 s boundary and rejects timestamps from the future", async () => {
    const signedAt = 1_800_000_000;
    const { timestamp, signature } = await signPayload(secret, body, signedAt);
    expect((await verifySignature({ secret, rawBody: body, timestamp, signature, nowSeconds: signedAt + 300 })).ok).toBe(true);
    expect(await verifySignature({ secret, rawBody: body, timestamp, signature, nowSeconds: signedAt - 301 })).toEqual({
      ok: false,
      reason: "EXPIRED",
    });
  });

  it("rejects a tampered body, a wrong secret and a garbage signature", async () => {
    const now = 1_800_000_000;
    const { timestamp, signature } = await signPayload(secret, body, now);
    const tampered = body.replace("abc", "xyz");
    expect(await verifySignature({ secret, rawBody: tampered, timestamp, signature, nowSeconds: now })).toEqual({
      ok: false,
      reason: "BAD_SIGNATURE",
    });
    expect((await verifySignature({ secret: "other", rawBody: body, timestamp, signature, nowSeconds: now })).ok).toBe(false);
    expect((await verifySignature({ secret, rawBody: body, timestamp, signature: "deadbeef", nowSeconds: now })).ok).toBe(false);
  });

  it("rejects a valid signature replayed with a different timestamp", async () => {
    const now = 1_800_000_000;
    const { signature } = await signPayload(secret, body, now);
    const res = await verifySignature({ secret, rawBody: body, timestamp: String(now + 1), signature, nowSeconds: now + 1 });
    expect(res).toEqual({ ok: false, reason: "BAD_SIGNATURE" });
  });

  it("rejects missing headers and non-numeric timestamps", async () => {
    expect(await verifySignature({ secret, rawBody: body, timestamp: null, signature: "x" })).toEqual({
      ok: false,
      reason: "MISSING_HEADERS",
    });
    expect(await verifySignature({ secret, rawBody: body, timestamp: "12abc", signature: "x" })).toEqual({
      ok: false,
      reason: "BAD_TIMESTAMP",
    });
  });

  it("timingSafeEqual compares full strings, including different lengths", () => {
    expect(timingSafeEqual("abcdef", "abcdef")).toBe(true);
    expect(timingSafeEqual("abcdef", "abcdeg")).toBe(false);
    expect(timingSafeEqual("abc", "abcdef")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
  });
});

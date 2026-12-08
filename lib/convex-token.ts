import "server-only";
import { auth } from "@clerk/nextjs/server";

/**
 * Clerk token Convex accepts, read on the server. Mirrors what
 * ConvexProviderWithClerk does in the browser: Clerk's native Convex
 * integration marks the session token itself with `aud: "convex"`; older
 * setups use a JWT template named "convex". Returns null if neither exists.
 */
export async function getConvexToken(): Promise<string | null> {
  const { getToken, sessionClaims } = await auth();
  try {
    if (sessionClaims?.aud === "convex") return await getToken();
    return await getToken({ template: "convex" });
  } catch {
    return null;
  }
}

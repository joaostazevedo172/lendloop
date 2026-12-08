import { ConvexError } from "convex/values";

/**
 * Stable error codes the UI can map to friendly messages. Messages never
 * include personal data or internal ids.
 */
export type ErrorCode =
  | "UNAUTHENTICATED"
  | "USER_NOT_FOUND"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_ARGUMENT"
  | "INVALID_TRANSITION"
  | "CONFLICT";

export function fail(code: ErrorCode, message?: string): never {
  throw new ConvexError({ code, message: message ?? code });
}

import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Attaches the Clerk session to every request so `auth()` works in server
 * components. Authorisation is NOT decided here: each protected layout checks
 * the session, and every Convex function checks identity and role itself.
 */
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};

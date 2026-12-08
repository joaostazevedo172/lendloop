import { auth } from "@clerk/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ModerationDashboard } from "@/components/moderation-dashboard";
import { api } from "@/convex/_generated/api";

export const metadata: Metadata = { title: "Moderation" };

/**
 * Server-side gate so members never receive the moderation UI. This is a UX
 * guard only: every moderation query/mutation re-checks the role in Convex.
 */
export default async function ModerationPage() {
  const { getToken } = await auth();
  const token = await getToken({ template: "convex" });
  if (!token) notFound();
  const me = await fetchQuery(api.users.me, {}, { token }).catch(() => null);
  if (me?.role !== "moderator") notFound();
  return <ModerationDashboard />;
}

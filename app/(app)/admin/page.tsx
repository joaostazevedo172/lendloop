import { fetchQuery } from "convex/nextjs";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminDashboard } from "@/components/admin-dashboard";
import { api } from "@/convex/_generated/api";
import { getConvexToken } from "@/lib/convex-token";

export const metadata: Metadata = { title: "Admin" };

/**
 * Server-side gate so regular users never receive the admin UI. This is a UX
 * guard only: every admin query/mutation re-checks the role in Convex.
 */
export default async function AdminPage() {
  const token = await getConvexToken();
  if (!token) notFound();
  const me = await fetchQuery(api.users.me, {}, { token, url: process.env.NEXT_PUBLIC_CONVEX_URL }).catch(() => null);
  if (me?.role !== "admin") notFound();
  return <AdminDashboard />;
}

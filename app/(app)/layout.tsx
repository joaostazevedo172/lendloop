import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { EnsureUser } from "@/components/ensure-user";

/** Signed-in area. The session check lives here, at the resource, not in proxy.ts. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  return <EnsureUser>{children}</EnsureUser>;
}

"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/lib/utils";
import { ErrorState, ListSkeleton } from "./ui/states";

/**
 * Makes sure the Convex user row exists before rendering signed-in pages,
 * so queries never hit USER_NOT_FOUND on a first visit.
 */
export function EnsureUser({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const ensure = useMutation(api.users.ensureCurrent);
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // Once per page load: creates the user row, or refreshes name/email from the token.
  useEffect(() => {
    if (!isAuthenticated || me === undefined || started.current) return;
    started.current = true;
    ensure({}).catch((e) => {
      if (me === null) setError(errorMessage(e));
    });
  }, [isAuthenticated, me, ensure]);

  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  // Signed in with Clerk (the server layout checked) but Convex rejected the
  // token: usually the Clerk "Convex" integration / JWT template is missing or
  // CLERK_JWT_ISSUER_DOMAIN doesn't match. Say so instead of spinning forever.
  if (!isLoading && !isAuthenticated)
    return (
      <ErrorState
        message="You're signed in, but we couldn't connect your account to LendLoop's database. Please try again in a moment."
        onRetry={() => location.reload()}
      />
    );
  if (isLoading || !me) return <ListSkeleton />;
  return <>{children}</>;
}

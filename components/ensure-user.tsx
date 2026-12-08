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

  useEffect(() => {
    if (!isAuthenticated || me !== null || started.current) return;
    started.current = true;
    ensure({}).catch((e) => setError(errorMessage(e)));
  }, [isAuthenticated, me, ensure]);

  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  if (isLoading || !isAuthenticated || !me) return <ListSkeleton />;
  return <>{children}</>;
}

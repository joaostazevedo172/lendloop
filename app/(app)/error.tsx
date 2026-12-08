"use client";

import { ErrorState } from "@/components/ui/states";
import { errorMessage } from "@/lib/utils";

export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorState message={errorMessage(error)} onRetry={reset} />;
}

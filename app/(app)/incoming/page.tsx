"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { LoanCard } from "@/components/loan-card";
import { Button } from "@/components/ui/button";
import { EmptyState, ListSkeleton } from "@/components/ui/states";
import { api } from "@/convex/_generated/api";

export default function IncomingPage() {
  const loans = useQuery(api.loans.incoming);
  const pending = loans?.filter((l) => l.status === "pending").length ?? 0;
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-[-0.02em]">Incoming requests</h1>
        <p className="mt-1 text-sm text-muted">
          {pending > 0 ? `${pending} waiting for your answer.` : "Requests for your tools land here."}
        </p>
      </header>
      {loans === undefined ? (
        <ListSkeleton />
      ) : loans.length === 0 ? (
        <EmptyState
          title="No requests yet"
          body="When a neighbour asks to borrow one of your tools, you'll approve or decline it here."
          action={
            <Button asChild variant="secondary">
              <Link href="/my-tools">Manage my tools</Link>
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {loans.map((loan) => (
            <LoanCard key={loan._id} loan={loan} role="owner" />
          ))}
        </ul>
      )}
    </div>
  );
}

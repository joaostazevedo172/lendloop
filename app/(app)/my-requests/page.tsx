"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { LoanCard } from "@/components/loan-card";
import { Button } from "@/components/ui/button";
import { EmptyState, ListSkeleton } from "@/components/ui/states";
import { api } from "@/convex/_generated/api";

export default function MyRequestsPage() {
  const loans = useQuery(api.loans.mine);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-[-0.02em]">My requests</h1>
        <p className="mt-1 text-sm text-muted">Tools you&apos;ve asked to borrow, and where each one stands.</p>
      </header>
      {loans === undefined ? (
        <ListSkeleton />
      ) : loans.length === 0 ? (
        <EmptyState
          title="No requests yet"
          body="Find something on the shelf and ask to borrow it."
          action={
            <Button asChild>
              <Link href="/tools">Browse tools</Link>
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {loans.map((loan) => (
            <LoanCard key={loan._id} loan={loan} role="borrower" />
          ))}
        </ul>
      )}
    </div>
  );
}

"use client";

import { SignInButton } from "@clerk/nextjs";
import { Authenticated, Unauthenticated, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Category } from "@/convex/lib/domain";
import { useDebounced } from "@/lib/use-debounced";
import { CatalogFilters } from "./catalog-filters";
import { categoryLabel } from "./tool-card";
import { Button } from "./ui/button";
import { EmptyState, Skeleton } from "./ui/states";

/**
 * Read-only list for visitors. The query itself (tools.publicList) returns
 * only name + category, so there is nothing else to leak.
 */
export function PublicCatalog() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | undefined>();
  const debounced = useDebounced(search);
  const tools = useQuery(api.tools.publicList, { search: debounced || undefined, category });

  return (
    <section aria-labelledby="catalog-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="catalog-heading" className="text-2xl font-semibold tracking-[-0.01em]">
            On the shelf now
          </h2>
          <p className="mt-1 text-sm text-muted">Sign in to see availability and ask to borrow.</p>
        </div>
        <Unauthenticated>
          <SignInButton mode="modal">
            <Button>Sign in to lend or borrow</Button>
          </SignInButton>
        </Unauthenticated>
        <Authenticated>
          <Button asChild>
            <Link href="/tools">Go to the catalogue</Link>
          </Button>
        </Authenticated>
      </div>
      <CatalogFilters search={search} onSearch={setSearch} category={category} onCategory={setCategory} />
      {tools === undefined ? (
        <div className="space-y-2" role="status" aria-label="Loading tools">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : tools.length === 0 ? (
        <EmptyState
          title={search || category ? "No tools match that" : "The shelf is empty"}
          body={
            search || category
              ? "Try another word or clear the category filter."
              : "Be the first on your street to list a tool. It takes a minute."
          }
        />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface">
          {tools.map((tool) => (
            <li key={tool._id} className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
              <span className="font-medium">{tool.name}</span>
              <span className="shrink-0 text-xs font-medium uppercase tracking-[0.08em] text-muted">
                {categoryLabel(tool.category)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

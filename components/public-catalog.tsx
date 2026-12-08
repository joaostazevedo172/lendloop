"use client";

import { SignInButton } from "@clerk/nextjs";
import { Authenticated, Unauthenticated, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Category } from "@/convex/lib/domain";
import { useDebounced } from "@/lib/use-debounced";
import { CatalogFilters } from "./catalog-filters";
import { ToolCard } from "./tool-card";
import { Button } from "./ui/button";
import { EmptyState, Skeleton } from "./ui/states";

/** Read-only catalogue for visitors. Same public projection as signed-in browsing. */
export function PublicCatalog() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | undefined>();
  const debounced = useDebounced(search);
  const tools = useQuery(api.tools.catalog, { search: debounced || undefined, category });

  return (
    <section aria-labelledby="catalog-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="catalog-heading" className="text-2xl font-semibold tracking-[-0.01em]">
            On the shelf now
          </h2>
          <p className="mt-1 text-sm text-muted">Owners show a first name and rough area only.</p>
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading tools">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-72" />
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
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <li key={tool._id}>
              <ToolCard tool={tool} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

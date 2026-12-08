"use client";

import { useMutation, useQuery } from "convex/react";
import { Flag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CatalogFilters } from "@/components/catalog-filters";
import { ReasonDialog } from "@/components/reason-dialog";
import { RequestDialog } from "@/components/request-dialog";
import { ToolCard } from "@/components/tool-card";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { api } from "@/convex/_generated/api";
import type { Category } from "@/convex/lib/domain";
import { useDebounced } from "@/lib/use-debounced";

export default function ToolsPage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | undefined>();
  const debounced = useDebounced(search);
  const tools = useQuery(api.tools.catalog, { search: debounced || undefined, category });
  const report = useMutation(api.tools.report);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.02em]">Browse tools</h1>
          <p className="mt-1 text-sm text-muted">Availability updates live as neighbours lend and return.</p>
        </div>
        <Button asChild variant="secondary">
          <Link href="/my-tools">List a tool</Link>
        </Button>
      </header>
      <CatalogFilters search={search} onSearch={setSearch} category={category} onCategory={setCategory} />
      {tools === undefined ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading tools">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-80" />
          ))}
        </div>
      ) : tools.length === 0 ? (
        <EmptyState
          title={search || category ? "No tools match that" : "Nothing listed yet"}
          body={search || category ? "Try another word or clear the filter." : "List the first tool on your street."}
          action={
            <Button asChild>
              <Link href="/my-tools">List a tool</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <li key={tool._id}>
              <ToolCard
                tool={tool}
                footer={
                  tool.isMine ? (
                    <p className="rounded-[var(--radius-md)] bg-black/[0.04] px-3 py-2 text-center text-sm text-muted">This is your tool</p>
                  ) : (
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <RequestDialog tool={tool} />
                      </div>
                      <ReasonDialog
                        trigger={
                          <Button variant="ghost" size="icon" aria-label={`Report ${tool.title}`}>
                            <Flag />
                          </Button>
                        }
                        title="Report this listing"
                        description="Moderators will review it. The owner won't see who reported."
                        label="What's wrong with it?"
                        submitLabel="Send report"
                        successMessage="Thanks — a moderator will take a look."
                        onSubmit={(reason) => report({ toolId: tool._id, reason })}
                      />
                    </div>
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

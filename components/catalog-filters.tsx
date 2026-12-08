"use client";

import { Search } from "lucide-react";
import { CATEGORIES, type Category } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";
import { Input } from "./ui/field";

export function CatalogFilters({
  search,
  onSearch,
  category,
  onCategory,
}: {
  search: string;
  onSearch: (v: string) => void;
  category: Category | undefined;
  onCategory: (v: Category | undefined) => void;
}) {
  const chip = (active: boolean) =>
    cn(
      "h-9 shrink-0 rounded-full border px-3.5 text-sm transition-colors duration-150",
      active ? "border-fg bg-fg text-bg" : "border-border bg-surface text-fg hover:border-[#cfccc1]",
    );
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <label htmlFor="tool-search" className="sr-only">
          Search tools
        </label>
        <Input
          id="tool-search"
          type="search"
          placeholder="Search drills, ladders, hedge trimmers…"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          className="pl-9"
        />
      </div>
      <div role="group" aria-label="Filter by category" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <button type="button" className={chip(!category)} aria-pressed={!category} onClick={() => onCategory(undefined)}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            className={chip(category === c.value)}
            aria-pressed={category === c.value}
            onClick={() => onCategory(category === c.value ? undefined : c.value)}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

import { BadgeCheck, MapPin } from "lucide-react";
import type { PublicTool } from "@/convex/tools";
import { CATEGORIES, CONDITIONS, TOOL_STATUS_LABEL } from "@/convex/lib/domain";
import { Badge } from "./ui/badge";

export const categoryLabel = (value: string) => CATEGORIES.find((c) => c.value === value)?.label ?? value;
export const conditionLabel = (value: string | null | undefined) =>
  value ? (CONDITIONS.find((c) => c.value === value)?.label ?? value) : null;

export function ToolStatusBadge({ status }: { status: PublicTool["status"] }) {
  const tone = status === "available" ? "accent" : status === "borrowed" ? "warn" : "neutral";
  return <Badge tone={tone}>{TOOL_STATUS_LABEL[status]}</Badge>;
}

/** Renders only the public projection, so it can't leak private fields. */
export function ToolCard({ tool, footer }: { tool: PublicTool; footer?: React.ReactNode }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface">
      {tool.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- user-supplied https URLs from any host
        <img src={tool.imageUrl} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <div className="grid aspect-[4/3] place-items-center bg-[repeating-linear-gradient(135deg,transparent_0_10px,rgba(0,0,0,0.025)_10px_20px)] text-xs font-medium uppercase tracking-[0.08em] text-muted">
          {categoryLabel(tool.category)}
        </div>
      )}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-semibold leading-snug tracking-[-0.01em]">{tool.title}</h3>
          <ToolStatusBadge status={tool.status} />
        </div>
        {tool.description ? <p className="line-clamp-2 text-sm leading-relaxed text-muted">{tool.description}</p> : null}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1 text-fg">
            {tool.owner.displayName}
            {tool.owner.trustedLender ? (
              <BadgeCheck className="size-4 text-accent" aria-label="Trusted lender" />
            ) : null}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5" aria-hidden />
            {tool.region}
          </span>
          {tool.condition ? <span>{conditionLabel(tool.condition)}</span> : null}
          <span>up to {tool.maxLoanDays} {tool.maxLoanDays === 1 ? "day" : "days"}</span>
        </div>
        {footer}
      </div>
    </article>
  );
}

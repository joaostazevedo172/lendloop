"use client";

import { useMutation, useQuery } from "convex/react";
import { BadgeCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { cn, errorMessage, formatDate, timeAgo } from "@/lib/utils";
import { LoanStatusBadge } from "./loan-card";
import { categoryLabel } from "./tool-card";
import { ReasonDialog } from "./reason-dialog";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { EmptyState, ListSkeleton } from "./ui/states";

const TABS = [
  { id: "loans", label: "All loans" },
  { id: "listings", label: "Listings" },
  { id: "reports", label: "Reports & disputes" },
  { id: "audit", label: "Audit log" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function Reports() {
  const reports = useQuery(api.admin.openReports);
  const suspend = useMutation(api.admin.setSuspended);
  const resolve = useMutation(api.admin.resolveReport);
  if (reports === undefined) return <ListSkeleton />;
  if (reports.length === 0) return <EmptyState title="Inbox zero" body="No open reports or disputes. Nice street." />;
  return (
    <ul className="space-y-3">
      {reports.map((r) => (
        <li key={r._id} className="rounded-[var(--radius-lg)] border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={r.kind === "dispute" ? "warn" : "danger"}>{r.kind === "dispute" ? "Loan dispute" : "Listing report"}</Badge>
            <span className="font-medium">{r.tool?.title ?? "Removed tool"}</span>
            {r.tool?.suspended ? <Badge>Suspended</Badge> : null}
            <span className="ml-auto text-[13px] text-muted">
              by {r.reporter} · {timeAgo(r.createdAt)}
            </span>
          </div>
          <p className="mt-2 text-sm">{r.reason}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {r.tool && !r.tool.suspended && !r.tool.removed ? (
              <ReasonDialog
                trigger={<Button size="sm" variant="danger">Suspend listing</Button>}
                title={`Suspend “${r.tool.title}”`}
                description="The listing disappears from the catalogue. The owner sees your reason."
                label="Reason shown to the owner"
                submitLabel="Suspend"
                successMessage="Listing suspended"
                minLength={3}
                onSubmit={(reason) => suspend({ toolId: r.tool!._id, suspended: true, reason })}
              />
            ) : null}
            <ReasonDialog
              trigger={<Button size="sm" variant="secondary">Resolve</Button>}
              title="Resolve"
              label="What was decided?"
              submitLabel="Mark resolved"
              successMessage="Resolved"
              minLength={3}
              onSubmit={(resolution) => resolve({ reportId: r._id, resolution })}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Listings() {
  const tools = useQuery(api.admin.listings);
  const suspend = useMutation(api.admin.setSuspended);
  const remove = useMutation(api.admin.removeListing);
  if (tools === undefined) return <ListSkeleton />;
  if (tools.length === 0) return <EmptyState title="No listings yet" body="Every tool on the street shows up here." />;
  return (
    <ul className="space-y-3">
      {tools.map((t) => (
        <li key={t._id} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {t.title}
              {t.suspended ? <Badge tone="danger">Suspended</Badge> : null}
            </p>
            <p className="text-sm text-muted">
              {categoryLabel(t.category)} · listed by {t.owner}
              {t.suspendedReason ? ` · ${t.suspendedReason}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {t.suspended ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  suspend({ toolId: t._id, suspended: false })
                    .then(() => toast.success("Reinstated"))
                    .catch((e) => toast.error(errorMessage(e)))
                }
              >
                Reinstate
              </Button>
            ) : (
              <ReasonDialog
                trigger={<Button size="sm" variant="secondary">Suspend</Button>}
                title={`Suspend “${t.title}”`}
                description="Hidden from the catalogue until reinstated. The owner sees your reason."
                label="Reason shown to the owner"
                submitLabel="Suspend"
                successMessage="Listing suspended"
                minLength={3}
                onSubmit={(reason) => suspend({ toolId: t._id, suspended: true, reason })}
              />
            )}
            <ReasonDialog
              trigger={<Button size="sm" variant="danger">Remove</Button>}
              title={`Remove “${t.title}”`}
              description="Removes the listing for good and cancels its open requests. Loan history is kept."
              label="Reason"
              submitLabel="Remove listing"
              successMessage="Listing removed"
              minLength={3}
              onSubmit={(reason) => remove({ toolId: t._id, reason })}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function AllLoans() {
  const loans = useQuery(api.admin.allLoans);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  if (loans === undefined) return <ListSkeleton />;
  if (loans.length === 0) return <EmptyState title="No loans yet" body="Every loan in the neighbourhood will be listed here." />;
  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-border bg-surface">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-border text-xs uppercase tracking-[0.06em] text-muted">
          <tr>
            <th className="px-4 py-3 font-medium">Tool</th>
            <th className="px-4 py-3 font-medium">Lender</th>
            <th className="px-4 py-3 font-medium">Borrower</th>
            <th className="px-4 py-3 font-medium">Dates</th>
            <th className="px-4 py-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {loans.map((l) => (
            <tr key={l._id} className="border-b border-border last:border-0">
              <td className="px-4 py-3 font-medium">{l.tool}</td>
              <td className="px-4 py-3">
                {l.owner ? (
                  <span className="inline-flex items-center gap-2">
                    {l.owner.displayName}
                    <button
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs",
                        l.owner.trustedLender ? "bg-accent-soft text-accent" : "text-muted hover:bg-black/5",
                      )}
                      aria-pressed={l.owner.trustedLender}
                      onClick={() =>
                        setTrusted({ userId: l.owner!._id, trusted: !l.owner!.trustedLender })
                          .then(() => toast.success(l.owner!.trustedLender ? "Badge removed" : "Marked as trusted lender"))
                          .catch((e) => toast.error(errorMessage(e)))
                      }
                    >
                      <BadgeCheck className="size-3.5" aria-hidden />
                      {l.owner.trustedLender ? "Trusted" : "Mark trusted"}
                    </button>
                  </span>
                ) : (
                  "—"
                )}
              </td>
              <td className="px-4 py-3">{l.borrower}</td>
              <td className="px-4 py-3 whitespace-nowrap text-muted">
                {formatDate(l.startDate)} – {formatDate(l.endDate)}
              </td>
              <td className="px-4 py-3">
                <LoanStatusBadge status={l.status} overdue={l.overdue} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AuditLog() {
  const logs = useQuery(api.admin.auditLog);
  if (logs === undefined) return <ListSkeleton />;
  if (logs.length === 0) return <EmptyState title="No events yet" body="Every create, approval and admin action is recorded here." />;
  return (
    <ol className="divide-y divide-border rounded-[var(--radius-lg)] border border-border bg-surface">
      {logs.map((l) => (
        <li key={l._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
          <code className="font-mono text-[13px]">{l.action}</code>
          <span className="text-muted">by {l.actor}</span>
          <span className="ml-auto text-[13px] text-muted">{timeAgo(l.at)}</span>
        </li>
      ))}
    </ol>
  );
}

export function AdminDashboard() {
  const [tab, setTab] = useState<Tab>("loans");
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-[-0.02em]">Admin</h1>
        <p className="mt-1 text-sm text-muted">Keep the street&apos;s shelf friendly. Contact details are never shown here.</p>
      </header>
      <div role="tablist" aria-label="Admin sections" className="-mx-1 flex gap-1 overflow-x-auto px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn(
              "h-9 shrink-0 rounded-full px-3.5 text-sm transition-colors duration-150",
              tab === t.id ? "bg-fg text-bg" : "text-muted hover:bg-black/5 hover:text-fg",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "reports" ? <Reports /> : tab === "listings" ? <Listings /> : tab === "loans" ? <AllLoans /> : <AuditLog />}
      </section>
    </div>
  );
}

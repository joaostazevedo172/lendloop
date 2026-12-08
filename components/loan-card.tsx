"use client";

import { useMutation } from "convex/react";
import { Bell, CalendarDays, MapPin, MessageSquare, TriangleAlert, Zap } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LOAN_STATUS_LABEL, type LoanStatus } from "@/convex/lib/domain";
import type { LoanAction } from "@/convex/lib/loanState";
import { cn, errorMessage, formatDate, timeAgo } from "@/lib/utils";
import { ReasonDialog } from "./reason-dialog";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

export type LoanView = {
  _id: Id<"loans">;
  status: LoanStatus;
  startDate: string;
  endDate: string;
  overdue: boolean;
  tool: { title: string; region: string };
  counterpart: string;
  actions: LoanAction[];
  automation: { kind: string; event: string | null; at: number }[];
  pickupInstructions?: string | null;
  message?: string | null;
};

const ACTION_LABEL: Record<LoanAction, string> = {
  approve: "Approve",
  reject: "Decline",
  cancel: "Cancel request",
  pick_up: "Mark picked up",
  return: "Mark returned",
};

const AUTOMATION_LABEL: Record<string, string> = {
  notification_sent: "Notification sent",
  notification_failed: "Notification failed",
  reminder_sent: "Return reminder sent",
  reminder_failed: "Reminder failed",
  marked_overdue: "Flagged overdue",
};

export function LoanStatusBadge({ status, overdue }: { status: LoanStatus; overdue?: boolean }) {
  if (overdue) return <Badge tone="danger">Overdue</Badge>;
  const tone = status === "approved" || status === "picked_up" ? "accent" : status === "pending" ? "warn" : "neutral";
  return <Badge tone={tone}>{LOAN_STATUS_LABEL[status]}</Badge>;
}

export function LoanCard({ loan, role }: { loan: LoanView; role: "owner" | "borrower" }) {
  const transition = useMutation(api.loans.transition);
  const openDispute = useMutation(api.loans.openDispute);
  const [busy, setBusy] = useState<LoanAction | null>(null);

  async function act(action: LoanAction) {
    setBusy(action);
    try {
      await transition({ loanId: loan._id, action });
      toast.success(`${ACTION_LABEL[action]} — done`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const canDispute = loan.status === "approved" || loan.status === "picked_up" || loan.status === "returned";
  const latest = loan.automation[0];

  return (
    <li
      className={cn(
        "rounded-[var(--radius-lg)] border bg-surface p-4 sm:p-5",
        loan.overdue ? "border-danger/50 bg-danger-soft/40" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold tracking-[-0.01em]">{loan.tool.title}</h2>
            <LoanStatusBadge status={loan.status} overdue={loan.overdue} />
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>{role === "owner" ? `Requested by ${loan.counterpart}` : `Lent by ${loan.counterpart}`}</span>
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-3.5" aria-hidden />
              {formatDate(loan.startDate)} – {formatDate(loan.endDate)}
            </span>
          </p>
        </div>
        {loan.actions.length ? (
          <div className="flex flex-wrap gap-2">
            {loan.actions.map((action) => (
              <Button
                key={action}
                size="sm"
                variant={action === "approve" || action === "pick_up" || action === "return" ? "primary" : "secondary"}
                loading={busy === action}
                disabled={busy !== null && busy !== action}
                onClick={() => act(action)}
              >
                {ACTION_LABEL[action]}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      {loan.overdue ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-danger">
          <TriangleAlert className="size-4" aria-hidden />
          {role === "borrower" ? "This was due back — please return it." : "Past its return date."}
        </p>
      ) : null}

      {loan.message ? (
        <p className="mt-3 flex items-start gap-1.5 text-sm">
          <MessageSquare className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
          <span>&ldquo;{loan.message}&rdquo;</span>
        </p>
      ) : null}

      {role === "borrower" && loan.pickupInstructions ? (
        <div className="mt-3 rounded-[var(--radius-md)] bg-accent-soft p-3 text-sm">
          <p className="flex items-center gap-1.5 font-medium text-accent">
            <MapPin className="size-4" aria-hidden /> Pickup details
          </p>
          <p className="mt-1 whitespace-pre-line">{loan.pickupInstructions}</p>
        </div>
      ) : role === "borrower" && loan.status === "pending" ? (
        <p className="mt-3 text-[13px] text-muted">Pickup details appear here once {loan.counterpart} approves.</p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[13px] text-muted">
        {latest ? (
          <span className="inline-flex items-center gap-1.5" title={loan.automation.map((a) => `${AUTOMATION_LABEL[a.kind] ?? a.kind} · ${timeAgo(a.at)}`).join("\n")}>
            {latest.kind.startsWith("reminder") ? <Bell className="size-3.5" aria-hidden /> : <Zap className="size-3.5" aria-hidden />}
            {AUTOMATION_LABEL[latest.kind] ?? latest.kind} {timeAgo(latest.at)}
          </span>
        ) : (
          <span>No automation activity yet</span>
        )}
        {canDispute ? (
          <ReasonDialog
            trigger={<button className="underline underline-offset-2 hover:text-fg">Report a problem</button>}
            title="Report a problem with this loan"
            description="A moderator will review it and get in touch with both sides."
            label="What happened?"
            submitLabel="Send to moderators"
            successMessage="Sent to the moderators."
            onSubmit={(reason) => openDispute({ loanId: loan._id, reason })}
          />
        ) : null}
      </div>
    </li>
  );
}

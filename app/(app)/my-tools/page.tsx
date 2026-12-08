"use client";

import { useMutation, useQuery } from "convex/react";
import { BadgeCheck, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { categoryLabel, conditionLabel, ToolStatusBadge } from "@/components/tool-card";
import { ToolFormDialog } from "@/components/tool-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ListSkeleton } from "@/components/ui/states";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { errorMessage } from "@/lib/utils";

function ToolRow({ tool }: { tool: Doc<"tools"> }) {
  const remove = useMutation(api.tools.remove);
  const setAvailability = useMutation(api.tools.setAvailability);
  const [busy, setBusy] = useState<null | "remove" | "toggle">(null);
  const [confirming, setConfirming] = useState(false);

  async function run(kind: "remove" | "toggle", fn: () => Promise<unknown>, ok: string) {
    setBusy(kind);
    try {
      await fn();
      toast.success(ok);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
      setConfirming(false);
    }
  }

  return (
    <li className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold tracking-[-0.01em]">{tool.title}</h2>
            <ToolStatusBadge status={tool.status} />
            {tool.suspended ? <Badge tone="danger">Suspended by an admin</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-muted">
            {categoryLabel(tool.category)}
            {tool.condition ? ` · ${conditionLabel(tool.condition)}` : ""} · {tool.region} · up to {tool.maxLoanDays} days
          </p>
          {tool.suspendedReason ? <p className="mt-2 text-sm text-danger">Reason: {tool.suspendedReason}</p> : null}
          <p className="mt-3 flex items-start gap-1.5 text-[13px] text-muted">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span className="line-clamp-2">{tool.pickupInstructions}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tool.status !== "borrowed" ? (
            <Button
              variant="secondary"
              size="sm"
              loading={busy === "toggle"}
              onClick={() =>
                run(
                  "toggle",
                  () => setAvailability({ toolId: tool._id, available: tool.status !== "available" }),
                  tool.status === "available" ? "Marked unavailable" : "Back on the shelf",
                )
              }
            >
              {tool.status === "available" ? "Pause" : "Make available"}
            </Button>
          ) : null}
          <ToolFormDialog
            tool={tool}
            trigger={
              <Button variant="secondary" size="sm">
                <Pencil /> Edit
              </Button>
            }
          />
          {confirming ? (
            <Button variant="danger" size="sm" loading={busy === "remove"} onClick={() => run("remove", () => remove({ toolId: tool._id }), "Tool removed")}>
              Confirm remove
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)} aria-label={`Remove ${tool.title}`}>
              <Trash2 />
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

export default function MyToolsPage() {
  const tools = useQuery(api.tools.mine);
  const me = useQuery(api.users.me);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-[-0.02em]">
            My tools
            {me?.trustedLender ? (
              <Badge tone="accent">
                <BadgeCheck className="size-3.5" aria-hidden /> Trusted lender
              </Badge>
            ) : null}
          </h1>
          <p className="mt-1 text-sm text-muted">What you&apos;re sharing with the street.</p>
        </div>
        <ToolFormDialog
          trigger={
            <Button>
              <Plus /> List a tool
            </Button>
          }
        />
      </header>
      {tools === undefined ? (
        <ListSkeleton />
      ) : tools.length === 0 ? (
        <EmptyState
          title="You haven't listed anything yet"
          body="A ladder, a drill, a pressure washer — whatever sits unused in your cupboard."
          action={
            <ToolFormDialog trigger={<Button>List your first tool</Button>} />
          }
        />
      ) : (
        <ul className="space-y-3">
          {tools.map((tool) => (
            <ToolRow key={tool._id} tool={tool} />
          ))}
        </ul>
      )}
    </div>
  );
}

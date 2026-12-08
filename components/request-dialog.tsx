"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { PublicTool } from "@/convex/tools";
import { errorMessage, todayIso } from "@/lib/utils";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { Field, Input, Textarea } from "./ui/field";

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function RequestDialog({ tool }: { tool: PublicTool }) {
  const request = useMutation(api.loans.request);
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(todayIso(1));
  const [end, setEnd] = useState(todayIso(2));
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maxEnd = addDays(start, tool.maxLoanDays - 1);
  // Client checks mirror the server for fast feedback; the mutation re-validates.
  const clientError = end < start ? "Return date must be on or after the pickup date." : end > maxEnd ? `This tool can be borrowed for up to ${tool.maxLoanDays} days.` : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (clientError) return setError(clientError);
    setPending(true);
    setError(null);
    try {
      await request({ toolId: tool._id, startDate: start, endDate: end, message: message || undefined });
      toast.success(`Request sent to ${tool.owner.displayName}`);
      setOpen(false);
      setMessage("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  const disabled = tool.status === "unavailable";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full" disabled={disabled}>
          {disabled ? "Unavailable" : "Ask to borrow"}
        </Button>
      </DialogTrigger>
      <DialogContent title={`Borrow “${tool.title}”`} description={`From ${tool.owner.displayName} · ${tool.region}. You'll see pickup details once approved.`}>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Pick up" htmlFor="start">
              <Input id="start" type="date" required min={todayIso()} value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Return by" htmlFor="end">
              <Input id="end" type="date" required min={start} max={maxEnd} value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
          <Field label="Message (optional)" htmlFor="message" hint="What's it for? Owners say yes faster with context.">
            <Textarea id="message" maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          {error || clientError ? (
            <p role="alert" className="text-sm text-danger">
              {error ?? clientError}
            </p>
          ) : null}
          <Button type="submit" className="w-full" loading={pending}>
            Send request
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

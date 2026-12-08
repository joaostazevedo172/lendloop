"use client";

import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/utils";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { Field, Textarea } from "./ui/field";

/** Small "describe why" dialog reused for reports, disputes, suspensions and resolutions. */
export function ReasonDialog({
  trigger,
  title,
  description,
  label,
  submitLabel,
  successMessage,
  onSubmit,
  minLength = 5,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: string;
  label: string;
  submitLabel: string;
  successMessage: string;
  onSubmit: (reason: string) => Promise<unknown>;
  minLength?: number;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < minLength) return setError(`Write at least ${minLength} characters.`);
    setPending(true);
    setError(null);
    try {
      await onSubmit(reason.trim());
      toast.success(successMessage);
      setOpen(false);
      setReason("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description}>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label={label} htmlFor="reason">
            <Textarea id="reason" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="w-full" loading={pending}>
            {submitLabel}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { CATEGORIES, CONDITIONS, LIMITS, type Category, type Condition } from "@/convex/lib/domain";
import { errorMessage } from "@/lib/utils";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { Field, Input, Select, Textarea } from "./ui/field";

type Values = {
  title: string;
  description: string;
  category: Category;
  condition: Condition;
  imageUrl: string;
  maxLoanDays: number;
  pickupInstructions: string;
  region: string;
};

const EMPTY: Values = {
  title: "",
  description: "",
  category: "power_tools",
  condition: "good",
  imageUrl: "",
  maxLoanDays: 7,
  pickupInstructions: "",
  region: "",
};

export function ToolFormDialog({ tool, trigger }: { tool?: Doc<"tools">; trigger: React.ReactNode }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Values>(EMPTY);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onOpenChange(next: boolean) {
    if (next) {
      setValues(
        tool
          ? {
              title: tool.title,
              description: tool.description,
              category: tool.category,
              condition: tool.condition ?? "good",
              imageUrl: tool.imageUrl ?? "",
              maxLoanDays: tool.maxLoanDays,
              pickupInstructions: tool.pickupInstructions,
              region: tool.region,
            }
          : EMPTY,
      );
      setError(null);
    }
    setOpen(next);
  }

  const set = <K extends keyof Values>(key: K) => (value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!e.currentTarget.checkValidity()) {
      e.currentTarget.reportValidity();
      return;
    }
    setPending(true);
    setError(null);
    const payload = { ...values, imageUrl: values.imageUrl || undefined };
    try {
      if (tool) await update({ toolId: tool._id, ...payload });
      else await create(payload);
      toast.success(tool ? "Changes saved" : "Your tool is listed");
      setOpen(false);
    } catch (err) {
      setError(errorMessage(err)); // keep what the user typed
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={tool ? "Edit tool" : "List a tool"} description="Only the fields above the line are public.">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Name" htmlFor="title">
            <Input id="title" required minLength={2} maxLength={LIMITS.titleMax} value={values.title} onChange={(e) => set("title")(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category" htmlFor="category">
              <Select id="category" value={values.category} onChange={(e) => set("category")(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Max loan (days)" htmlFor="maxLoanDays">
              <Input
                id="maxLoanDays"
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={LIMITS.maxLoanDaysMax}
                value={values.maxLoanDays}
                onChange={(e) => set("maxLoanDays")(Number(e.target.value))}
              />
            </Field>
          </div>
          <Field label="Condition" htmlFor="condition">
            <Select id="condition" value={values.condition} onChange={(e) => set("condition")(e.target.value as Condition)}>
              {CONDITIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Description" htmlFor="description">
            <Textarea id="description" maxLength={LIMITS.descriptionMax} value={values.description} onChange={(e) => set("description")(e.target.value)} />
          </Field>
          <Field label="Photo URL (optional)" htmlFor="imageUrl" hint="An https link to a photo.">
            <Input id="imageUrl" type="url" pattern="https://.*" value={values.imageUrl} onChange={(e) => set("imageUrl")(e.target.value)} />
          </Field>
          <Field label="Area" htmlFor="region" hint="Block or neighbourhood — never your street address.">
            <Input id="region" required maxLength={LIMITS.regionMax} placeholder="e.g. Block 12, Vila Romana" value={values.region} onChange={(e) => set("region")(e.target.value)} />
          </Field>
          <div className="border-t border-dashed border-border pt-4">
            <Field
              label="Pickup instructions (private)"
              htmlFor="pickupInstructions"
              hint="Address and handover notes. Shown only to a borrower you've approved."
            >
              <Textarea
                id="pickupInstructions"
                required
                maxLength={LIMITS.pickupMax}
                value={values.pickupInstructions}
                onChange={(e) => set("pickupInstructions")(e.target.value)}
              />
            </Field>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="w-full" loading={pending}>
            {tool ? "Save changes" : "List tool"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

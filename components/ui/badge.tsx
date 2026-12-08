import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-black/[0.05] text-fg",
  accent: "bg-accent-soft text-accent",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
} as const;

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: keyof typeof tones;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-medium tracking-[0.02em]", tones[tone], className)}>
      {children}
    </span>
  );
}

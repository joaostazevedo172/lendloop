"use client";

import { SignInButton, UserButton } from "@clerk/nextjs";
import { Authenticated, Unauthenticated, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

const LINKS = [
  { href: "/tools", label: "Browse" },
  { href: "/my-tools", label: "My tools" },
  { href: "/my-requests", label: "My requests" },
  { href: "/incoming", label: "Incoming" },
];

function NavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-full px-3 py-1.5 text-sm transition-colors duration-150",
        active ? "bg-fg text-bg" : "text-muted hover:bg-black/5 hover:text-fg",
      )}
    >
      {label}
    </Link>
  );
}

function ModeratorLink() {
  const me = useQuery(api.users.me);
  if (me?.role !== "moderator") return null;
  return <NavLink href="/moderation" label="Moderation" />;
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-[-0.02em]">
          <svg viewBox="0 0 24 24" className="size-5 text-accent" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
            <path d="M8 12a4 4 0 1 1 4 4" strokeLinecap="round" />
            <path d="M16 12a4 4 0 1 1-4-4" strokeLinecap="round" />
          </svg>
          LendLoop
        </Link>
        <Authenticated>
          <nav aria-label="Main" className="-mx-1 flex flex-1 items-center gap-1 overflow-x-auto">
            {LINKS.map((l) => (
              <NavLink key={l.href} {...l} />
            ))}
            <ModeratorLink />
          </nav>
          <UserButton />
        </Authenticated>
        <Unauthenticated>
          <div className="flex-1" />
          <SignInButton mode="modal">
            <Button size="sm">Sign in</Button>
          </SignInButton>
        </Unauthenticated>
      </div>
    </header>
  );
}

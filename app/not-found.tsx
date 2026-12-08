import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <h1 className="text-2xl font-semibold tracking-[-0.01em]">Nothing here</h1>
      <p className="mt-2 text-muted">This page doesn&apos;t exist or you don&apos;t have access to it.</p>
      <Button asChild className="mt-6" variant="secondary">
        <Link href="/">Back home</Link>
      </Button>
    </div>
  );
}

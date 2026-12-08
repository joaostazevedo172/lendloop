import { PublicCatalog } from "@/components/public-catalog";

export default function HomePage() {
  return (
    <div className="space-y-14">
      <section className="max-w-2xl pt-6 sm:pt-12">
        <p className="text-xs font-medium uppercase tracking-[0.08em] text-accent">Your street&apos;s tool shed</p>
        <h1 className="mt-3 text-[clamp(2.25rem,6vw,3.75rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
          Borrow what you need.
          <br />
          <span className="text-muted">Lend what you don&apos;t.</span>
        </h1>
        <p className="mt-5 max-w-[52ch] text-[17px] leading-relaxed text-muted">
          The drill you use twice a year is sitting three doors down. LendLoop lets neighbours list tools, ask to borrow
          them and keep track of who has what — without sharing an address until a loan is approved.
        </p>
      </section>
      <PublicCatalog />
    </div>
  );
}

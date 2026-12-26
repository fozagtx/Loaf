import { Crumb, type Mood } from "@/components/crumb";
import { cn } from "@/lib/utils";

export type Says = { mood: Mood; text: string; dots?: boolean };

/** Crumb, with a bubble that holds what it says. */
export function CrumbCard({ mood, text, dots, className }: Says & { className?: string }) {
  return (
    <aside aria-label="Crumb, your guide" className={cn("rounded-[28px] border border-border bg-card p-4 md:sticky md:top-4 md:self-start lg:p-6", className)}>
      <div className="flex items-center gap-4 md:flex-col md:items-stretch md:gap-5 lg:gap-6">
        <Crumb mood={mood} className="w-[84px] shrink-0 md:order-last md:mx-auto md:w-40 lg:w-56" />
        <div className="relative min-w-0 flex-1 rounded-3xl bg-tile p-3.5 sm:p-4 lg:p-5">
          <span aria-hidden="true" className="absolute top-1/2 -left-1.5 size-4 -translate-y-1/2 rotate-45 bg-tile md:top-auto md:-bottom-1.5 md:left-1/2 md:-translate-x-1/2 md:translate-y-0" />
          <p role="status" className="relative font-display text-lg leading-snug font-semibold wrap-anywhere lg:text-2xl">
            {text}
          </p>
          {dots && (
            <span aria-hidden="true" className="mt-3 flex gap-1.5">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-2.5 animate-bounce rounded-full bg-ink motion-reduce:animate-none" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </span>
          )}
        </div>
      </div>
    </aside>
  );
}

/** Every app page: the first card, Crumb, then the rest. On a computer Crumb moves to a column on the right. */
export function AppPage({ says, first, children }: { says: Says; first: React.ReactNode; children?: React.ReactNode }) {
  return (
    <main className="mx-auto grid w-full max-w-[1200px] grid-cols-[minmax(0,1fr)] gap-3 px-3 pb-16 sm:gap-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_260px] md:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid min-w-0 content-start gap-3 sm:gap-4">{first}</div>
      <CrumbCard {...says} className="md:col-start-2 md:row-span-2 md:row-start-1" />
      {children && <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 sm:gap-4 md:col-start-1">{children}</div>}
    </main>
  );
}

/** What shows while a page loads. */
export function LoadingPage() {
  return (
    <AppPage says={{ mood: "think", text: "One moment.", dots: true }} first={<div aria-hidden="true" className="h-36 rounded-[28px] border border-border bg-card" />}>
      <div aria-hidden="true" className="h-64 rounded-[28px] border border-border bg-card" />
    </AppPage>
  );
}

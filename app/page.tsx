import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ListingRow } from "@/components/app/listing-row";
import { Section } from "@/components/landing/bento";
import { Closing } from "@/components/landing/closing";
import { Footer } from "@/components/landing/footer";
import { HeroFrame } from "@/components/landing/hero-frame";
import { MotionRoot } from "@/components/landing/motion-root";
import { Nav } from "@/components/landing/nav";
import { buttonVariants } from "@/components/ui/button";
import { ThreeCards, type Card } from "@/components/ui/three-cards";
import { database } from "@/lib/db";
import { market } from "@/lib/market/listings";

/** The words in these pictures are drawn as shapes, so they need no font. */
function Picture({ name, alt, width, height }: { name: string; alt: string; width: number; height: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- an SVG gains nothing from the image optimiser
  return <img src={`/art/${name}.svg`} alt={alt} width={width} height={height} className="h-auto w-full" />;
}

const step = (name: string, alt: string) => <Picture name={name} alt={alt} width={640} height={480} />;

const steps: Card[] = [
  { name: "List part of a loan", description: "Pick how much of your loan to sell.", image: step("step-list", "A lender chooses to sell 40% of a $50,000 loan"), featured: true },
  { name: "Swap in one step", description: "Units and money change hands at the same moment.", image: step("step-swap", "20,000 units and $19,600 change hands together") },
  { name: "Collect as it’s repaid", description: "Each repayment is split and ready to collect.", image: step("step-collect", "Crumb says a repayment came in and $1,800 is ready to collect") },
];

export default function Page() {
  return (
    <MotionRoot>
      <Nav />
      <main>
        <HeroFrame title={["Sell a slice of a loan.", "Get cash today."]} lede="Small lenders sell part of a loan. Buyers get paid as it’s repaid.">
          <Picture name="hero" alt="A $50,000 loan drawn as a loaf of ten slices. Four yellow slices are for sale. Crumb explains what the buyer pays and collects." width={1200} height={680} />
        </HeroFrame>
        <Section id="how" title="How it works">
          <ThreeCards cards={steps} />
        </Section>
        <Suspense fallback={null}>
          <OpenLoans />
        </Suspense>
        <div className="pt-24">
          <Closing title="Which loan will you slice?" />
        </div>
      </main>
      <Footer />
    </MotionRoot>
  );
}

/** The newest loans for sale. The section stays away until there are some. */
async function OpenLoans() {
  await connection();
  const listings = await market(database()).catch((error) => {
    console.error("The home page couldn't load its loans.", (error as Error).message);
    return [];
  });
  if (!listings.length) return null;
  return (
    <Section id="loans" title="Open loans">
      <ul className="grid gap-2">
        {listings.slice(0, 3).map((listing) => (
          <li key={listing.id}>
            <ListingRow listing={listing} />
          </li>
        ))}
      </ul>
      {listings.length > 3 && (
        <Link href="/market" className={buttonVariants({ variant: "neutral", className: "mt-4" })}>
          See all {listings.length} loans
        </Link>
      )}
    </Section>
  );
}

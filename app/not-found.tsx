import Link from "next/link";

import { Crumb } from "@/components/crumb";
import { Nav } from "@/components/landing/nav";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <>
      <Nav />
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 pb-24 text-center">
        <Crumb mood="think" className="w-40" />
        <h1 className="text-4xl font-semibold sm:text-6xl">I can’t find that page.</h1>
        <Link href="/market" className={buttonVariants({ size: "lg" })}>
          See loans
        </Link>
      </main>
    </>
  );
}

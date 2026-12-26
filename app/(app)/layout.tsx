import { SiteNav } from "@/components/app/site-nav";
import { Footer } from "@/components/landing/footer";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteNav />
      {children}
      <Footer className="max-w-[1152px]" />
    </>
  );
}

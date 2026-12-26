import type { Metadata, Viewport } from "next";
import { Funnel_Display, Inter } from "next/font/google";

import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const funnel = Funnel_Display({ variable: "--font-funnel", subsets: ["latin"], weight: "600" });

const description = "Small lenders sell part of a loan. Buyers get paid as it’s repaid.";

export const metadata: Metadata = {
  // Vercel sets this to the live address, which the share picture needs.
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  title: { default: "Loaf", template: "%s | Loaf" },
  description,
  openGraph: { title: "Loaf", description, siteName: "Loaf", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { interactiveWidget: "resizes-content", themeColor: "#FFFFFF" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${funnel.variable} h-full scroll-smooth antialiased motion-reduce:scroll-auto`} data-scroll-behavior="smooth">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}

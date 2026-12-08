import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Be_Vietnam_Pro, Poppins } from "next/font/google";
import "./globals.css";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import SiteChrome from "@/components/layout/SiteChrome";
import ScrollToTop from "@/components/ui/ScrollToTop";
import ChatWidget from "@/components/ui/ChatWidget";
import GoatCounter from "@/components/analytics/GoatCounter";
import LeadTracking from "@/components/analytics/LeadTracking";
import { SITE_URL } from "@/lib/constants";
import {
  generateLocalBusinessSchema,
  generateWebSiteSchema,
  parseExtraJsonLd,
} from "@/lib/schema";
import {
  loadOverrides,
  resolveBusiness,
  resolveImageByLocale,
} from "@/lib/admin/store";

const vietnam = Be_Vietnam_Pro({
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700", "800"],
  style: ["normal", "italic"],
  variable: "--font-vietnam",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default:
      "We Buy Houses Chicago for Cash | Offer in 24 Hours | Dello Investments",
    template: "%s | Dello Investments",
  },
  description:
    "Woman-owned Chicago cash home buyer. Written cash offers within 24 hours from a few photos, no appointment needed. Close in as little as 7 days. Any condition, all 77 neighborhoods. No repairs, no commissions, no closing costs (you only pay your own attorney).",
  icons: { icon: "/favicon.png", apple: "/favicon.png" },
};

export const viewport: Viewport = {
  themeColor: "#0F1F31",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const overrides = await loadOverrides();
  const business = resolveBusiness(overrides);
  const extra = parseExtraJsonLd(business.extraJsonLd);
  const lang = headers().get("x-locale") ?? "en";

  return (
    <html lang={lang} className={`${vietnam.variable} ${poppins.variable}`}>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(generateLocalBusinessSchema(business)),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(generateWebSiteSchema()),
          }}
        />
        {extra.map((block, i) => (
          <script
            key={i}
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(block) }}
          />
        ))}
        <GoatCounter />
      </head>
      <body className="grain">
        <SiteChrome
          header={
            <>
              <Header logo={resolveImageByLocale(overrides, "logo")} />
            </>
          }
          footer={
            <>
              <Footer logo={resolveImageByLocale(overrides, "logo")} />
              <ScrollToTop />
              <ChatWidget />
              <LeadTracking />
            </>
          }
        >
          {children}
        </SiteChrome>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { getPublicLocale } from "@/lib/public-locale";

const SITE_URL = "https://kredoo.avast.co.tz";
const DESCRIPTION =
  "Daftari la deni la kidijitali kwa biashara za Tanzania. Andika deni, fuatilia salio na uwakumbushe wateja kwa SMS.";

export const metadata: Metadata = {
  title: { absolute: "KREDOO — Daftari la Deni la Kidijitali" },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: "KREDOO — Daftari la Deni la Kidijitali",
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "KREDOO",
    type: "website",
    locale: "sw_TZ",
    images: [
      {
        url: "/og/kredoo-og.png",
        width: 1200,
        height: 630,
        alt: "KREDOO — Daftari la Deni la Kidijitali",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "KREDOO — Daftari la Deni la Kidijitali",
    description: DESCRIPTION,
    images: ["/og/kredoo-og.png"],
  },
};

export default async function HomePage() {
  const initialLang = await getPublicLocale();
  return <LandingPage initialLang={initialLang} />;
}

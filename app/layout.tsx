import type { Metadata, Viewport } from "next";
import "@/app/globals.css";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import { ToastProvider } from "@/components/ui/toast";
import { getPublicLocale } from "@/lib/public-locale";

export const metadata: Metadata = {
  metadataBase: new URL("https://kredoo.avast.co.tz"),
  title: { default: "KREDOO", template: "%s | KREDOO" },
  description: "Daftari la deni la kidijitali kwa biashara za Tanzania.",
  applicationName: "KREDOO",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "KREDOO",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  other: { "apple-mobile-web-app-capable": "yes" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#103e4d",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getPublicLocale();
  return (
    <html lang={locale}>
      <body>
        <ToastProvider>{children}</ToastProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}

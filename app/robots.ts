import type { MetadataRoute } from "next";

const SITE = "https://kredoo.avast.co.tz";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/"],
      disallow: [
        "/platform-admin",
        "/dashboard",
        "/customers",
        "/credit",
        "/credits",
        "/payments",
        "/billing",
        "/settings",
        "/staff",
        "/reminders",
        "/reports",
        "/products",
        "/more",
        "/onboarding",
        "/offline",
        "/api",
      ],
    },
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}

import Link from "next/link";
import { BrandWordmark } from "@/components/brand";
import { PublicLocaleSwitch } from "@/components/public-locale-switch";
import { getPublicLocale } from "@/lib/public-locale";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const locale = await getPublicLocale();
  return (
    <main className="auth-layout">
      <section className="auth-card">
        <div className="auth-top">
          <Link href="/" className="auth-brand">
            <BrandWordmark />
          </Link>
          <PublicLocaleSwitch locale={locale} />
        </div>
        {children}
      </section>
    </main>
  );
}

import Link from "next/link";
import { signOutAction } from "@/app/actions/auth";
import { t } from "@/lib/i18n";
import type { Locale, UserRole } from "@prisma/client";
import { BrandChip, BrandWordmark } from "@/components/brand";
import { InstallPrompt } from "@/components/pwa/install-prompt";

const nav = [
  { href: "/dashboard", icon: "⌂", key: "dashboard" as const },
  { href: "/customers", icon: "♙", key: "customers" as const },
  { href: "/payments", icon: "▤", key: "payments" as const },
  { href: "/credit", icon: "◧", key: "credit" as const },
];

const mobileNav = nav.slice(0, 3);

export function AppShell({
  children,
  businessName,
  userName,
  locale,
  role,
}: {
  children: React.ReactNode;
  businessName: string;
  userName: string;
  locale: Locale;
  role: UserRole;
}) {
  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand" aria-label="KREDOO home">
          <BrandChip />
        </Link>
        <p className="business-name">{businessName}</p>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {nav.map((item) => (
            <Link key={item.href} href={item.href}>
              <span>{item.icon}</span>
              {t(locale, item.key)}
            </Link>
          ))}
          {role === "OWNER" ? (
            <>
              <Link href="/products">
                <span>▦</span>
                {t(locale, "items")}
              </Link>
              <Link href="/reports">
                <span>▥</span>Reports
              </Link>
              <Link href="/reminders">
                <span>✉</span>Reminders
              </Link>
              <Link href="/billing">
                <span>▤</span>
                {t(locale, "billing")}
              </Link>
              <Link href="/staff">
                <span>♙</span>Staff
              </Link>
            </>
          ) : null}
          <Link href="/more">
            <span>•••</span>
            {t(locale, "more")}
          </Link>
        </nav>
        <div className="sidebar-user">
          <span className="avatar">{userName.slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>{userName}</strong>
            <small>{role.toLowerCase()}</small>
          </div>
          <form action={signOutAction}>
            <button className="text-button" title="Sign out" aria-label="Sign out">
              ↪
            </button>
          </form>
        </div>
      </aside>
      <main className="main-content">
        <header className="app-topbar">
          <div>
            <span className="app-topbar-mobile-brand">
              <BrandWordmark />
            </span>
            <small>{businessName} · Your Digital Credit Notebook</small>
          </div>
          <div className="app-topbar-actions">
            <Link className="btn-primary" href="/credits/new">
              + Record credit
            </Link>
          </div>
        </header>
        {children}
      </main>
      <InstallPrompt />
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {mobileNav.map((item) => (
          <Link key={item.href} href={item.href}>
            <span>{item.icon}</span>
            {t(locale, item.key)}
          </Link>
        ))}
        <Link href="/customers/new" className="mobile-add" aria-label="Add customer">
          +
        </Link>
        <Link href="/more">
          <span>•••</span>
          {t(locale, "more")}
        </Link>
      </nav>
    </div>
  );
}

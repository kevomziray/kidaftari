import Link from "next/link";
import { BrandWordmark } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-layout">
      <section className="auth-card">
        <Link href="/" className="auth-brand">
          <BrandWordmark />
        </Link>
        {children}
      </section>
    </main>
  );
}

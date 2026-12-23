import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "@/components/auth/auth-forms";
import { FlashMessage } from "@/components/flash-message";
import { AUTH_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { title: AUTH_COPY[locale].login.title };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  const [locale, params] = await Promise.all([getPublicLocale(), searchParams]);
  const copy = AUTH_COPY[locale];
  const reset = Boolean(params.reset);
  return (
    <>
      <h1>{copy.login.heading}</h1>
      <p>{copy.login.subtitle}</p>
      {reset ? <FlashMessage message={copy.login.resetSuccess} tone="success" /> : null}
      <SignInForm locale={locale} />
      <p className="auth-switch">
        <Link href="/forgot-password" prefetch={false}>
          {copy.login.forgot}
        </Link>
      </p>
    </>
  );
}

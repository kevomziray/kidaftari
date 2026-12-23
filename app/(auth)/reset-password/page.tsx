import type { Metadata } from "next";
import { CompleteResetForm } from "@/components/auth/reset-forms";
import { AUTH_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { title: AUTH_COPY[locale].reset.title };
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ identifier?: string }>;
}) {
  const [locale, params] = await Promise.all([getPublicLocale(), searchParams]);
  const copy = AUTH_COPY[locale];
  return (
    <>
      <h1>{copy.reset.heading}</h1>
      <p>{copy.reset.subtitle}</p>
      <CompleteResetForm identifier={params.identifier ?? ""} locale={locale} />
    </>
  );
}

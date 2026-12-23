import type { Metadata } from "next";
import { RequestResetForm } from "@/components/auth/reset-forms";
import { AUTH_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { title: AUTH_COPY[locale].forgot.title };
}

export default async function ForgotPasswordPage() {
  const locale = await getPublicLocale();
  const copy = AUTH_COPY[locale];
  return (
    <>
      <h1>{copy.forgot.heading}</h1>
      <p>{copy.forgot.subtitle}</p>
      <RequestResetForm locale={locale} />
    </>
  );
}

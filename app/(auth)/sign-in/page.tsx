import type { Metadata } from "next";
import { SignInForm } from "@/components/auth/auth-forms";
import { AUTH_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { title: AUTH_COPY[locale].signIn.title };
}

export default async function SignInPage() {
  const locale = await getPublicLocale();
  const copy = AUTH_COPY[locale];
  return (
    <>
      <h1>{copy.signIn.heading}</h1>
      <p>{copy.signIn.subtitle}</p>
      <SignInForm locale={locale} />
    </>
  );
}

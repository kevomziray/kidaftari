import Link from "next/link";
import { requireActor } from "@/lib/tenant";
import { AUTH_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";
import { signOutAction } from "@/app/actions/auth";

export const dynamic = "force-dynamic";

export default async function AccessDeniedPage() {
  await requireActor({ allowIncomplete: true });
  const locale = await getPublicLocale();
  const copy = AUTH_COPY[locale].accessDenied;
  return (
    <>
      <h1>{copy.heading}</h1>
      <p>{copy.body}</p>
      <Link href="/dashboard" className="btn-primary" prefetch={false}>
        {copy.back}
      </Link>
      <form action={signOutAction} className="mt-6">
        <button className="text-button">{copy.signOut}</button>
      </form>
    </>
  );
}

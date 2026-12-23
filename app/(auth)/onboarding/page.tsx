import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActor } from "@/lib/tenant";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { signOutAction } from "@/app/actions/auth";
import { ONBOARDING_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const [actor, locale, params] = await Promise.all([
    requireActor({ allowIncomplete: true }),
    getPublicLocale(),
    searchParams,
  ]);
  const copy = ONBOARDING_COPY[locale];
  if (actor.business.onboardingCompletedAt) redirect("/dashboard");
  if (actor.user.role !== "OWNER")
    return (
      <>
        <h1>{copy.staffHeading}</h1>
        <p>{copy.staffBody}</p>
        <form action={signOutAction}>
          <button className="btn-secondary">{copy.signOut}</button>
        </form>
      </>
    );
  const requested = Number(params.step);
  const step =
    Number.isInteger(requested) && requested >= 1 && requested <= actor.business.onboardingStep
      ? requested
      : actor.business.onboardingStep;
  return (
    <>
      <p className="eyebrow">{copy.stepOf(step)}</p>
      <progress value={step} max={5} aria-label={copy.progressAria} className="w-full" />
      <OnboardingForm
        key={step}
        step={step}
        locale={locale}
        business={{
          businessName: actor.business.businessName,
          businessPhone: actor.business.businessPhone ?? "",
          address: actor.business.address ?? "",
          language: actor.business.language,
          remindersEnabled: actor.business.remindersEnabled,
        }}
      />
      <div className="mt-6 flex items-center justify-between">
        {step > 1 ? (
          <Link href={`/onboarding?step=${step - 1}`} prefetch={false}>
            ← {copy.back}
          </Link>
        ) : (
          <span />
        )}
        <form action={signOutAction}>
          <button className="text-button">{copy.signOut}</button>
        </form>
      </div>
    </>
  );
}

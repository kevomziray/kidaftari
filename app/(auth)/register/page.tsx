import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/auth-forms";
import { AUTH_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";
import { parsePlanParam } from "@/lib/plan-param";
import { PLANS } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { title: AUTH_COPY[locale].register.title };
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string | string[] }>;
}) {
  const [locale, params] = await Promise.all([getPublicLocale(), searchParams]);
  const copy = AUTH_COPY[locale];
  const chosenPlanId = parsePlanParam(params.plan);
  const chosenPlan = chosenPlanId ? PLANS[chosenPlanId] : null;

  return (
    <>
      <h1>{copy.register.heading}</h1>
      <p>{copy.register.subtitle}</p>
      {chosenPlan ? (
        <div className="plan-notice" role="note">
          <strong>
            {chosenPlan.id === "FREE"
              ? copy.register.planFreeChosen
              : copy.register.planChosen(chosenPlan.name)}
          </strong>
          <p>
            {chosenPlan.id === "FREE"
              ? copy.register.planFreeNext
              : copy.register.planNextStep(chosenPlan.name)}
          </p>
        </div>
      ) : null}
      <RegisterForm locale={locale} />
    </>
  );
}

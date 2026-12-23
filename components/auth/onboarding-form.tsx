"use client";

import { useActionState } from "react";
import { saveOnboardingStepAction } from "@/app/actions/onboarding";
import { ActionMessage, FieldError } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { ONBOARDING_COPY, type PublicLocale } from "@/lib/public-copy";
import type { ActionState } from "@/lib/validation";

export function OnboardingForm({
  step,
  locale,
  business,
}: {
  step: number;
  locale: PublicLocale;
  business: {
    businessName: string;
    businessPhone: string;
    address: string;
    language: "EN" | "SW";
    remindersEnabled: boolean;
  };
}) {
  const copy = ONBOARDING_COPY[locale];
  const [state, action] = useActionState(saveOnboardingStepAction, {} as ActionState);
  const titleByStep = [
    "",
    copy.titles.name,
    copy.titles.phone,
    copy.titles.address,
    copy.titles.language,
    copy.titles.reminders,
  ];
  return (
    <>
      <h1>{titleByStep[step]}</h1>
      <p>{copy.savedNote}</p>
      <form action={action} className="auth-form">
        <input type="hidden" name="step" value={step} />
        <ActionMessage state={state} />
        {step === 1 && (
          <label className="field">
            <span>{copy.labels.name}</span>
            <input
              name="businessName"
              defaultValue={business.businessName}
              maxLength={160}
              autoComplete="organization"
              required
              autoFocus
            />
            <FieldError state={state} name="businessName" />
          </label>
        )}
        {step === 2 && (
          <label className="field">
            <span>{copy.labels.phone}</span>
            <input
              name="businessPhone"
              type="tel"
              inputMode="tel"
              defaultValue={business.businessPhone}
              maxLength={32}
              autoComplete="tel"
              required
              autoFocus
            />
            <FieldError state={state} name="businessPhone" />
          </label>
        )}
        {step === 3 && (
          <label className="field">
            <span>{copy.labels.address}</span>
            <input
              name="address"
              defaultValue={business.address}
              placeholder={copy.addressPlaceholder}
              maxLength={1000}
              autoComplete="street-address"
              required
              autoFocus
            />
            <FieldError state={state} name="address" />
          </label>
        )}
        {step === 4 && (
          <label className="field">
            <span>{copy.labels.language}</span>
            <select name="language" defaultValue={business.language}>
              <option value="EN">English</option>
              <option value="SW">Kiswahili</option>
            </select>
            <FieldError state={state} name="language" />
          </label>
        )}
        {step === 5 && (
          <label className="field">
            <span>{copy.labels.reminders}</span>
            <select name="remindersEnabled" defaultValue={String(business.remindersEnabled)}>
              <option value="false">{copy.reminderOff}</option>
              <option value="true">{copy.reminderOn}</option>
            </select>
            <small>{copy.reminderHint}</small>
            <FieldError state={state} name="remindersEnabled" />
          </label>
        )}
        <FormSubmitButton pendingLabel={copy.pending} className="w-full">
          {step === 5 ? copy.finish : copy.save}
        </FormSubmitButton>
      </form>
    </>
  );
}

"use client";

import Link from "next/link";
import { useActionState } from "react";
import { completeResetAction, requestResetAction } from "@/app/actions/password-reset";
import { ActionMessage, FieldError } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { PasswordField } from "@/components/ui/password-field";
import { AUTH_COPY, type PublicLocale } from "@/lib/public-copy";
import type { ActionState } from "@/lib/validation";

const initialState: ActionState = {};

export function RequestResetForm({ locale }: { locale: PublicLocale }) {
  const t = AUTH_COPY[locale].forgot;
  const [state, formAction] = useActionState(requestResetAction, initialState);
  return (
    <form action={formAction} className="auth-form">
      <ActionMessage state={state} />
      <label className="field">
        <span>{t.identifierLabel}</span>
        <input
          name="identifier"
          maxLength={320}
          autoComplete="username"
          placeholder={t.identifierPlaceholder}
          required
        />
        <FieldError state={state} name="identifier" />
      </label>
      <FormSubmitButton pendingLabel={t.pending} className="w-full">
        {t.submit}
      </FormSubmitButton>
      {state.success ? (
        <p className="auth-switch">
          {t.gotCode}{" "}
          <Link href="/reset-password" prefetch={false}>
            {t.enterCode}
          </Link>
        </p>
      ) : (
        <p className="auth-switch">
          {t.remembered}{" "}
          <Link href="/login" prefetch={false}>
            {t.signIn}
          </Link>
        </p>
      )}
    </form>
  );
}

export function CompleteResetForm({
  identifier = "",
  locale,
}: {
  identifier?: string;
  locale: PublicLocale;
}) {
  const t = AUTH_COPY[locale].reset;
  const copy = AUTH_COPY[locale];
  const [state, formAction] = useActionState(completeResetAction, initialState);
  return (
    <form action={formAction} className="auth-form">
      <ActionMessage state={state} />
      <label className="field">
        <span>{t.identifierLabel}</span>
        <input
          name="identifier"
          defaultValue={identifier}
          maxLength={320}
          placeholder={t.identifierPlaceholder}
          required
        />
        <FieldError state={state} name="identifier" />
      </label>
      <label className="field">
        <span>{t.codeLabel}</span>
        <input
          name="code"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          placeholder={t.codePlaceholder}
          autoComplete="one-time-code"
          required
        />
        <FieldError state={state} name="code" />
      </label>
      <PasswordField
        label={t.passwordLabel}
        name="password"
        autoComplete="new-password"
        minLength={6}
        maxLength={72}
        placeholder={t.passwordPlaceholder}
        showLabel={copy.passwordShow}
        hideLabel={copy.passwordHide}
      >
        <FieldError state={state} name="password" />
      </PasswordField>
      <FormSubmitButton pendingLabel={t.pending} className="w-full">
        {t.submit}
      </FormSubmitButton>
      <p className="auth-switch">
        {t.expired}{" "}
        <Link href="/forgot-password" prefetch={false}>
          {t.resend}
        </Link>
      </p>
    </form>
  );
}

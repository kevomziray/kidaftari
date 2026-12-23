"use client";

import Link from "next/link";
import { useActionState, useState, type FormEvent } from "react";
import { registerAction, signInAction } from "@/app/actions/auth";
import { ActionMessage, FieldError } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { PasswordField } from "@/components/ui/password-field";
import { AUTH_COPY, type PublicLocale } from "@/lib/public-copy";
import { isTanzanianMobileInput } from "@/lib/phone";
import { PLANS, TRIAL_SMS_CREDITS } from "@/lib/plans";
import type { ActionState } from "@/lib/validation";

const initialState: ActionState = {};

export function SignInForm({ locale }: { locale: PublicLocale }) {
  const t = AUTH_COPY[locale];
  const [state, formAction] = useActionState(signInAction, initialState);
  return (
    <form action={formAction} className="auth-form">
      <ActionMessage state={state} />
      <label className="field">
        <span>{t.login.identifierLabel}</span>
        <input
          name="identifier"
          type="text"
          autoComplete="username"
          maxLength={320}
          placeholder={t.login.identifierPlaceholder}
          required
        />
        <FieldError state={state} name="identifier" />
      </label>
      <PasswordField
        label={t.login.passwordLabel}
        name="password"
        autoComplete="current-password"
        placeholder={t.login.passwordPlaceholder}
        showLabel={t.passwordShow}
        hideLabel={t.passwordHide}
      >
        <FieldError state={state} name="password" />
      </PasswordField>
      <FormSubmitButton pendingLabel={t.login.pending} className="w-full">
        {t.login.submit}
      </FormSubmitButton>
      <p className="auth-switch">
        {t.login.newHere}{" "}
        <Link href="/register" prefetch={false}>
          {t.login.createAccount}
        </Link>
      </p>
    </form>
  );
}

export function RegisterForm({ locale }: { locale: PublicLocale }) {
  const t = AUTH_COPY[locale];
  const free = PLANS.FREE;
  const [state, formAction] = useActionState(registerAction, initialState);
  const [differentPhone, setDifferentPhone] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [businessPhoneError, setBusinessPhoneError] = useState<string | null>(null);

  function validate(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const data = new FormData(form);
    const phone = String(data.get("phone") ?? "");
    const businessPhone = String(data.get("businessPhone") ?? "");

    const phoneInvalid = !isTanzanianMobileInput(phone);
    const businessInvalid = differentPhone && !isTanzanianMobileInput(businessPhone);
    setPhoneError(phoneInvalid ? t.register.phoneInvalid : null);
    setBusinessPhoneError(businessInvalid ? t.register.phoneInvalid : null);

    if (phoneInvalid || businessInvalid) event.preventDefault();
  }

  return (
    <form action={formAction} className="auth-form" onSubmit={validate}>
      <ActionMessage state={state} />
      <label className="field">
        <span>{t.register.nameLabel}</span>
        <input
          name="name"
          autoComplete="name"
          maxLength={160}
          placeholder={t.register.namePlaceholder}
          required
        />
        <FieldError state={state} name="name" />
      </label>
      <label className="field">
        <span>{t.register.businessLabel}</span>
        <input
          name="businessName"
          autoComplete="organization"
          maxLength={160}
          placeholder={t.register.businessPlaceholder}
          required
        />
        <FieldError state={state} name="businessName" />
      </label>
      <label className="field">
        <span>{t.register.phoneLabel}</span>
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={32}
          placeholder={t.register.phonePlaceholder}
          aria-describedby="register-phone-hint"
          aria-invalid={phoneError ? true : undefined}
          onChange={() => setPhoneError(null)}
          required
        />
        <small id="register-phone-hint" className="field-hint">
          {t.register.phoneHint}
        </small>
        {phoneError ? (
          <p className="field-error" role="alert">
            {phoneError}
          </p>
        ) : null}
        <FieldError state={state} name="phone" />
      </label>
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={differentPhone}
          onChange={(event) => {
            setDifferentPhone(event.target.checked);
            if (!event.target.checked) setBusinessPhoneError(null);
          }}
        />
        <span>{t.register.differentPhone}</span>
      </label>
      {differentPhone ? (
        <label className="field">
          <span>{t.register.businessPhoneLabel}</span>
          <input
            name="businessPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={32}
            placeholder={t.register.businessPhonePlaceholder}
            aria-invalid={businessPhoneError ? true : undefined}
            onChange={() => setBusinessPhoneError(null)}
            required
          />
          {businessPhoneError ? (
            <p className="field-error" role="alert">
              {businessPhoneError}
            </p>
          ) : null}
          <FieldError state={state} name="businessPhone" />
        </label>
      ) : null}
      <PasswordField
        label={t.register.passwordLabel}
        name="password"
        autoComplete="new-password"
        minLength={6}
        maxLength={72}
        placeholder={t.register.passwordPlaceholder}
        showLabel={t.passwordShow}
        hideLabel={t.passwordHide}
      >
        <FieldError state={state} name="password" />
      </PasswordField>
      <div className="register-plan-note">
        <strong>{t.register.benefitsTitle}</strong>
        <ul>
          <li>{t.register.benefitCustomers(free.customerLimit ?? 0)}</li>
          <li>{t.register.benefitUsers(free.staffLimit)}</li>
          <li>{t.register.benefitTrialSms(TRIAL_SMS_CREDITS)}</li>
        </ul>
      </div>
      <FormSubmitButton pendingLabel={t.register.pending} className="w-full">
        {t.register.submit}
      </FormSubmitButton>
      <p className="auth-switch">
        {t.register.haveAccount}{" "}
        <Link href="/login" prefetch={false}>
          {t.register.signIn}
        </Link>
      </p>
    </form>
  );
}

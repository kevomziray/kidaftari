"use client";

import Link from "next/link";
import { useActionState } from "react";
import { completeAdminResetAction, requestAdminResetAction } from "@/app/actions/admin-reset";
import { ActionMessage, FieldError } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { PasswordField } from "@/components/ui/password-field";
import type { ActionState } from "@/lib/validation";

const initialState: ActionState = {};

export function AdminResetRequestForm() {
  const [state, formAction] = useActionState(requestAdminResetAction, initialState);
  return (
    <form action={formAction} className="auth-form">
      <ActionMessage state={state} />
      <label className="field">
        <span>Admin email</span>
        <input name="email" type="email" autoComplete="username" required maxLength={320} />
        <FieldError state={state} name="email" />
      </label>
      <FormSubmitButton pendingLabel="Checking…" className="w-full">
        Send code
      </FormSubmitButton>
      <p className="auth-switch">
        Have a code? <Link href="/admin/reset-password">Enter it here</Link>
      </p>
    </form>
  );
}

export function AdminResetCompleteForm() {
  const [state, formAction] = useActionState(completeAdminResetAction, initialState);
  return (
    <form action={formAction} className="auth-form">
      <ActionMessage state={state} />
      <label className="field">
        <span>Admin email</span>
        <input name="email" type="email" autoComplete="username" required maxLength={320} />
        <FieldError state={state} name="email" />
      </label>
      <label className="field">
        <span>Six-digit code</span>
        <input
          name="code"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          placeholder="123456"
          autoComplete="one-time-code"
          required
        />
        <FieldError state={state} name="code" />
      </label>
      <PasswordField
        label="New password"
        name="password"
        autoComplete="new-password"
        minLength={6}
        maxLength={72}
        placeholder="At least 6 characters"
      >
        <FieldError state={state} name="password" />
      </PasswordField>
      <FormSubmitButton pendingLabel="Saving…" className="w-full">
        Set new password
      </FormSubmitButton>
      <p className="auth-switch">
        Code expired? <Link href="/admin/forgot-password">Start again</Link>
      </p>
    </form>
  );
}

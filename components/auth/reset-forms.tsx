"use client";

import Link from "next/link";
import { useActionState } from "react";
import { completeResetAction, requestResetAction } from "@/app/actions/password-reset";
import { ActionMessage, FieldError } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import type { ActionState } from "@/lib/validation";

const initialState: ActionState = {};

export function RequestResetForm() {
  const [state, formAction] = useActionState(requestResetAction, initialState);
  return (
    <form action={formAction} className="auth-form">
      <ActionMessage state={state} />
      <label className="field">
        <span>Phone or email</span>
        <input name="identifier" maxLength={320} autoComplete="username" required />
        <FieldError state={state} name="identifier" />
      </label>
      <FormSubmitButton pendingLabel="Sending…" className="w-full">
        Send code
      </FormSubmitButton>
      {state.success ? (
        <p className="auth-switch">
          Got the code? <Link href="/reset-password">Enter it here</Link>
        </p>
      ) : (
        <p className="auth-switch">
          Remembered it? <Link href="/login">Sign in</Link>
        </p>
      )}
    </form>
  );
}

export function CompleteResetForm({ identifier = "" }: { identifier?: string }) {
  const [state, formAction] = useActionState(completeResetAction, initialState);
  return (
    <form action={formAction} className="auth-form">
      <ActionMessage state={state} />
      <label className="field">
        <span>Phone or email</span>
        <input name="identifier" defaultValue={identifier} maxLength={320} required />
        <FieldError state={state} name="identifier" />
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
      <label className="field">
        <span>New password</span>
        <input
          name="password"
          type="password"
          minLength={6}
          maxLength={72}
          autoComplete="new-password"
          placeholder="At least 6 characters"
          required
        />
        <FieldError state={state} name="password" />
      </label>
      <FormSubmitButton pendingLabel="Saving…" className="w-full">
        Set new password
      </FormSubmitButton>
      <p className="auth-switch">
        Code expired? <Link href="/forgot-password">Send a new one</Link>
      </p>
    </form>
  );
}

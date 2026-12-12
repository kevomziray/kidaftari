"use client";

import { useActionState } from "react";
import { adminSignInAction } from "@/app/actions/admin-auth";
import { ActionMessage } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { PasswordField } from "@/components/ui/password-field";
import type { ActionState } from "@/lib/validation";

const initialState: ActionState = {};

export function AdminLoginForm() {
  const [state, formAction] = useActionState(adminSignInAction, initialState);
  return (
    <form action={formAction} className="auth-form">
      <ActionMessage state={state} />
      <label className="field">
        <span>Email</span>
        <input name="email" type="email" autoComplete="username" maxLength={320} required />
      </label>
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        maxLength={72}
      />
      <FormSubmitButton pendingLabel="Signing in…" className="w-full">
        Sign in
      </FormSubmitButton>
    </form>
  );
}

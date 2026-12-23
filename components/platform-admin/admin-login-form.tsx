"use client";

import { useActionState } from "react";
import { loginAdminAction } from "@/app/platform-admin/actions";
import type { ActionState } from "@/lib/validation";

export function AdminLoginForm() {
  const [state, action] = useActionState(loginAdminAction, {} as ActionState);
  return (
    <form action={action} className="pa-form">
      {state.message ? (
        <p className="pa-message pa-message-error" role="alert">
          {state.message}
        </p>
      ) : null}
      <label className="pa-field">
        <span>Admin email</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          maxLength={320}
          required
          autoFocus
        />
      </label>
      <label className="pa-field">
        <span>Password</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={200}
          required
        />
      </label>
      <button type="submit" className="pa-btn pa-btn-primary">
        Sign in
      </button>
    </form>
  );
}

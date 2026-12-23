"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  completeAdminMfaLoginAction,
  confirmAdminMfaSetupAction,
  disableAdminMfaAction,
  startAdminMfaSetupAction,
} from "@/app/platform-admin/actions";
import type { AdminMfaActionState } from "@/lib/admin/action-state";
import type { ActionState } from "@/lib/validation";

function Feedback({ state }: { state: AdminMfaActionState }) {
  if (!state.message) return null;
  return (
    <p
      className={`pa-message ${state.success ? "pa-message-success" : "pa-message-error"}`}
      role={state.success ? "status" : "alert"}
    >
      {state.message}
    </p>
  );
}

export function MfaVerifyForm() {
  const [state, action] = useActionState(completeAdminMfaLoginAction, {} as ActionState);
  return (
    <form action={action} className="pa-form">
      <Feedback state={state} />
      <label className="pa-field">
        <span>Authentication code or recovery code</span>
        <input
          name="code"
          type="text"
          autoComplete="one-time-code"
          maxLength={40}
          placeholder="123456 or XXXX-XXXX-XXXX-XXXX"
          required
          autoFocus
        />
        <small>
          Enter the 6-digit code from your authenticator app, or use one of your recovery codes.
        </small>
      </label>
      <button type="submit" className="pa-btn pa-btn-primary">
        Verify and sign in
      </button>
      <p className="pa-muted" style={{ fontSize: 12, margin: 0 }}>
        <Link href="/platform-admin/login">Use a different account</Link>
      </p>
    </form>
  );
}

function groupSecret(secret: string) {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

export function MfaManager({
  mfaEnabled,
  pendingSecret,
  otpauthUri,
  unusedRecoveryCodes,
  nextHref,
  nextLabel,
}: {
  mfaEnabled: boolean;
  pendingSecret: string | null;
  otpauthUri: string | null;
  unusedRecoveryCodes: number;
  nextHref?: string;
  nextLabel?: string;
}) {
  const [startState, startAction] = useActionState(
    startAdminMfaSetupAction,
    {} as AdminMfaActionState,
  );
  const [confirmState, confirmAction] = useActionState(
    confirmAdminMfaSetupAction,
    {} as AdminMfaActionState,
  );
  const [disableState, disableAction] = useActionState(
    disableAdminMfaAction,
    {} as AdminMfaActionState,
  );

  if (confirmState.recoveryCodes?.length) {
    return (
      <div className="pa-card">
        <h2>Save your recovery codes</h2>
        <p className="pa-card-sub">
          These codes are shown only once. Store them offline in a safe place. Each code can be used
          once if your authenticator device is unavailable.
        </p>
        <ul
          className="pa-mono"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 6,
            padding: 0,
            listStyle: "none",
          }}
        >
          {confirmState.recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <p className="pa-muted" style={{ marginTop: 12 }}>
          MFA is now enabled.{" "}
          <Link href={nextHref ?? "/platform-admin/settings"}>
            {nextLabel ?? "Back to admin settings"}
          </Link>
        </p>
      </div>
    );
  }

  if (mfaEnabled) {
    return (
      <div className="pa-card">
        <h2>Two-factor authentication</h2>
        <p className="pa-card-sub">
          <span className="pa-badge pa-badge-good">enabled</span> Sign-in requires your password and
          an authenticator code. {unusedRecoveryCodes} recovery code(s) remain unused.
        </p>
        <details>
          <summary>Disable MFA</summary>
          <form action={disableAction} className="pa-form" style={{ marginTop: 12 }}>
            <Feedback state={disableState} />
            <label className="pa-field">
              <span>Your password (step-up)</span>
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={200}
                required
              />
            </label>
            <label className="pa-field">
              <span>Current authenticator code or recovery code</span>
              <input name="code" type="text" autoComplete="one-time-code" maxLength={40} required />
              <small>Disabling removes authenticator and recovery codes.</small>
            </label>
            <button type="submit" className="pa-btn pa-btn-danger">
              Disable MFA
            </button>
          </form>
        </details>
      </div>
    );
  }

  if (pendingSecret && otpauthUri) {
    return (
      <div className="pa-card">
        <h2>Set up your authenticator app</h2>
        <p className="pa-card-sub">
          MFA is not active until you confirm a code. Keep this secret private — anyone with it can
          generate your codes.
        </p>
        <ol style={{ paddingLeft: 18, lineHeight: 1.6 }}>
          <li>
            Open an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, etc.).
          </li>
          <li>
            Add an account and enter this secret manually:
            <div
              className="pa-mono"
              style={{ marginTop: 6, padding: 10, background: "#f4f8f9", borderRadius: 8 }}
            >
              {groupSecret(pendingSecret)}
            </div>
          </li>
          <li>
            Enter the 6-digit code the app shows, then confirm with your admin password below.
          </li>
        </ol>
        <details style={{ marginBottom: 12 }}>
          <summary>Advanced: authenticator URI</summary>
          <p className="pa-mono" style={{ overflowWrap: "anywhere" }}>
            {otpauthUri}
          </p>
        </details>
        <form action={confirmAction} className="pa-form">
          <Feedback state={confirmState} />
          <label className="pa-field">
            <span>6-digit code</span>
            <input
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
            />
          </label>
          <label className="pa-field">
            <span>Your password (step-up)</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              maxLength={200}
              required
            />
          </label>
          <button type="submit" className="pa-btn pa-btn-primary">
            Enable MFA
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="pa-card">
      <h2>Two-factor authentication</h2>
      <p className="pa-card-sub">
        <span className="pa-badge pa-badge-warn">not enabled</span> Add an authenticator app so a
        stolen password alone cannot open the platform console.
      </p>
      <form action={startAction}>
        <Feedback state={startState} />
        <button type="submit" className="pa-btn pa-btn-primary">
          Set up authenticator app
        </button>
      </form>
    </div>
  );
}

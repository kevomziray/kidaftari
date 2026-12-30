"use client";

import { useActionState } from "react";
import {
  changeAdminPasswordAction,
  changeAdminRoleAction,
  createAdminAccountAction,
  createAdminNoteAction,
  createSupportRequestAction,
  deleteSavedViewAction,
  reviewSupportRequestAction,
  revokeAdminSessionsAction,
  revokeOtherOwnSessionsAction,
  saveDirectoryViewAction,
  setAdminActiveAction,
  unlockAdminChangesAction,
} from "@/app/platform-admin/actions";
import { ADMIN_ROLE_IDS, ADMIN_ROLE_LABELS } from "@/lib/admin/roles";
import type { ActionState } from "@/lib/validation";

const initial: ActionState = {};

function Feedback({ state }: { state: ActionState }) {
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

export function NoteForm({ businessId }: { businessId: string }) {
  const [state, action] = useActionState(createAdminNoteAction, initial);
  return (
    <form action={action} className="pa-form">
      <input type="hidden" name="businessId" value={businessId} />
      <Feedback state={state} />
      <label className="pa-field">
        <span>Internal note</span>
        <textarea
          name="body"
          maxLength={4000}
          required
          placeholder="Visible to platform admins only."
        />
        <small>Never paste customer lists, debt details, SMS contents, or credentials.</small>
      </label>
      <button type="submit" className="pa-btn pa-btn-primary">
        Save note
      </button>
    </form>
  );
}

export function SupportRequestForm({ businessId }: { businessId: string }) {
  const [state, action] = useActionState(createSupportRequestAction, initial);
  return (
    <form action={action} className="pa-form">
      <input type="hidden" name="businessId" value={businessId} />
      <Feedback state={state} />
      <label className="pa-field">
        <span>Reason</span>
        <textarea name="reason" maxLength={2000} required />
      </label>
      <div className="pa-form-inline">
        <label className="pa-field">
          <span>Scope (no access is granted)</span>
          <input
            name="scope"
            maxLength={200}
            required
            placeholder="e.g. Read-only verification with the owner"
          />
        </label>
        <label className="pa-field">
          <span>Reference</span>
          <input name="reference" maxLength={120} placeholder="Ticket / call reference" />
        </label>
        <label className="pa-field">
          <span>Requested expiry (EAT)</span>
          <input name="requestedExpiresAt" type="date" />
        </label>
      </div>
      <button type="submit" className="pa-btn pa-btn-primary">
        Record request
      </button>
      <small className="pa-muted">
        This is request tracking only. No tenant data access is created or granted.
      </small>
    </form>
  );
}

export function SupportReviewForm({
  requestId,
  currentStatus,
}: {
  requestId: string;
  currentStatus: string;
}) {
  const [state, action] = useActionState(reviewSupportRequestAction, initial);
  return (
    <form action={action} className="pa-form-inline">
      <input type="hidden" name="requestId" value={requestId} />
      <label className="pa-field">
        <span>Decision (currently {currentStatus})</span>
        <select name="status" defaultValue="APPROVED">
          <option value="APPROVED">Approved (tracking only)</option>
          <option value="DECLINED">Declined</option>
        </select>
      </label>
      <label className="pa-field">
        <span>Review note</span>
        <input name="reviewNote" maxLength={2000} />
      </label>
      <button type="submit" className="pa-btn pa-btn-secondary">
        Save decision
      </button>
      {state.message ? <Feedback state={state} /> : null}
    </form>
  );
}

export function SavedViewForm({
  filters,
}: {
  filters: { q: string; plan: string; status: string; location: string };
}) {
  const [state, action] = useActionState(saveDirectoryViewAction, initial);
  return (
    <form action={action} className="pa-form-inline">
      <input type="hidden" name="q" value={filters.q} />
      <input type="hidden" name="plan" value={filters.plan} />
      <input type="hidden" name="status" value={filters.status} />
      <input type="hidden" name="location" value={filters.location} />
      <label className="pa-field">
        <span>Save current filters as</span>
        <input name="name" maxLength={80} required placeholder="e.g. Pro shops with phone search" />
      </label>
      <button type="submit" className="pa-btn pa-btn-secondary">
        Save view
      </button>
      {state.message ? <Feedback state={state} /> : null}
    </form>
  );
}

export function DeleteSavedViewForm({ viewId }: { viewId: string }) {
  const [state, action] = useActionState(deleteSavedViewAction, initial);
  return (
    <form action={action} className="pa-form-inline">
      <input type="hidden" name="viewId" value={viewId} />
      <button type="submit" className="pa-btn pa-btn-secondary">
        Remove
      </button>
      {state.message ? <Feedback state={state} /> : null}
    </form>
  );
}

export function AdminRoleForm({ adminId, currentRole }: { adminId: string; currentRole: string }) {
  const [state, action] = useActionState(changeAdminRoleAction, initial);
  return (
    <form action={action} className="pa-form-inline">
      <input type="hidden" name="adminId" value={adminId} />
      <label className="pa-field">
        <span>Role</span>
        <select name="role" defaultValue={currentRole}>
          {ADMIN_ROLE_IDS.map((role) => (
            <option key={role} value={role}>
              {ADMIN_ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </label>
      <label className="pa-field">
        <span>Your password (step-up)</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={200}
        />
      </label>
      <button type="submit" className="pa-btn pa-btn-secondary">
        Update role
      </button>
      {state.message ? <Feedback state={state} /> : null}
    </form>
  );
}

export function AdminActiveForm({ adminId, active }: { adminId: string; active: boolean }) {
  const [state, action] = useActionState(setAdminActiveAction, initial);
  return (
    <form action={action} className="pa-form-inline">
      <input type="hidden" name="adminId" value={adminId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <label className="pa-field">
        <span>Your password (step-up)</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={200}
        />
      </label>
      <button type="submit" className={active ? "pa-btn pa-btn-danger" : "pa-btn pa-btn-secondary"}>
        {active ? "Deactivate" : "Activate"}
      </button>
      {state.message ? <Feedback state={state} /> : null}
    </form>
  );
}

export function RevokeOwnSessionsForm() {
  const [state, action] = useActionState(revokeOtherOwnSessionsAction, initial);
  return (
    <form action={action} className="pa-form">
      <button type="submit" className="pa-btn pa-btn-secondary">
        Revoke my other sessions
      </button>
      {state.message ? <Feedback state={state} /> : null}
    </form>
  );
}

export function RevokeAdminSessionsForm({ adminId }: { adminId: string }) {
  const [state, action] = useActionState(revokeAdminSessionsAction, initial);
  return (
    <form action={action} className="pa-form-inline">
      <input type="hidden" name="adminId" value={adminId} />
      <label className="pa-field">
        <span>Your password (step-up)</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={200}
        />
      </label>
      <button type="submit" className="pa-btn pa-btn-secondary">
        Revoke sessions
      </button>
      {state.message ? <Feedback state={state} /> : null}
    </form>
  );
}
export function ChangePasswordForm() {
  const [state, action] = useActionState(changeAdminPasswordAction, initial);
  return (
    <form action={action} className="pa-form">
      <Feedback state={state} />
      <label className="pa-field">
        <span>Current password</span>
        <input
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          maxLength={200}
          required
        />
      </label>
      <label className="pa-field">
        <span>New password</span>
        <input
          name="newPassword"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={72}
          required
        />
        <small>At least 12 characters. Other admin sessions will be signed out.</small>
      </label>
      <label className="pa-field">
        <span>Confirm new password</span>
        <input
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={72}
          required
        />
      </label>
      <button type="submit" className="pa-btn pa-btn-primary">
        Change password
      </button>
    </form>
  );
}

/** Confirms the admin password for the 10-minute change window. */
export function StepUpForm() {
  const [state, action] = useActionState(unlockAdminChangesAction, initial);
  return (
    <form action={action} className="pa-form">
      <Feedback state={state} />
      <label className="pa-field">
        <span>Confirm your admin password to unlock changes for 10 minutes</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={200}
          required
        />
      </label>
      <button type="submit" className="pa-btn pa-btn-primary">
        Unlock changes
      </button>
    </form>
  );
}

export function AdminCreateForm() {
  const [state, action] = useActionState(createAdminAccountAction, initial);
  return (
    <form action={action} className="pa-form">
      <Feedback state={state} />
      <div className="pa-grid pa-grid-2" style={{ gap: 12 }}>
        <label className="pa-field">
          <span>Full name</span>
          <input name="name" maxLength={160} required autoComplete="off" />
        </label>
        <label className="pa-field">
          <span>Email address</span>
          <input name="email" type="email" maxLength={320} required autoComplete="off" />
        </label>
        <label className="pa-field">
          <span>Phone number</span>
          <input
            name="phone"
            type="tel"
            inputMode="tel"
            maxLength={32}
            required
            autoComplete="off"
            placeholder="0712 345 678"
          />
        </label>
        <label className="pa-field">
          <span>Role</span>
          <select name="role" defaultValue="SUPPORT_AGENT" required>
            {ADMIN_ROLE_IDS.map((role) => (
              <option key={role} value={role}>
                {ADMIN_ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="pa-grid pa-grid-2" style={{ gap: 12 }}>
        <label className="pa-field">
          <span>Temporary password</span>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
          />
          <small>At least 12 characters. They can change it after first sign-in.</small>
        </label>
        <label className="pa-field">
          <span>Confirm password</span>
          <input
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
          />
        </label>
      </div>
      <button type="submit" className="pa-btn pa-btn-primary">
        Create administrator
      </button>
      <small className="pa-muted">
        The new administrator must sign in and set up authenticator-app MFA before the console
        opens.
      </small>
    </form>
  );
}

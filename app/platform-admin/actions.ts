"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { assertSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import {
  clearAdminLoginFailures,
  clearAdminLoginChallengeCookie,
  clearAdminMfaFailures,
  createAdminLoginChallenge,
  createAdminSession,
  generateAndStoreAdminRecoveryCodes,
  getAdminActor,
  grantAdminStepUp,
  hasRecentAdminStepUp,
  getAdminLoginChallenge,
  markAdminLoginChallengeUsed,
  isAdminLoginRateLimited,
  isAdminMfaRateLimited,
  recordAdminLoginFailure,
  recordAdminMfaFailure,
  revokeAdminSessionsFor,
  revokeCurrentAdminSession,
  revokeOtherAdminSessions,
  verifyAdminCredentials,
  verifyAdminRecoveryCode,
  verifyAdminStepUp,
  verifyAdminTotpForAdmin,
  type AdminActor,
} from "@/lib/admin/auth";
import { adminRequestMeta, writeAdminAudit } from "@/lib/admin/audit";
import { businessExists } from "@/lib/admin/data";
import { hasAdminPermission, isAdminRole, type AdminPermission } from "@/lib/admin/roles";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { generateTotpSecret, verifyTotp } from "@/lib/admin/totp";
import type { AdminMfaActionState } from "@/lib/admin/action-state";
import type { ActionState } from "@/lib/validation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean(formData: FormData, key: string, max: number) {
  return String(formData.get(key) ?? "")
    .trim()
    .slice(0, max);
}

type ActionGuard = { ok: true; actor: AdminActor } | { ok: false; state: ActionState };

async function guard(permission: AdminPermission): Promise<ActionGuard> {
  const actor = await getAdminActor();
  if (!actor) {
    return { ok: false, state: { message: "Your admin session has expired. Sign in again." } };
  }
  if (!actor.mfaEnabled) {
    return { ok: false, state: { message: "Set up two-factor authentication before continuing." } };
  }
  if (!hasAdminPermission(actor.role, permission)) {
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor,
      action: "ADMIN_ACCESS_DENIED",
      targetType: "permission",
      targetId: permission,
      reason: "Role lacks required permission",
      ...meta,
    }).catch(() => undefined);
    return { ok: false, state: { message: "Your role does not have permission to do that." } };
  }
  return { ok: true, actor };
}

async function recordStepUpFailure(actor: AdminActor, action: string) {
  const meta = await adminRequestMeta();
  await writeAdminAudit({
    actor,
    action: "ADMIN_STEP_UP_FAILED",
    targetType: "admin_user",
    targetId: actor.id,
    reason: action,
    ...meta,
  }).catch(() => undefined);
}

export async function loginAdminAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const email = clean(formData, "email", 320).toLowerCase();
  const password = String(formData.get("password") ?? "").slice(0, 200);
  if (!email || !password) return { message: "Enter your admin email and password." };
  let destination = "/platform-admin";
  try {
    await assertSameOrigin();
    const meta = await adminRequestMeta();
    if (await isAdminLoginRateLimited(email)) {
      await writeAdminAudit({
        actor: null,
        actorEmail: email,
        action: "ADMIN_LOGIN_FAILED",
        targetType: "admin_email",
        targetId: email,
        reason: "Rate limited",
        ...meta,
      }).catch(() => undefined);
      return { message: "Too many sign-in attempts. Try again later." };
    }
    const admin = await verifyAdminCredentials(email, password);
    if (!admin) {
      await recordAdminLoginFailure(email).catch(() => undefined);
      await writeAdminAudit({
        actor: null,
        actorEmail: email,
        action: "ADMIN_LOGIN_FAILED",
        targetType: "admin_email",
        targetId: email,
        reason: "Invalid credentials",
        ...meta,
      }).catch(() => undefined);
      return { message: "Email or password is incorrect." };
    }
    await clearAdminLoginFailures(email).catch(() => undefined);
    const actor = { id: admin.id, email: admin.email, role: admin.role };
    if (admin.mfaEnabled) {
      await createAdminLoginChallenge(admin.id, meta);
      await writeAdminAudit({
        actor,
        action: "ADMIN_MFA_CHALLENGE_ISSUED",
        targetType: "admin_user",
        targetId: admin.id,
        ...meta,
      }).catch(() => undefined);
      destination = "/platform-admin/login/mfa";
    } else {
      await createAdminSession(admin.id, meta);
      await prisma.adminUser
        .update({ where: { id: admin.id }, data: { lastLoginAt: new Date() } })
        .catch(() => undefined);
      await writeAdminAudit({
        actor,
        action: "ADMIN_LOGIN_SUCCEEDED",
        ...meta,
      }).catch(() => undefined);
      destination = "/platform-admin/mfa";
    }
  } catch {
    console.error("Admin sign-in failed");
    return { message: "Sign-in is unavailable. Try again." };
  }
  redirect(destination);
}

export async function completeAdminMfaLoginAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const code = clean(formData, "code", 40);
  if (!code) return { message: "Enter the 6-digit code or a recovery code." };
  try {
    await assertSameOrigin();
    const meta = await adminRequestMeta();
    const challenge = await getAdminLoginChallenge();
    if (!challenge) {
      await clearAdminLoginChallengeCookie();
      return { message: "Your sign-in session expired. Start again." };
    }
    const admin = challenge.admin;
    const actor = { id: admin.id, email: admin.email, role: admin.role };
    if (await isAdminMfaRateLimited(admin.email)) {
      await markAdminLoginChallengeUsed(challenge.id);
      await writeAdminAudit({
        actor,
        action: "ADMIN_MFA_FAILED",
        targetType: "admin_user",
        targetId: admin.id,
        reason: "Too many incorrect second factors",
        ...meta,
      }).catch(() => undefined);
      return { message: "Too many incorrect codes. Wait 15 minutes and sign in again." };
    }
    const compact = code.replace(/\s+/g, "");
    let method: "TOTP" | "RECOVERY_CODE" | null = null;
    if (/^\d{6}$/.test(compact) && (await verifyAdminTotpForAdmin(admin.id, compact))) {
      method = "TOTP";
    } else if (compact.length >= 12 && (await verifyAdminRecoveryCode(admin.id, code))) {
      method = "RECOVERY_CODE";
    }
    if (!method) {
      await recordAdminMfaFailure(admin.email).catch(() => undefined);
      const attempts = challenge.attempts + 1;
      await prisma.adminLoginChallenge.update({
        where: { id: challenge.id },
        data: { attempts, ...(attempts >= 5 ? { usedAt: new Date() } : {}) },
      });
      await writeAdminAudit({
        actor,
        action: "ADMIN_MFA_FAILED",
        targetType: "admin_user",
        targetId: admin.id,
        reason: "Incorrect second factor",
        ...meta,
      }).catch(() => undefined);
      if (attempts >= 5) {
        await clearAdminLoginChallengeCookie();
        return { message: "Too many incorrect codes. Start sign-in again." };
      }
      return { message: "That code is not valid. Try again." };
    }
    await clearAdminMfaFailures(admin.email).catch(() => undefined);
    await markAdminLoginChallengeUsed(challenge.id);
    await createAdminSession(admin.id, meta);
    await prisma.adminUser
      .update({ where: { id: admin.id }, data: { lastLoginAt: new Date() } })
      .catch(() => undefined);
    await writeAdminAudit({
      actor,
      action: "ADMIN_LOGIN_SUCCEEDED",
      targetType: "admin_user",
      targetId: admin.id,
      after: { mfa: method },
      ...meta,
    }).catch(() => undefined);
    if (method === "RECOVERY_CODE") {
      await writeAdminAudit({
        actor,
        action: "ADMIN_RECOVERY_CODE_USED",
        targetType: "admin_user",
        targetId: admin.id,
        ...meta,
      }).catch(() => undefined);
    }
  } catch {
    console.error("Admin MFA verification failed");
    return { message: "Verification is unavailable. Try again." };
  }
  redirect("/platform-admin");
}

export async function startAdminMfaSetupAction(
  _: AdminMfaActionState,
  formData: FormData,
): Promise<AdminMfaActionState> {
  void formData;
  const actor = await getAdminActor();
  if (!actor) return { message: "Your admin session has expired. Sign in again." };
  try {
    await assertSameOrigin();
    const admin = await prisma.adminUser.findUnique({
      where: { id: actor.id },
      select: { mfaEnabled: true },
    });
    if (!admin) return { message: "Admin account not found." };
    if (admin.mfaEnabled) return { message: "MFA is already enabled." };
    const secret = generateTotpSecret();
    await prisma.adminUser.update({
      where: { id: actor.id },
      data: { mfaEnabled: false, mfaSecretEncrypted: encryptSecret(secret) },
    });
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor,
      action: "ADMIN_MFA_SETUP_STARTED",
      targetType: "admin_user",
      targetId: actor.id,
      ...meta,
    }).catch(() => undefined);
    revalidatePath("/platform-admin/settings/mfa");
  } catch {
    console.error("Admin MFA setup failed");
    return { message: "MFA setup could not start. Try again." };
  }
  redirect("/platform-admin/settings/mfa");
}

export async function confirmAdminMfaSetupAction(
  _: AdminMfaActionState,
  formData: FormData,
): Promise<AdminMfaActionState> {
  const actor = await getAdminActor();
  if (!actor) return { message: "Your admin session has expired. Sign in again." };
  const code = clean(formData, "code", 6);
  const password = String(formData.get("password") ?? "").slice(0, 200);
  try {
    await assertSameOrigin();
    if (!password) return { message: "Enter your admin password to confirm." };
    if (!/^\d{6}$/.test(code)) {
      return { message: "Enter the 6-digit code from your authenticator app." };
    }
    if (!(await verifyAdminStepUp(actor, password))) {
      await recordStepUpFailure(actor, "enable_mfa");
      return { message: "Re-enter your admin password to confirm this change." };
    }
    const admin = await prisma.adminUser.findUnique({
      where: { id: actor.id },
      select: { mfaEnabled: true, mfaSecretEncrypted: true },
    });
    if (!admin) return { message: "Admin account not found." };
    if (admin.mfaEnabled) return { message: "MFA is already enabled." };
    if (!admin.mfaSecretEncrypted) return { message: "Start MFA setup first." };
    const secret = decryptSecret(admin.mfaSecretEncrypted);
    if (!secret || !verifyTotp(secret, code)) {
      await writeAdminAudit({
        actor,
        action: "ADMIN_MFA_SETUP_FAILED",
        targetType: "admin_user",
        targetId: actor.id,
        reason: "Invalid authenticator code",
        ...(await adminRequestMeta()),
      }).catch(() => undefined);
      return { message: "That code is not valid. Check your device time and try again." };
    }
    const recoveryCodes = await generateAndStoreAdminRecoveryCodes(actor.id);
    await prisma.adminUser.update({ where: { id: actor.id }, data: { mfaEnabled: true } });
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor,
      action: "ADMIN_MFA_ENABLED",
      targetType: "admin_user",
      targetId: actor.id,
      after: { recoveryCodesIssued: recoveryCodes.length },
      ...meta,
    }).catch(() => undefined);
    revalidatePath("/platform-admin/settings");
    revalidatePath("/platform-admin/settings/mfa");
    return {
      success: true,
      message: "MFA is enabled. Save these recovery codes now; they are shown only once.",
      recoveryCodes,
    };
  } catch {
    console.error("Admin MFA enable failed");
    return { message: "MFA could not be enabled. Try again." };
  }
}

export async function disableAdminMfaAction(
  _: AdminMfaActionState,
  formData: FormData,
): Promise<AdminMfaActionState> {
  const actor = await getAdminActor();
  if (!actor) return { message: "Your admin session has expired. Sign in again." };
  const password = String(formData.get("password") ?? "").slice(0, 200);
  const code = clean(formData, "code", 40);
  try {
    await assertSameOrigin();
    if (!password || !code) return { message: "Enter your password and a current code." };
    if (!(await verifyAdminStepUp(actor, password))) {
      await recordStepUpFailure(actor, "disable_mfa");
      return { message: "Re-enter your admin password to confirm this change." };
    }
    const compact = code.replace(/\s+/g, "");
    const valid = /^\d{6}$/.test(compact)
      ? await verifyAdminTotpForAdmin(actor.id, compact)
      : await verifyAdminRecoveryCode(actor.id, code);
    if (!valid) {
      await writeAdminAudit({
        actor,
        action: "ADMIN_MFA_DISABLE_FAILED",
        targetType: "admin_user",
        targetId: actor.id,
        reason: "Invalid code",
        ...(await adminRequestMeta()),
      }).catch(() => undefined);
      return { message: "That code is not valid." };
    }
    await prisma.adminUser.update({
      where: { id: actor.id },
      data: { mfaEnabled: false, mfaSecretEncrypted: null },
    });
    await prisma.adminRecoveryCode.deleteMany({ where: { adminId: actor.id } });
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor,
      action: "ADMIN_MFA_DISABLED",
      targetType: "admin_user",
      targetId: actor.id,
      ...meta,
    }).catch(() => undefined);
    revalidatePath("/platform-admin/settings");
    revalidatePath("/platform-admin/settings/mfa");
    return { success: true, message: "MFA disabled. Your next sign-in will not require a code." };
  } catch {
    console.error("Admin MFA disable failed");
    return { message: "MFA could not be disabled. Try again." };
  }
}

export async function changeAdminPasswordAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await getAdminActor();
  if (!actor) return { message: "Your admin session has expired. Sign in again." };
  if (!actor.mfaEnabled) {
    return { message: "Set up two-factor authentication before changing your password." };
  }
  const currentPassword = String(formData.get("currentPassword") ?? "").slice(0, 200);
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  if (!currentPassword) return { message: "Enter your current password." };
  if (newPassword.length < 12)
    return { message: "Use at least 12 characters for the new password." };
  if (new TextEncoder().encode(newPassword).length > 72) {
    return {
      message:
        "Use at most 72 bytes for the new password (fewer for emoji or accented characters).",
    };
  }
  if (newPassword !== confirmPassword) return { message: "The new passwords do not match." };
  if (newPassword === currentPassword) {
    return { message: "Choose a different password from your current one." };
  }
  try {
    await assertSameOrigin();
    if (!(await verifyAdminStepUp(actor, currentPassword))) {
      await recordStepUpFailure(actor, "change_password");
      return { message: "Your current password is incorrect." };
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.adminUser.update({ where: { id: actor.id }, data: { passwordHash } });
    const revoked = await revokeOtherAdminSessions(actor);
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor,
      action: "ADMIN_PASSWORD_CHANGED",
      targetType: "admin_user",
      targetId: actor.id,
      after: { otherSessionsRevoked: revoked },
      ...meta,
    }).catch(() => undefined);
    revalidatePath("/platform-admin/settings");
    return {
      success: true,
      message: `Password updated. ${revoked} other session(s) were signed out.`,
    };
  } catch {
    console.error("Admin password change failed");
    return { message: "The password could not be changed. Try again." };
  }
}
export async function unlockAdminChangesAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await getAdminActor();
  if (!actor) return { message: "Your admin session has expired. Sign in again." };
  if (!actor.mfaEnabled) {
    return { message: "Set up two-factor authentication before unlocking changes." };
  }
  const password = String(formData.get("password") ?? "").slice(0, 200);
  if (!password) return { message: "Enter your admin password." };
  try {
    await assertSameOrigin();
    if (!(await verifyAdminStepUp(actor, password))) {
      await recordStepUpFailure(actor, "unlock_changes");
      return { message: "Your admin password is incorrect." };
    }
    await grantAdminStepUp(actor);
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor,
      action: "ADMIN_STEP_UP_GRANTED",
      targetType: "admin_user",
      targetId: actor.id,
      ...meta,
    }).catch(() => undefined);
    revalidatePath("/platform-admin", "layout");
    return { success: true, message: "Changes unlocked for 10 minutes." };
  } catch {
    console.error("Admin step-up failed");
    return { message: "Could not unlock changes. Try again." };
  }
}
export async function logoutAdminAction() {
  await assertSameOrigin();
  const actor = await getAdminActor();
  if (actor) {
    await revokeCurrentAdminSession(actor);
    const meta = await adminRequestMeta();
    await writeAdminAudit({ actor, action: "ADMIN_LOGOUT", ...meta }).catch(() => undefined);
  }
  redirect("/platform-admin/login");
}

export async function createAdminNoteAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("notes:write");
  if (!permitted.ok) return permitted.state;
  const businessId = clean(formData, "businessId", 36);
  const body = clean(formData, "body", 4000);
  if (!UUID.test(businessId)) return { message: "Choose a valid business." };
  if (!body) return { message: "Write a note before saving." };
  try {
    await assertSameOrigin();
    if (!(await businessExists(businessId))) return { message: "That business no longer exists." };
    const note = await prisma.adminNote.create({
      data: { businessId, authorId: permitted.actor.id, body },
      select: { id: true },
    });
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: "ADMIN_NOTE_CREATED",
      targetType: "business",
      targetId: businessId,
      after: { noteId: note.id },
      ...meta,
    });
    revalidatePath(`/platform-admin/businesses/${businessId}`);
    revalidatePath("/platform-admin/support");
    return { success: true, message: "Note saved." };
  } catch {
    console.error("Admin note failed");
    return { message: "The note could not be saved. Try again." };
  }
}

const supportRequestSchema = z.object({
  businessId: z.string().regex(UUID, "Choose a valid business."),
  reason: z.string().trim().min(1, "Give a reason for the request.").max(2000),
  scope: z.string().trim().min(1, "Describe the scope.").max(200),
  reference: z.string().trim().max(120).optional().or(z.literal("")),
  requestedExpiresAt: z.string().trim().optional().or(z.literal("")),
});

export async function createSupportRequestAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("support:write");
  if (!permitted.ok) return permitted.state;
  const parsed = supportRequestSchema.safeParse({
    businessId: clean(formData, "businessId", 36),
    reason: clean(formData, "reason", 2000),
    scope: clean(formData, "scope", 200),
    reference: clean(formData, "reference", 120),
    requestedExpiresAt: clean(formData, "requestedExpiresAt", 10),
  });
  if (!parsed.success) {
    return {
      message: "Check the request fields.",
      errors: parsed.error.flatten().fieldErrors,
    };
  }
  const { businessId, reason, scope, reference, requestedExpiresAt } = parsed.data;
  let requestedExpiry: Date | null = null;
  if (requestedExpiresAt) {
    requestedExpiry = new Date(`${requestedExpiresAt}T23:59:59+03:00`);
    if (Number.isNaN(requestedExpiry.getTime()) || requestedExpiry <= new Date()) {
      return {
        message: "Choose a valid future expiry date.",
        errors: { requestedExpiresAt: ["Choose a valid future expiry date."] },
      };
    }
  }
  try {
    await assertSameOrigin();
    if (!(await businessExists(businessId))) return { message: "That business no longer exists." };
    const request = await prisma.adminSupportRequest.create({
      data: {
        businessId,
        requestedById: permitted.actor.id,
        reason,
        scope,
        reference: reference || null,
        requestedExpiresAt: requestedExpiry,
        status: "REQUESTED",
      },
      select: { id: true },
    });
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: "SUPPORT_REQUEST_CREATED",
      targetType: "business",
      targetId: businessId,
      reference: reference || undefined,
      after: {
        requestId: request.id,
        scope,
        requestedExpiresAt: requestedExpiry?.toISOString() ?? null,
      },
      ...meta,
    });
    revalidatePath(`/platform-admin/businesses/${businessId}`);
    revalidatePath("/platform-admin/support");
    return {
      success: true,
      message: "Support request recorded. This tracks only; it grants no access.",
    };
  } catch {
    console.error("Support request failed");
    return { message: "The request could not be saved. Try again." };
  }
}

export async function reviewSupportRequestAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("support:approve");
  if (!permitted.ok) return permitted.state;
  const requestId = clean(formData, "requestId", 36);
  const status = clean(formData, "status", 20);
  const reviewNote = clean(formData, "reviewNote", 2000);
  if (!UUID.test(requestId) || (status !== "APPROVED" && status !== "DECLINED")) {
    return { message: "Choose a valid decision." };
  }
  try {
    await assertSameOrigin();
    const request = await prisma.adminSupportRequest.findUnique({
      where: { id: requestId },
      select: { id: true, businessId: true, status: true },
    });
    if (!request) return { message: "That request no longer exists." };
    await prisma.adminSupportRequest.update({
      where: { id: requestId },
      data: {
        status,
        reviewNote: reviewNote || null,
        reviewedById: permitted.actor.id,
        reviewedAt: new Date(),
      },
    });
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: status === "APPROVED" ? "SUPPORT_REQUEST_APPROVED" : "SUPPORT_REQUEST_DECLINED",
      targetType: "business",
      targetId: request.businessId,
      after: { requestId, previousStatus: request.status, status },
      ...meta,
    });
    revalidatePath("/platform-admin/support");
    return {
      success: true,
      message:
        "Decision recorded. Approval changes tracking status only and grants no tenant access.",
    };
  } catch {
    console.error("Support review failed");
    return { message: "The decision could not be saved. Try again." };
  }
}

const viewSchema = z.object({
  name: z.string().trim().min(1, "Name the saved view.").max(80),
  q: z.string().trim().max(120).optional().or(z.literal("")),
  plan: z.enum(["", "FREE", "STARTER", "PRO", "ENTERPRISE"]),
  status: z.enum(["all", "active", "inactive"]),
  location: z.string().trim().max(120).optional().or(z.literal("")),
});

export async function saveDirectoryViewAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("saved_views:write");
  if (!permitted.ok) return permitted.state;
  const parsed = viewSchema.safeParse({
    name: clean(formData, "name", 80),
    q: clean(formData, "q", 120),
    plan: clean(formData, "plan", 20) || "",
    status: clean(formData, "status", 20) || "all",
    location: clean(formData, "location", 120),
  });
  if (!parsed.success) {
    return { message: "Name the saved view.", errors: parsed.error.flatten().fieldErrors };
  }
  const { name, q, plan, status, location } = parsed.data;
  const query = { q: q || "", plan, status, location: location || "" };
  try {
    await assertSameOrigin();
    const view = await prisma.adminSavedView.upsert({
      where: { adminId_name: { adminId: permitted.actor.id, name } },
      create: { adminId: permitted.actor.id, name, query },
      update: { query },
      select: { id: true },
    });
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: "ADMIN_SAVED_VIEW_SAVED",
      targetType: "admin_saved_view",
      targetId: view.id,
      after: { name },
      ...meta,
    });
    revalidatePath("/platform-admin/businesses");
    return { success: true, message: "Saved view updated." };
  } catch {
    console.error("Saved view failed");
    return { message: "The view could not be saved. Try again." };
  }
}

export async function deleteSavedViewAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("saved_views:write");
  if (!permitted.ok) return permitted.state;
  const viewId = clean(formData, "viewId", 36);
  if (!UUID.test(viewId)) return { message: "Choose a valid saved view." };
  try {
    await assertSameOrigin();
    const result = await prisma.adminSavedView.deleteMany({
      where: { id: viewId, adminId: permitted.actor.id },
    });
    if (!result.count) return { message: "That saved view does not exist." };
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: "ADMIN_SAVED_VIEW_DELETED",
      targetType: "admin_saved_view",
      targetId: viewId,
      ...meta,
    });
    revalidatePath("/platform-admin/businesses");
    return { success: true, message: "Saved view removed." };
  } catch {
    console.error("Saved view delete failed");
    return { message: "The view could not be removed. Try again." };
  }
}

export async function createAdminAccountAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("admins:manage");
  if (!permitted.ok) return permitted.state;
  const actor = permitted.actor;
  if (!(await hasRecentAdminStepUp(actor))) {
    return { message: "Unlock changes in Admin settings before adding an administrator." };
  }

  const name = clean(formData, "name", 160);
  const email = clean(formData, "email", 320).toLowerCase();
  const phone = clean(formData, "phone", 32);
  const role = clean(formData, "role", 40);
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!name) return { message: "Enter the administrator's full name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { message: "Enter a valid email address." };
  if (!/^\+?[0-9][0-9\s()-]{6,30}$/.test(phone)) {
    return { message: "Enter a valid phone number, for example 0712 345 678." };
  }
  if (!isAdminRole(role)) return { message: "Choose a valid admin role." };
  if (password.length < 12) return { message: "Use at least 12 characters for the password." };
  if (new TextEncoder().encode(password).length > 72) {
    return {
      message: "Use at most 72 bytes for the password (fewer for emoji or accented characters).",
    };
  }
  if (password !== confirmPassword) return { message: "The passwords do not match." };

  try {
    await assertSameOrigin();
    const existing = await prisma.adminUser.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) return { message: "An administrator with that email already exists." };
    const passwordHash = await bcrypt.hash(password, 12);
    const created = await prisma.adminUser.create({
      data: { name, email, phone, role, passwordHash, active: true, mfaEnabled: false },
      select: { id: true, email: true, role: true },
    });
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor,
      action: "ADMIN_ACCOUNT_CREATED",
      targetType: "admin_user",
      targetId: created.id,
      after: { email: created.email, role: created.role, active: true },
      ...meta,
    }).catch(() => undefined);
    revalidatePath("/platform-admin/settings");
    return {
      success: true,
      message:
        "Administrator created. They must sign in and set up two-factor authentication before using the console.",
    };
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { message: "An administrator with that email already exists." };
    }
    console.error("Admin account creation failed");
    return { message: "The administrator could not be created. Try again." };
  }
}
export async function changeAdminRoleAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("admins:manage");
  if (!permitted.ok) return permitted.state;
  const adminId = clean(formData, "adminId", 36);
  const role = clean(formData, "role", 40);
  const password = String(formData.get("password") ?? "");
  if (!UUID.test(adminId) || !isAdminRole(role)) {
    return { message: "Choose a valid administrator and role." };
  }
  if (adminId === permitted.actor.id) {
    return { message: "You cannot change your own role." };
  }
  try {
    await assertSameOrigin();
    if (!(await verifyAdminStepUp(permitted.actor, password))) {
      await recordStepUpFailure(permitted.actor, "change_role");
      return { message: "Re-enter your admin password to confirm this change." };
    }
    const target = await prisma.adminUser.findUnique({
      where: { id: adminId },
      select: { id: true, role: true, active: true },
    });
    if (!target) return { message: "That administrator no longer exists." };
    if (
      target.role === "PLATFORM_OWNER" &&
      role !== "PLATFORM_OWNER" &&
      (await activeOwnerCount(adminId)) === 0
    ) {
      return { message: "At least one active Platform Owner must remain." };
    }
    await prisma.adminUser.update({ where: { id: adminId }, data: { role } });
    await revokeAdminSessionsFor(adminId);
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: "ADMIN_ROLE_CHANGED",
      targetType: "admin_user",
      targetId: adminId,
      before: { role: target.role },
      after: { role, sessionsRevoked: true },
      ...meta,
    });
    revalidatePath("/platform-admin/settings");
    return {
      success: true,
      message: "Role updated and that administrator's sessions were revoked.",
    };
  } catch {
    console.error("Admin role change failed");
    return { message: "The role could not be changed. Try again." };
  }
}

async function activeOwnerCount(excludeAdminId: string) {
  return prisma.adminUser.count({
    where: { role: "PLATFORM_OWNER", active: true, id: { not: excludeAdminId } },
  });
}

export async function setAdminActiveAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("admins:manage");
  if (!permitted.ok) return permitted.state;
  const adminId = clean(formData, "adminId", 36);
  const active = clean(formData, "active", 5) === "true";
  const password = String(formData.get("password") ?? "");
  if (!UUID.test(adminId)) return { message: "Choose a valid administrator." };
  if (adminId === permitted.actor.id) return { message: "You cannot deactivate your own account." };
  try {
    await assertSameOrigin();
    if (!(await verifyAdminStepUp(permitted.actor, password))) {
      await recordStepUpFailure(permitted.actor, "set_active");
      return { message: "Re-enter your admin password to confirm this change." };
    }
    const target = await prisma.adminUser.findUnique({
      where: { id: adminId },
      select: { id: true, role: true, active: true },
    });
    if (!target) return { message: "That administrator no longer exists." };
    if (!active && target.role === "PLATFORM_OWNER" && (await activeOwnerCount(adminId)) === 0) {
      return { message: "At least one active Platform Owner must remain." };
    }
    await prisma.adminUser.update({ where: { id: adminId }, data: { active } });
    if (!active) await revokeAdminSessionsFor(adminId);
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: active ? "ADMIN_ACTIVATED" : "ADMIN_DEACTIVATED",
      targetType: "admin_user",
      targetId: adminId,
      before: { active: target.active },
      after: { active },
      ...meta,
    });
    revalidatePath("/platform-admin/settings");
    return {
      success: true,
      message: active
        ? "Administrator activated."
        : "Administrator deactivated and sessions revoked.",
    };
  } catch {
    console.error("Admin active change failed");
    return { message: "The account could not be updated. Try again." };
  }
}

export async function revokeOtherOwnSessionsAction(): Promise<ActionState> {
  const permitted = await guard("settings:write");
  if (!permitted.ok) return permitted.state;
  try {
    await assertSameOrigin();
    const count = await revokeOtherAdminSessions(permitted.actor);
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: "ADMIN_SESSIONS_REVOKED",
      targetType: "admin_user",
      targetId: permitted.actor.id,
      after: { revokedCount: count, scope: "other_own_sessions" },
      ...meta,
    });
    revalidatePath("/platform-admin/settings");
    return { success: true, message: `${count} other session(s) revoked.` };
  } catch {
    console.error("Admin session revoke failed");
    return { message: "Sessions could not be revoked. Try again." };
  }
}

export async function revokeAdminSessionsAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const permitted = await guard("admins:manage");
  if (!permitted.ok) return permitted.state;
  const adminId = clean(formData, "adminId", 36);
  const password = String(formData.get("password") ?? "");
  if (!UUID.test(adminId)) return { message: "Choose a valid administrator." };
  if (adminId === permitted.actor.id) {
    return { message: "Use 'Revoke other sessions' for your own account." };
  }
  try {
    await assertSameOrigin();
    if (!(await verifyAdminStepUp(permitted.actor, password))) {
      await recordStepUpFailure(permitted.actor, "revoke_sessions");
      return { message: "Re-enter your admin password to confirm this change." };
    }
    const count = await revokeAdminSessionsFor(adminId);
    const meta = await adminRequestMeta();
    await writeAdminAudit({
      actor: permitted.actor,
      action: "ADMIN_SESSIONS_REVOKED",
      targetType: "admin_user",
      targetId: adminId,
      after: { revokedCount: count },
      ...meta,
    });
    revalidatePath("/platform-admin/settings");
    return { success: true, message: `${count} session(s) revoked.` };
  } catch {
    console.error("Admin session revoke failed");
    return { message: "Sessions could not be revoked. Try again." };
  }
}

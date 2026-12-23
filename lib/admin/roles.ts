/**
 * Platform-admin roles and permissions for the isolated /platform-admin console.
 * This file is independent from tenant roles and permissions.
 */

export const ADMIN_ROLE_IDS = [
  "PLATFORM_OWNER",
  "FINANCE_ADMIN",
  "CUSTOMER_OPS",
  "SMS_OPS",
  "SUPPORT_AGENT",
  "SECURITY_AUDITOR",
  "INTEGRATION_ADMIN",
] as const;

export type AdminRole = (typeof ADMIN_ROLE_IDS)[number];

export type AdminPermission =
  | "overview:read"
  | "businesses:read"
  | "plans:read"
  | "billing:read"
  | "sms:read"
  | "health:read"
  | "support:read"
  | "support:write"
  | "support:approve"
  | "notes:write"
  | "saved_views:write"
  | "audit:read"
  | "admins:read"
  | "admins:manage"
  | "settings:read"
  | "settings:write";

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  PLATFORM_OWNER: "Platform Owner",
  FINANCE_ADMIN: "Finance Administrator",
  CUSTOMER_OPS: "Customer Operations",
  SMS_OPS: "SMS Operations",
  SUPPORT_AGENT: "Support Agent",
  SECURITY_AUDITOR: "Security Auditor",
  INTEGRATION_ADMIN: "Integration Administrator",
};

const ALL_READ: AdminPermission[] = [
  "overview:read",
  "businesses:read",
  "plans:read",
  "billing:read",
  "sms:read",
  "health:read",
  "support:read",
  "audit:read",
  "admins:read",
];

const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  PLATFORM_OWNER: new Set<AdminPermission>([
    ...ALL_READ,
    "support:write",
    "support:approve",
    "notes:write",
    "saved_views:write",
    "admins:manage",
    "settings:read",
    "settings:write",
  ]),
  FINANCE_ADMIN: new Set<AdminPermission>([
    "overview:read",
    "businesses:read",
    "plans:read",
    "billing:read",
    "support:read",
    "audit:read",
    "settings:read",
    "settings:write",
  ]),
  CUSTOMER_OPS: new Set<AdminPermission>([
    "overview:read",
    "businesses:read",
    "plans:read",
    "billing:read",
    "support:read",
    "support:write",
    "notes:write",
    "saved_views:write",
    "settings:read",
    "settings:write",
  ]),
  SMS_OPS: new Set<AdminPermission>([
    "overview:read",
    "businesses:read",
    "sms:read",
    "health:read",
    "support:read",
    "notes:write",
    "settings:read",
    "settings:write",
  ]),
  SUPPORT_AGENT: new Set<AdminPermission>([
    "overview:read",
    "businesses:read",
    "support:read",
    "support:write",
    "notes:write",
    "saved_views:write",
    "settings:read",
    "settings:write",
  ]),
  SECURITY_AUDITOR: new Set<AdminPermission>([
    "overview:read",
    "businesses:read",
    "plans:read",
    "billing:read",
    "sms:read",
    "health:read",
    "support:read",
    "audit:read",
    "admins:read",
    "settings:read",
  ]),
  INTEGRATION_ADMIN: new Set<AdminPermission>([
    "overview:read",
    "businesses:read",
    "plans:read",
    "billing:read",
    "sms:read",
    "health:read",
    "audit:read",
    "settings:read",
  ]),
};

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && (ADMIN_ROLE_IDS as readonly string[]).includes(value);
}

export function hasAdminPermission(role: string, permission: AdminPermission): boolean {
  if (!isAdminRole(role)) return false;
  return ROLE_PERMISSIONS[role].has(permission);
}

export function permissionsForRole(role: string): AdminPermission[] {
  if (!isAdminRole(role)) return [];
  return [...ROLE_PERMISSIONS[role]].sort();
}

export function canAny(role: string, permissions: AdminPermission[]): boolean {
  return permissions.some((permission) => hasAdminPermission(role, permission));
}

/** Sidebar entries shown only when the current admin has the matching permission. */
export const ADMIN_NAV: ReadonlyArray<{
  href: string;
  label: string;
  permission: AdminPermission;
}> = [
  { href: "/platform-admin", label: "Overview", permission: "overview:read" },
  { href: "/platform-admin/businesses", label: "Businesses", permission: "businesses:read" },
  { href: "/platform-admin/plans", label: "Plans & subscriptions", permission: "plans:read" },
  { href: "/platform-admin/billing", label: "Billing", permission: "billing:read" },
  { href: "/platform-admin/sms", label: "SMS operations", permission: "sms:read" },
  { href: "/platform-admin/support", label: "Support & notes", permission: "support:read" },
  { href: "/platform-admin/operations", label: "System health", permission: "health:read" },
  { href: "/platform-admin/audit", label: "Audit", permission: "audit:read" },
  { href: "/platform-admin/settings", label: "Admin settings", permission: "settings:read" },
];

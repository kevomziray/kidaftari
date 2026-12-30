/** Display helpers for the admin console. Storage stays UTC; display is EAT. */

const ADMIN_TIME_ZONE = "Africa/Dar_es_Salaam";

export function formatAdminDateTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: ADMIN_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${formatted} EAT`;
}

export function formatAdminDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: ADMIN_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function formatTzs(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `TZS ${Math.round(value).toLocaleString("en-US")}`;
}

export function formatPercent(numerator: number, denominator: number): string {
  if (!denominator) return "—";
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

/** Never expose full phone numbers in admin listings or APIs. */
export function maskPhone(value: string | null | undefined): string {
  if (!value) return "—";
  const digits = value.replace(/\D/g, "");
  if (digits.length < 4) return "••••";
  return `•••• ${digits.slice(-4)}`;
}

/** Masks the local part of an email while keeping the domain for troubleshooting. */
export function maskEmail(value: string | null | undefined): string {
  if (!value) return "—";
  const [local, domain] = value.split("@");
  if (!local || !domain) return "•••";
  return `${local.slice(0, 1)}•••@${domain}`;
}

export function shortReference(value: string | null | undefined): string {
  if (!value) return "—";
  if (value.length <= 14) return value;
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

export function planLabel(plan: string): string {
  switch (plan) {
    case "STARTER":
      return "Starter";
    case "PRO":
      return "Pro";
    case "ENTERPRISE":
      return "Enterprise";
    default:
      return "Free";
  }
}

export function statusTone(status: string): "good" | "warn" | "bad" | "neutral" {
  const value = status.toUpperCase();
  if (["PAID", "DELIVERED", "SENT", "ACTIVE", "APPROVED", "OK"].includes(value)) return "good";
  if (["PENDING", "QUEUED", "PROCESSING", "REQUESTED"].includes(value)) return "warn";
  if (["FAILED", "CANCELLED", "DECLINED", "ERROR"].includes(value)) return "bad";
  return "neutral";
}

import { NextResponse } from "next/server";
import { getAdminActor, recordAdminAccessDenied } from "@/lib/admin/auth";
import { listBusinessDirectory, parseBusinessDirectoryFilters } from "@/lib/admin/data";
import { hasAdminPermission } from "@/lib/admin/roles";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Admin-only, read-only projection. Tenant sessions have no effect here: only
 * the isolated admin cookie is accepted. Returns masked owner contact details
 * and aggregate counters, never customers, debts, payments or SMS bodies.
 */
export async function GET(request: Request) {
  const actor = await getAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (!actor.mfaEnabled) {
    return NextResponse.json({ error: "mfa_required" }, { status: 403, headers: NO_STORE });
  }
  if (!hasAdminPermission(actor.role, "businesses:read")) {
    await recordAdminAccessDenied(actor, "businesses:read");
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }
  try {
    const url = new URL(request.url);
    const filters = parseBusinessDirectoryFilters(Object.fromEntries(url.searchParams.entries()));
    const data = await listBusinessDirectory(filters);
    return NextResponse.json(
      {
        page: data.page,
        pageSize: data.pageSize,
        total: data.total,
        totalPages: data.totalPages,
        businesses: data.rows.map((row) => ({
          id: row.id,
          businessName: row.businessName,
          businessPhone: row.businessPhoneMasked,
          ownerName: row.ownerName,
          ownerPhone: row.ownerPhoneMasked,
          plan: row.plan,
          active: row.active,
          smsCredits: row.smsCredits,
          planRenewsAt: row.planRenewsAt,
          createdAt: row.createdAt,
          customerCount: row.customerCount,
          userCount: row.userCount,
        })),
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    console.error("Admin business API failed");
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}

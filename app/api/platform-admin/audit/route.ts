import { NextResponse } from "next/server";
import { getAdminActor, recordAdminAccessDenied } from "@/lib/admin/auth";
import { getAdminAuditLog, firstParam } from "@/lib/admin/data";
import { hasAdminPermission } from "@/lib/admin/roles";

const NO_STORE = { "Cache-Control": "no-store" };

/** Admin-only, read-only audit projection. */
export async function GET(request: Request) {
  const actor = await getAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (!actor.mfaEnabled) {
    return NextResponse.json({ error: "mfa_required" }, { status: 403, headers: NO_STORE });
  }
  if (!hasAdminPermission(actor.role, "audit:read")) {
    await recordAdminAccessDenied(actor, "audit:read");
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }
  try {
    const url = new URL(request.url);
    const pageNumber = Number(firstParam(url.searchParams.getAll("page")) || "1");
    const data = await getAdminAuditLog({
      action: (firstParam(url.searchParams.getAll("action")) ?? "").slice(0, 80),
      page: Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : 1,
    });
    return NextResponse.json(data, { status: 200, headers: NO_STORE });
  } catch {
    console.error("Admin audit API failed");
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}

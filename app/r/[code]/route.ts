import { NextResponse } from "next/server";
import { resolveKredooCode } from "@/lib/referrals/kredoo";

export const dynamic = "force-dynamic";

/**
 * Referral entry point: remembers the code for 30 days and forwards to
 * registration. Unknown codes simply land on normal signup.
 */
export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const clean = code.trim().toUpperCase().slice(0, 16);
  const target = new URL("/register", request.url);

  const resolved = clean ? await resolveKredooCode(clean).catch(() => null) : null;
  if (resolved) {
    target.searchParams.set("ref", resolved.code);
  }

  const response = NextResponse.redirect(target);
  if (resolved) {
    response.cookies.set("kredoo_ref", resolved.code, {
      maxAge: 30 * 24 * 60 * 60,
      sameSite: "lax",
      httpOnly: false,
      path: "/",
    });
  }
  return response;
}

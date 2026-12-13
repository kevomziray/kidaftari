"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { requireActor } from "@/lib/tenant";

/** Signs a single device out of the current user's account. */
export async function revokeSessionAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const actor = await requireActor();
  const sessionId = String(formData.get("sessionId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) redirect("/settings?device=invalid");

  const current = await getSession();
  const target = await prisma.userSession.findFirst({
    where: { id: sessionId, revokedAt: null },
    select: { userId: true, user: { select: { businessId: true } } },
  });
  const isSelf = target?.userId === actor.user.id;
  const isOwnerOfShop =
    actor.membership.role === "OWNER" && target?.user.businessId === actor.business.id;
  if (!target || (!isSelf && !isOwnerOfShop)) redirect("/settings?device=invalid");

  await prisma.userSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  if (current?.id === sessionId) {
    await destroySession();
    redirect("/login?device=signed-out");
  }

  revalidatePath("/settings");
  redirect("/settings?device=revoked");
}

/** Signs every other device out, keeping the one in use. */
export async function revokeOtherSessionsAction(): Promise<void> {
  await assertSameOrigin();
  const actor = await requireActor();
  const current = await getSession();

  await prisma.userSession.updateMany({
    where: {
      userId: actor.user.id,
      revokedAt: null,
      ...(current ? { id: { not: current.id } } : {}),
    },
    data: { revokedAt: new Date() },
  });

  revalidatePath("/settings");
  redirect("/settings?device=others-signed-out");
}

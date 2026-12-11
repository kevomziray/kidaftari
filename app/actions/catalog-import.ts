"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";
import { assertSameOrigin } from "@/lib/csrf";
import { assertPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { requireActor } from "@/lib/tenant";

const isUuid = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

/**
 * Import catalogue items into this business at no price. Duplicates are skipped
 * by catalogue link and by name, so pressing the button twice is harmless.
 */
export async function importCatalogueItemsAction(formData: FormData) {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "manage_products");

  const ids = [...new Set(formData.getAll("catalogItemId").map(String).filter(isUuid))];
  if (!ids.length) redirect("/products?import=empty");

  const items = await prisma.catalogItem.findMany({
    where: { id: { in: ids }, active: true },
    select: { id: true, name: true, unit: true },
  });

  const [linked, named] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: actor.business.id, catalogItemId: { in: ids } },
      select: { catalogItemId: true },
    }),
    prisma.product.findMany({
      where: { businessId: actor.business.id, name: { in: items.map((item) => item.name) } },
      select: { name: true },
    }),
  ]);
  const takenIds = new Set(linked.flatMap((row) => (row.catalogItemId ? [row.catalogItemId] : [])));
  const takenNames = new Set(named.map((row) => row.name.toLowerCase()));

  const toCreate = items.filter(
    (item) => !takenIds.has(item.id) && !takenNames.has(item.name.toLowerCase()),
  );

  if (toCreate.length) {
    await prisma.$transaction(async (tx) => {
      await tx.product.createMany({
        data: toCreate.map((item) => ({
          businessId: actor.business.id,
          catalogItemId: item.id,
          name: item.name,
          unit: item.unit,
          unitPrice: null,
        })),
      });
      await writeAuditLog(
        {
          businessId: actor.business.id,
          actorId: actor.user.id,
          action: "PRODUCTS_IMPORTED",
          entityType: "Product",
          description: "Catalogue items imported; prices still to be set.",
          afterData: { imported: toCreate.map((item) => item.name) },
        },
        tx,
      );
    });
  }

  revalidatePath("/products");
  revalidatePath("/credits/new");
  const skipped = ids.length - toCreate.length;
  redirect(`/products?imported=${toCreate.length}&skipped=${skipped}`);
}

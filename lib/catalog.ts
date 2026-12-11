import "server-only";

import { prisma } from "@/lib/prisma";

/** Active catalogue items this business has not imported yet. */
export async function getAvailableCatalogItems(businessId: string) {
  const imported = await prisma.product.findMany({
    where: { businessId, catalogItemId: { not: null } },
    select: { catalogItemId: true },
  });
  const importedIds = imported.flatMap((row) => (row.catalogItemId ? [row.catalogItemId] : []));

  return prisma.catalogItem.findMany({
    where: {
      active: true,
      ...(importedIds.length ? { id: { notIn: importedIds } } : {}),
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 500,
  });
}

import "server-only";

import { prisma } from "@/lib/prisma";

export type ProductOption = {
  id: string;
  name: string;
  unit: string | null;
  unitPrice: number | null;
};

/** Active catalogue items offered when recording credit, cheapest to type. */
export async function getProductOptions(businessId: string): Promise<ProductOption[]> {
  return prisma.product.findMany({
    where: { businessId, active: true },
    select: { id: true, name: true, unit: true, unitPrice: true },
    orderBy: [{ name: "asc" }],
  });
}

/**
 * The items a shop sells over and over. Shown first in the picker so the common
 * sale needs one tap instead of a scroll through the whole catalogue.
 */
export async function getRecentProductIds(businessId: string, limit = 6): Promise<string[]> {
  const rows = await prisma.creditLineItem.findMany({
    where: { businessId, productId: { not: null } },
    select: { productId: true },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  const unique: string[] = [];
  for (const row of rows) {
    if (row.productId && !unique.includes(row.productId)) unique.push(row.productId);
    if (unique.length >= limit) break;
  }
  return unique;
}

/** Every product, including retired ones, for the management screen. */
export async function getProductList(businessId: string) {
  return prisma.product.findMany({
    where: { businessId },
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: { _count: { select: { lines: true } } },
  });
}

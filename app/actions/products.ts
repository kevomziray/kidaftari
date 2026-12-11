"use server";

import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { assertSameOrigin } from "@/lib/csrf";
import { assertPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { requireActor } from "@/lib/tenant";
import { invalidState, productSchema, type ActionState } from "@/lib/validation";

function productInput(formData: FormData) {
  return productSchema.safeParse({
    name: formData.get("name"),
    unit: formData.get("unit"),
    unitPrice: formData.get("unitPrice"),
  });
}

function isDuplicate(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export async function createProductAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "manage_products");
  const parsed = productInput(formData);
  if (!parsed.success) return invalidState(parsed.error);

  try {
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          businessId: actor.business.id,
          name: parsed.data.name,
          unit: parsed.data.unit || null,
          unitPrice: parsed.data.unitPrice,
        },
      });
      await writeAuditLog(
        {
          businessId: actor.business.id,
          actorId: actor.user.id,
          action: "PRODUCT_CREATED",
          entityType: "Product",
          entityId: product.id,
          description: "Catalogue item created.",
          afterData: { name: product.name, unitPrice: product.unitPrice },
        },
        tx,
      );
    });
  } catch (error) {
    if (isDuplicate(error)) {
      return { message: "You already have an item with this name." };
    }
    console.error("Product creation failed", error);
    return { message: "We could not save this item. Please try again." };
  }

  revalidatePath("/products");
  revalidatePath("/credits/new");
  return { success: true, message: "Item saved." };
}

export async function updateProductAction(formData: FormData) {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "manage_products");
  const productId = String(formData.get("productId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(productId)) redirect("/products?error=missing");
  const parsed = productInput(formData);
  if (!parsed.success) redirect("/products?error=invalid");

  let outcome = "updated";
  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.product.findFirst({
        where: { id: productId, businessId: actor.business.id },
      });
      if (!before) throw new Error("missing");
      const changed = await tx.product.updateMany({
        where: { id: productId, businessId: actor.business.id },
        data: {
          name: parsed.data.name,
          unit: parsed.data.unit || null,
          unitPrice: parsed.data.unitPrice,
        },
      });
      if (!changed.count) throw new Error("missing");
      await writeAuditLog(
        {
          businessId: actor.business.id,
          actorId: actor.user.id,
          action: "PRODUCT_UPDATED",
          entityType: "Product",
          entityId: productId,
          description: "Catalogue item updated.",
          beforeData: { name: before.name, unitPrice: before.unitPrice },
          afterData: { name: parsed.data.name, unitPrice: parsed.data.unitPrice },
        },
        tx,
      );
    });
  } catch (error) {
    if (isDuplicate(error)) outcome = "duplicate";
    else if (error instanceof Error && error.message === "missing") outcome = "missing";
    else {
      console.error("Product update failed", error);
      outcome = "failed";
    }
  }

  revalidatePath("/products");
  revalidatePath("/credits/new");
  redirect(`/products?${outcome}=1`);
}

export async function toggleProductAction(formData: FormData) {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "manage_products");
  const productId = String(formData.get("productId") ?? "");
  const activate = formData.get("activate") === "true";
  if (!/^[0-9a-f-]{36}$/i.test(productId)) redirect("/products?error=missing");

  try {
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id: productId, businessId: actor.business.id },
      });
      if (!product) throw new Error("missing");
      await tx.product.updateMany({
        where: { id: productId, businessId: actor.business.id },
        data: { active: activate },
      });
      await writeAuditLog(
        {
          businessId: actor.business.id,
          actorId: actor.user.id,
          action: activate ? "PRODUCT_ACTIVATED" : "PRODUCT_DEACTIVATED",
          entityType: "Product",
          entityId: productId,
          description: activate
            ? "Catalogue item returned to the picker."
            : "Catalogue item retired; credit history is unchanged.",
          beforeData: { active: product.active },
          afterData: { active: activate },
        },
        tx,
      );
    });
  } catch (error) {
    console.error("Product toggle failed", error);
    redirect("/products?error=failed");
  }

  revalidatePath("/products");
  revalidatePath("/credits/new");
  redirect(activate ? "/products?activated=1" : "/products?deactivated=1");
}

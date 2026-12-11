"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/lib/csrf";
import { requireAdmin, writePlatformAudit } from "@/lib/platform-auth";
import { prisma } from "@/lib/prisma";
import { catalogItemSchema, invalidState, type ActionState } from "@/lib/validation";

function parseForm(formData: FormData) {
  return catalogItemSchema.safeParse({
    name: formData.get("name"),
    nameSw: formData.get("nameSw") ?? "",
    aliases: formData.get("aliases") ?? "",
    unit: formData.get("unit"),
    category: formData.get("category"),
  });
}

function normalise(input: { aliases: string }) {
  return input.aliases
    .split(",")
    .map((alias) => alias.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12);
}

export async function createCatalogItemAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await assertSameOrigin();
  const session = await requireAdmin();
  const parsed = parseForm(formData);
  if (!parsed.success) return invalidState(parsed.error);

  try {
    const item = await prisma.catalogItem.create({
      data: {
        name: parsed.data.name,
        nameSw: parsed.data.nameSw || null,
        aliases: normalise({ aliases: parsed.data.aliases ?? "" }),
        unit: parsed.data.unit,
        category: parsed.data.category,
      },
      select: { id: true, name: true },
    });
    await writePlatformAudit({
      adminId: session.adminId,
      action: "CATALOG_ITEM_CREATED",
      entityType: "CatalogItem",
      entityId: item.id,
      description: "Catalogue item created.",
      metadata: { name: item.name, unit: parsed.data.unit },
    });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { message: "An item with that name already exists in the catalogue." };
    }
    console.error("Catalogue create failed", error);
    return { message: "We could not save this item. Please try again." };
  }

  revalidatePath("/admin/catalogue");
  revalidatePath("/products");
  return { success: true, message: "Catalogue item added." };
}

export async function updateCatalogItemAction(formData: FormData) {
  await assertSameOrigin();
  const session = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/catalogue?error=missing");
  const parsed = parseForm(formData);
  if (!parsed.success) redirect("/admin/catalogue?error=invalid");

  try {
    await prisma.catalogItem.update({
      where: { id },
      data: {
        name: parsed.data.name,
        nameSw: parsed.data.nameSw || null,
        aliases: normalise({ aliases: parsed.data.aliases ?? "" }),
        unit: parsed.data.unit,
        category: parsed.data.category,
      },
    });
    await writePlatformAudit({
      adminId: session.adminId,
      action: "CATALOG_ITEM_UPDATED",
      entityType: "CatalogItem",
      entityId: id,
      description: "Catalogue item updated.",
      metadata: { name: parsed.data.name, unit: parsed.data.unit },
    });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      redirect("/admin/catalogue?error=duplicate");
    }
    console.error("Catalogue update failed", error);
    redirect("/admin/catalogue?error=failed");
  }

  revalidatePath("/admin/catalogue");
  revalidatePath("/products");
  redirect("/admin/catalogue?updated=1");
}

export async function toggleCatalogItemAction(formData: FormData) {
  await assertSameOrigin();
  const session = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const activate = formData.get("activate") === "true";
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/catalogue?error=missing");

  try {
    await prisma.catalogItem.update({ where: { id }, data: { active: activate } });
    await writePlatformAudit({
      adminId: session.adminId,
      action: activate ? "CATALOG_ITEM_ACTIVATED" : "CATALOG_ITEM_DEACTIVATED",
      entityType: "CatalogItem",
      entityId: id,
      description: activate ? "Catalogue item restored." : "Catalogue item retired.",
    });
  } catch (error) {
    console.error("Catalogue toggle failed", error);
    redirect("/admin/catalogue?error=failed");
  }

  revalidatePath("/admin/catalogue");
  revalidatePath("/products");
  redirect(activate ? "/admin/catalogue?activated=1" : "/admin/catalogue?retired=1");
}

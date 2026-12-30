"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { getAdminActor, hasRecentAdminStepUp, recordAdminAccessDenied } from "@/lib/admin/auth";
import { adminRequestMeta, writeAdminAudit } from "@/lib/admin/audit";
import { hasAdminPermission } from "@/lib/admin/roles";
import { catalogItemSchema, invalidState, type ActionState } from "@/lib/validation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function withQuery(base: string, key: string, value: string) {
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}${key}=${value}`;
}

async function requireCatalogueOperator(returnPath: string) {
  const actor = await getAdminActor();
  if (!actor) redirect("/platform-admin/login");
  if (!actor.mfaEnabled) redirect("/platform-admin/mfa");
  if (!hasAdminPermission(actor.role, "catalogue:write")) {
    await recordAdminAccessDenied(actor, "catalogue:write");
    redirect(withQuery(returnPath, "error", "permission"));
  }
  if (!(await hasRecentAdminStepUp(actor))) redirect(withQuery(returnPath, "error", "stepup"));
  return actor;
}

async function auditCatalogue(
  actor: { id: string; email: string; role: string },
  action: string,
  input: { targetId?: string; after?: unknown },
) {
  const meta = await adminRequestMeta();
  await writeAdminAudit({
    actor,
    action,
    targetType: "catalog_item",
    targetId: input.targetId,
    after: input.after,
    ...meta,
  });
}
function parseCatalogForm(formData: FormData) {
  return catalogItemSchema.safeParse({
    name: formData.get("name"),
    nameSw: formData.get("nameSw") ?? "",
    aliases: formData.get("aliases") ?? "",
    unit: formData.get("unit"),
    category: formData.get("category"),
  });
}

function normaliseAliases(input: { aliases: string }) {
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
  const actor = await getAdminActor();
  if (!actor) return { message: "Your admin session has expired. Sign in again." };
  if (!actor.mfaEnabled) return { message: "Set up MFA before changing the catalogue." };
  if (!hasAdminPermission(actor.role, "catalogue:write")) {
    await recordAdminAccessDenied(actor, "catalogue:write");
    return { message: "Your role does not have permission to change the catalogue." };
  }
  if (!(await hasRecentAdminStepUp(actor))) {
    return { message: "Unlock changes in Admin settings before editing the catalogue." };
  }
  await assertSameOrigin();
  const parsed = parseCatalogForm(formData);
  if (!parsed.success) return invalidState(parsed.error);

  try {
    const item = await prisma.catalogItem.create({
      data: {
        name: parsed.data.name,
        nameSw: parsed.data.nameSw || null,
        aliases: normaliseAliases({ aliases: parsed.data.aliases ?? "" }),
        unit: parsed.data.unit,
        category: parsed.data.category,
      },
      select: { id: true, name: true },
    });
    await auditCatalogue(actor, "CATALOG_ITEM_CREATED", {
      targetId: item.id,
      after: { name: item.name, unit: parsed.data.unit },
    });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { message: "An item with that name already exists in the catalogue." };
    }
    console.error("Catalogue create failed");
    return { message: "We could not save this item. Please try again." };
  }
  revalidatePath("/platform-admin/catalogue");
  revalidatePath("/products");
  return { success: true, message: "Catalogue item added." };
}

export async function updateCatalogItemAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/catalogue";
  const actor = await requireCatalogueOperator(base);
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) redirect(withQuery(base, "error", "missing"));
  const parsed = parseCatalogForm(formData);
  if (!parsed.success) redirect(withQuery(base, "error", "invalid"));

  let destination = withQuery(base, "op", "updated");
  try {
    await prisma.catalogItem.update({
      where: { id },
      data: {
        name: parsed.data.name,
        nameSw: parsed.data.nameSw || null,
        aliases: normaliseAliases({ aliases: parsed.data.aliases ?? "" }),
        unit: parsed.data.unit,
        category: parsed.data.category,
      },
    });
    await auditCatalogue(actor, "CATALOG_ITEM_UPDATED", {
      targetId: id,
      after: { name: parsed.data.name, unit: parsed.data.unit },
    });
    revalidatePath(base);
    revalidatePath("/products");
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      destination = withQuery(base, "error", "duplicate");
    } else {
      console.error("Catalogue update failed");
      destination = withQuery(base, "error", "failed");
    }
  }
  redirect(destination);
}

export async function toggleCatalogItemAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/catalogue";
  const actor = await requireCatalogueOperator(base);
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) redirect(withQuery(base, "error", "missing"));
  const activate = formData.get("activate") === "true";

  let destination = withQuery(base, "op", activate ? "activated" : "retired");
  try {
    await prisma.catalogItem.update({ where: { id }, data: { active: activate } });
    await auditCatalogue(actor, activate ? "CATALOG_ITEM_ACTIVATED" : "CATALOG_ITEM_DEACTIVATED", {
      targetId: id,
    });
    revalidatePath(base);
    revalidatePath("/products");
  } catch {
    console.error("Catalogue toggle failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

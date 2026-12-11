import Link from "next/link";
import { toggleCatalogItemAction, updateCatalogItemAction } from "@/app/actions/catalog";
import { CatalogForm } from "@/components/admin/catalog-form";
import { FlashMessage } from "@/components/flash-message";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { ADMIN_UNITS } from "@/lib/validation";

export const dynamic = "force-dynamic";

const messages: Record<string, { tone: "success" | "info" | "warning"; text: string }> = {
  updated: { tone: "success", text: "Catalogue item updated." },
  activated: { tone: "success", text: "Item is available to shops again." },
  retired: { tone: "info", text: "Item retired. Existing shop items are unaffected." },
  duplicate: { tone: "warning", text: "Another catalogue item already uses that name." },
  invalid: { tone: "warning", text: "Check the name, unit and category." },
  missing: { tone: "warning", text: "That item was not found." },
  failed: { tone: "warning", text: "The change could not be saved. Try again." },
  error: { tone: "warning", text: "Something went wrong." },
};

export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const items = await prisma.catalogItem.findMany({
    where: query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" } },
            { nameSw: { contains: query, mode: "insensitive" } },
            { category: { contains: query, mode: "insensitive" } },
            { aliases: { has: query.toLowerCase() } },
          ],
        }
      : undefined,
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 300,
  });
  const flashKey = Object.keys(messages).find((key) => params[key]);
  const flash = flashKey ? messages[flashKey] : null;

  return (
    <>
      <PageHeader
        title="Catalogue"
        description="Names and units only. Shops import these and set their own prices."
        actions={
          <Link className="btn-secondary" href="/admin">
            Overview
          </Link>
        }
      />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}
      <div className="catalog-layout">
        <Card>
          <div className="card-heading">
            <h2>Add an item</h2>
          </div>
          <CatalogForm />
        </Card>
        <section aria-label="Catalogue items">
          <form className="search-form" style={{ marginBottom: "12px" }}>
            <input
              className="search-input"
              name="q"
              defaultValue={query}
              placeholder="Search name, Swahili name or category"
              aria-label="Search catalogue"
            />
            <button className="btn-secondary" type="submit">
              Search
            </button>
            {query ? (
              <Link className="text-button" href="/admin/catalogue">
                Clear
              </Link>
            ) : null}
          </form>
          {items.length ? (
            <div className="catalog-list">
              {items.map((item) => (
                <article className="catalog-row" key={item.id}>
                  <form action={updateCatalogItemAction} className="catalog-edit">
                    <input type="hidden" name="id" value={item.id} />
                    <input
                      name="name"
                      defaultValue={item.name}
                      aria-label="Name"
                      maxLength={120}
                      required
                    />
                    <input
                      name="nameSw"
                      defaultValue={item.nameSw ?? ""}
                      aria-label="Swahili name"
                      placeholder="Swahili"
                      maxLength={120}
                    />
                    <select name="unit" defaultValue={item.unit} aria-label="Unit">
                      {ADMIN_UNITS.map((unit) => (
                        <option value={unit} key={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                    <input
                      name="category"
                      defaultValue={item.category}
                      aria-label="Category"
                      maxLength={60}
                      required
                    />
                    <input
                      name="aliases"
                      defaultValue={item.aliases.join(", ")}
                      aria-label="Aliases"
                      placeholder="aliases"
                    />
                    <button className="btn-secondary" type="submit">
                      Save
                    </button>
                  </form>
                  <div className="catalog-meta">
                    <span className="table-secondary">
                      {item.unit} · {item.category} · {item.active ? "active" : "retired"}
                    </span>
                    <form action={toggleCatalogItemAction}>
                      <input type="hidden" name="id" value={item.id} />
                      <input type="hidden" name="activate" value={item.active ? "false" : "true"} />
                      <button className="text-button" type="submit">
                        {item.active ? "Retire" : "Restore"}
                      </button>
                    </form>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="row-subtitle">
              {query ? "No catalogue items match that search." : "No catalogue items yet."}
            </p>
          )}
        </section>
      </div>
    </>
  );
}

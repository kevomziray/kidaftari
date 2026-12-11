import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const [catalogue, activeCatalogue, shops, products, unpriced, admins, recent] = await Promise.all(
    [
      prisma.catalogItem.count(),
      prisma.catalogItem.count({ where: { active: true } }),
      prisma.business.count(),
      prisma.product.count(),
      prisma.product.count({ where: { unitPrice: null } }),
      prisma.platformAdmin.count(),
      prisma.platformAudit.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
    ],
  );

  const stats = [
    ["Catalogue items", `${activeCatalogue} active / ${catalogue}`],
    ["Shops", String(shops)],
    ["Shop items", `${products} (${unpriced} awaiting a price)`],
    ["Admins", String(admins)],
  ] as const;

  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Catalogue health and activity. Shop data stays inside each business."
      />
      <section className="report-grid">
        {stats.map(([label, value]) => (
          <article className="report-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </section>
      <div className="report-split">
        <Card>
          <div className="card-heading">
            <h2>Recent admin activity</h2>
            <Link href="/admin/catalogue">Catalogue</Link>
          </div>
          {recent.length ? (
            <div className="list-stack">
              {recent.map((entry) => (
                <div className="customer-row" key={entry.id}>
                  <span className="row-title">
                    {entry.action.replaceAll("_", " ").toLowerCase()}
                    <span className="row-subtitle">{entry.description ?? entry.entityId}</span>
                  </span>
                  <span className="row-subtitle">
                    {new Intl.DateTimeFormat("en-GB", {
                      dateStyle: "short",
                      timeStyle: "short",
                      timeZone: "Africa/Dar_es_Salaam",
                    }).format(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="row-subtitle">No admin activity yet.</p>
          )}
        </Card>
        <Card>
          <div className="card-heading">
            <h2>How it works</h2>
          </div>
          <p className="row-subtitle">
            You curate item names and units here. Prices are never set centrally: each shop imports
            the item and prices it for itself, and every credit keeps the price it was sold at.
          </p>
        </Card>
      </div>
    </>
  );
}

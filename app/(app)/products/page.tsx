import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { FlashMessage } from "@/components/flash-message";
import { PageHeader } from "@/components/page-header";
import { ProductForm } from "@/components/products/product-form";
import { Card } from "@/components/ui/card";
import { formatTzs } from "@/lib/formatters";
import { getProductList } from "@/lib/products";
import { requirePermission } from "@/lib/tenant";
import { toggleProductAction, updateProductAction } from "@/app/actions/products";

const messages: Record<string, { tone: "success" | "info" | "warning"; text: string }> = {
  updated: { tone: "success", text: "Item updated. Past credits keep their original prices." },
  activated: { tone: "success", text: "Item is available again when recording credit." },
  deactivated: { tone: "info", text: "Item retired. Credit history is unchanged." },
  missing: { tone: "warning", text: "That item was not found in this business." },
  duplicate: { tone: "warning", text: "Another item already uses that name." },
  invalid: { tone: "warning", text: "Check the item name and price." },
  failed: { tone: "warning", text: "We could not update that item. Please try again." },
  error: { tone: "warning", text: "Something went wrong. Please try again." },
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await requirePermission("manage_products");
  const params = await searchParams;
  const products = await getProductList(actor.business.id);
  const flashKey = Object.keys(messages).find((key) => params[key]);
  const flash = flashKey ? messages[flashKey] : null;

  return (
    <>
      <PageHeader
        title="Items"
        description="The things you sell on credit. Prices here only fill the form — each credit keeps the price it was sold at."
        actions={
          <Link className="btn-secondary" href="/credits/new">
            Record credit
          </Link>
        }
      />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}
      <div className="product-layout">
        <Card>
          <div className="card-heading">
            <h2>Add an item</h2>
          </div>
          <ProductForm />
        </Card>
        <section aria-label="Catalogue">
          {products.length ? (
            <div className="product-list">
              {products.map((product) => (
                <article className="product-row" key={product.id}>
                  <form action={updateProductAction} className="product-form">
                    <input type="hidden" name="productId" value={product.id} />
                    <input
                      name="name"
                      defaultValue={product.name}
                      aria-label={`Name for ${product.name}`}
                      maxLength={120}
                      required
                    />
                    <input
                      name="unit"
                      defaultValue={product.unit ?? ""}
                      aria-label={`Unit for ${product.name}`}
                      placeholder="unit"
                      maxLength={20}
                    />
                    <input
                      name="unitPrice"
                      type="number"
                      min="1"
                      step="1"
                      defaultValue={product.unitPrice}
                      aria-label={`Price for ${product.name}`}
                      required
                    />
                    <button className="btn-secondary" type="submit">
                      Save
                    </button>
                  </form>
                  <div className="product-meta">
                    <span className="table-secondary">
                      {formatTzs(product.unitPrice)}
                      {product.unit ? ` / ${product.unit}` : ""} · {product._count.lines} credit
                      {product._count.lines === 1 ? "" : "s"}
                    </span>
                    <form action={toggleProductAction}>
                      <input type="hidden" name="productId" value={product.id} />
                      <input
                        type="hidden"
                        name="activate"
                        value={product.active ? "false" : "true"}
                      />
                      <button
                        className={product.active ? "text-button" : "btn-secondary product-restore"}
                        type="submit"
                      >
                        {product.active ? "Retire" : "Restore"}
                      </button>
                    </form>
                    {product.active ? null : (
                      <span className="status-badge status-cancelled">Retired</span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No items yet"
              description="Add the products you sell on credit, then recording a credit becomes a matter of choosing items and quantities."
            />
          )}
        </section>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { StepUpForm } from "@/components/platform-admin/admin-forms";
import { CatalogForm } from "@/components/platform-admin/catalog-form";
import { hasRecentAdminStepUp, requireAdminPage } from "@/lib/admin/auth";
import { firstParam } from "@/lib/admin/data";
import { listAdminCatalogue } from "@/lib/admin/operations-data";
import { hasAdminPermission } from "@/lib/admin/roles";
import { ADMIN_UNITS } from "@/lib/validation";
import {
  toggleCatalogItemAction,
  updateCatalogItemAction,
} from "@/app/platform-admin/catalogue-actions";

export const metadata: Metadata = { title: "Catalogue" };

export default async function PlatformAdminCataloguePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireAdminPage("catalogue:read");
  if (!gate.allowed) return <AdminForbidden section="the catalogue" />;
  const params = await searchParams;
  const query = (firstParam(params.q) ?? "").trim();
  const items = await listAdminCatalogue(query);
  const actor = gate.actor;
  const canWrite = hasAdminPermission(actor.role, "catalogue:write");
  const stepUp = await hasRecentAdminStepUp(actor);
  const op = firstParam(params.op);
  const error = firstParam(params.error);
  const successMessages: Record<string, string> = {
    updated: "Catalogue item updated.",
    activated: "Item is available to shops again.",
    retired: "Item retired. Existing shop items are unaffected.",
  };
  const errorMessages: Record<string, string> = {
    duplicate: "Another catalogue item already uses that name.",
    invalid: "Check the name, unit and category.",
    missing: "That item was not found.",
    failed: "The change could not be saved. Try again.",
    stepup: "Confirm your admin password below to unlock changes before editing.",
    permission: "Your role does not have permission to change the catalogue.",
  };
  const flash = error ? errorMessages[error] : op ? successMessages[op] : null;
  const editable = canWrite && stepUp;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Catalogue</h1>
          <p>
            Names and units only. Shops import these and set their own prices. Catalogue changes are
            global and audited.
          </p>
        </div>
        <Link href="/platform-admin" className="pa-btn pa-btn-secondary">
          Overview
        </Link>
      </div>

      {flash ? (
        <p
          className={`pa-message ${error ? "pa-message-error" : "pa-message-success"}`}
          role={error ? "alert" : "status"}
        >
          {flash}
        </p>
      ) : null}

      {canWrite && !stepUp ? (
        <div className="pa-card">
          <h2>Catalogue changes are locked</h2>
          <p className="pa-card-sub">
            Confirm your admin password to unlock catalogue changes for 10 minutes.
          </p>
          <StepUpForm />
        </div>
      ) : null}

      {editable ? (
        <div className="pa-card">
          <h2>Add an item</h2>
          <CatalogForm />
        </div>
      ) : null}

      <div className="pa-card">
        <h2>Catalogue items</h2>
        <form className="pa-filters" method="get" style={{ marginBottom: 12 }}>
          <label className="pa-field" style={{ flex: "1 1 240px" }}>
            <span>Search</span>
            <input
              name="q"
              defaultValue={query}
              placeholder="Name, Swahili name, aliases or category"
              maxLength={120}
            />
          </label>
          <button type="submit" className="pa-btn pa-btn-primary">
            Search
          </button>
          {query ? (
            <Link href="/platform-admin/catalogue" className="pa-btn pa-btn-secondary">
              Clear
            </Link>
          ) : null}
        </form>

        {items.length ? (
          editable ? (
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
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Swahili</th>
                    <th>Unit</th>
                    <th>Category</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.name}</td>
                      <td>{item.nameSw ?? "—"}</td>
                      <td>{item.unit}</td>
                      <td>{item.category}</td>
                      <td>
                        <span className={`pa-badge pa-badge-${item.active ? "good" : "neutral"}`}>
                          {item.active ? "active" : "retired"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <p className="pa-empty">
            {query ? "No catalogue items match that search." : "No catalogue items yet."}
          </p>
        )}
        {canWrite && !stepUp ? (
          <p className="pa-muted" style={{ marginTop: 12 }}>
            Read-only until changes are unlocked.
          </p>
        ) : null}
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { SavedViewForm, DeleteSavedViewForm } from "@/components/platform-admin/admin-forms";
import { requireAdminPage } from "@/lib/admin/auth";
import {
  listBusinessDirectory,
  listSavedViews,
  parseBusinessDirectoryFilters,
} from "@/lib/admin/data";
import { formatAdminDate, planLabel } from "@/lib/admin/format";
import { hasAdminPermission } from "@/lib/admin/roles";

export const metadata: Metadata = { title: "Businesses" };

function directoryHref(
  filters: { q: string; plan: string; status: string; location: string },
  page: number,
) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.plan) params.set("plan", filters.plan);
  if (filters.status && filters.status !== "all") params.set("status", filters.status);
  if (filters.location) params.set("location", filters.location);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/platform-admin/businesses${query ? `?${query}` : ""}`;
}

function savedViewHref(query: unknown) {
  if (!query || typeof query !== "object") return "/platform-admin/businesses";
  const stored = query as Record<string, unknown>;
  const allowed: Array<[string, string]> = [];
  if (typeof stored.q === "string" && stored.q) allowed.push(["q", stored.q]);
  if (
    typeof stored.plan === "string" &&
    ["FREE", "STARTER", "PRO", "ENTERPRISE"].includes(stored.plan)
  ) {
    allowed.push(["plan", stored.plan]);
  }
  if (stored.status === "active" || stored.status === "inactive") {
    allowed.push(["status", stored.status]);
  }
  if (typeof stored.location === "string" && stored.location) {
    allowed.push(["location", stored.location]);
  }
  const params = new URLSearchParams(allowed);
  const queryString = params.toString();
  return `/platform-admin/businesses${queryString ? `?${queryString}` : ""}`;
}

export default async function PlatformAdminBusinessesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireAdminPage("businesses:read");
  if (!gate.allowed) return <AdminForbidden section="the business directory" />;
  const params = await searchParams;
  const filters = parseBusinessDirectoryFilters(params);
  const [directory, views] = await Promise.all([
    listBusinessDirectory(filters),
    listSavedViews(gate.actor.id),
  ]);
  const canSaveView = hasAdminPermission(gate.actor.role, "saved_views:write");

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Business directory</h1>
          <p>
            Business metadata, subscription summaries and aggregate counters only. Customer records,
            debts, balances, payment histories and SMS bodies are not exposed.
          </p>
        </div>
      </div>

      <form className="pa-filters" method="get">
        <label className="pa-field" style={{ flex: "1 1 220px" }}>
          <span>Search</span>
          <input
            name="q"
            defaultValue={filters.q}
            placeholder="Business, tenant ID, owner name/phone or email"
            maxLength={120}
          />
        </label>
        <label className="pa-field">
          <span>Plan</span>
          <select name="plan" defaultValue={filters.plan}>
            <option value="">All plans</option>
            <option value="FREE">Free</option>
            <option value="STARTER">Starter</option>
            <option value="PRO">Pro</option>
            <option value="ENTERPRISE">Enterprise</option>
          </select>
        </label>
        <label className="pa-field">
          <span>Status</span>
          <select name="status" defaultValue={filters.status}>
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label className="pa-field">
          <span>Location contains</span>
          <input name="location" defaultValue={filters.location} maxLength={120} />
        </label>
        <button type="submit" className="pa-btn pa-btn-primary">
          Apply filters
        </button>
        <Link href="/platform-admin/businesses" className="pa-btn pa-btn-secondary">
          Reset
        </Link>
      </form>

      {canSaveView ? (
        <div className="pa-card">
          <h2>Saved filters</h2>
          <p className="pa-card-sub">
            Saved views are private to your admin account. Filtering by free-text location is used
            because region is not a structured field.
          </p>
          <SavedViewForm filters={filters} />
          {views.length ? (
            <ul className="pa-note-list" style={{ marginTop: 12 }}>
              {views.map((view) => (
                <li className="pa-note" key={view.id}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <Link href={savedViewHref(view.query)}>{view.name}</Link>
                    <DeleteSavedViewForm viewId={view.id} />
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="pa-card">
        <h2>
          {directory.total} business{directory.total === 1 ? "" : "es"}
        </h2>
        <p className="pa-card-sub">
          Phone numbers are masked in this list. Open a business for authorized contact details and
          aggregate usage counters.
        </p>
        {directory.rows.length ? (
          <>
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Business</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Owner</th>
                    <th>Owner phone</th>
                    <th>Customers / users</th>
                    <th>SMS credits</th>
                    <th>Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {directory.rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link href={`/platform-admin/businesses/${row.id}`}>
                          {row.businessName}
                        </Link>
                        <div className="pa-mono pa-muted">{row.id}</div>
                      </td>
                      <td>{planLabel(row.plan)}</td>
                      <td>
                        <span className={`pa-badge pa-badge-${row.active ? "good" : "bad"}`}>
                          {row.active ? "active" : "inactive"}
                        </span>
                      </td>
                      <td>{row.ownerName ?? "—"}</td>
                      <td>{row.ownerPhoneMasked}</td>
                      <td>
                        {row.customerCount} / {row.userCount}
                      </td>
                      <td>{row.smsCredits}</td>
                      <td>{formatAdminDate(row.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pa-pagination">
              <span>
                Page {directory.page} of {directory.totalPages}
              </span>
              <div>
                {directory.page > 1 ? (
                  <Link
                    className="pa-btn pa-btn-secondary"
                    href={directoryHref(filters, directory.page - 1)}
                  >
                    Previous
                  </Link>
                ) : null}
                {directory.page < directory.totalPages ? (
                  <Link
                    className="pa-btn pa-btn-secondary"
                    href={directoryHref(filters, directory.page + 1)}
                  >
                    Next
                  </Link>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <p className="pa-empty">No businesses match these filters.</p>
        )}
      </div>

      <div className="pa-card">
        <h2>Directory limits</h2>
        <ul className="pa-gaps">
          <li>
            Region is free text in the business address; there is no structured region field to
            filter by.
          </li>
          <li>
            Activity filtering is limited to the active/inactive flag and registration date; there
            is no reliable last-activity timestamp on the business record.
          </li>
          <li>
            Branch/property records do not exist in KREDOO; only the business record is shown.
          </li>
        </ul>
      </div>
    </>
  );
}

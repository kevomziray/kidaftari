import Link from "next/link";

export function paginationHref(
  basePath: string,
  params: Record<string, string | undefined>,
  target: number,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  if (target > 1) search.set("page", String(target));
  const suffix = search.toString();
  return suffix ? `${basePath}?${suffix}` : basePath;
}

export function Pagination({
  page,
  pageCount,
  basePath,
  params = {},
}: {
  page: number;
  pageCount: number;
  basePath: string;
  params?: Record<string, string | undefined>;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      {page > 1 ? (
        <Link href={paginationHref(basePath, params, page - 1)}>← Previous</Link>
      ) : (
        <span className="pagination-disabled">← Previous</span>
      )}
      <span className="pagination-status">
        Page {page} of {pageCount}
      </span>
      {page < pageCount ? (
        <Link href={paginationHref(basePath, params, page + 1)}>Next →</Link>
      ) : (
        <span className="pagination-disabled">Next →</span>
      )}
    </nav>
  );
}

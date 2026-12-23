export function AdminForbidden({ section }: { section?: string }) {
  return (
    <div className="pa-card pa-forbidden">
      <h1>403 — Access denied</h1>
      <p>
        Your role does not have permission to view{section ? ` ${section}` : " this section"}. Ask a
        Platform Owner if you need access.
      </p>
    </div>
  );
}

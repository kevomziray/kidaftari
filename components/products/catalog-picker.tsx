"use client";

import { useMemo, useState } from "react";
import { importCatalogueItemsAction } from "@/app/actions/catalog-import";
import { FormSubmitButton } from "@/components/ui/form-submit-button";

type CatalogOption = {
  id: string;
  name: string;
  nameSw: string | null;
  aliases: string[];
  unit: string;
  category: string;
};

export function CatalogPicker({ items }: { items: CatalogOption[] }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) =>
      [item.name, item.nameSw ?? "", item.category, ...item.aliases]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [items, query]);

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );

  if (!items.length) {
    return (
      <p className="row-subtitle">
        Every catalogue item is already in your list. Check back later, or add a custom item below.
      </p>
    );
  }

  return (
    <form action={importCatalogueItemsAction} className="catalog-picker">
      <input
        className="search-input"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by name, Swahili name or category"
        aria-label="Search the catalogue"
      />
      <div className="catalog-picker-list">
        {visible.map((item) => (
          <label className="catalog-option" key={item.id}>
            <input
              type="checkbox"
              name="catalogItemId"
              value={item.id}
              checked={selected.includes(item.id)}
              onChange={() => toggle(item.id)}
            />
            <span className="catalog-option-name">
              {item.name}
              {item.nameSw ? <small>{item.nameSw}</small> : null}
            </span>
            <span className="catalog-option-meta">
              {item.unit} · {item.category}
            </span>
          </label>
        ))}
        {visible.length === 0 ? <p className="row-subtitle">Nothing matches “{query}”.</p> : null}
      </div>
      <div className="catalog-picker-actions">
        <FormSubmitButton pendingLabel="Adding…">
          {selected.length
            ? `Add ${selected.length} item${selected.length === 1 ? "" : "s"}`
            : "Add selected"}
        </FormSubmitButton>
        <span className="row-subtitle">Items arrive without a price; set it on your list.</span>
      </div>
    </form>
  );
}

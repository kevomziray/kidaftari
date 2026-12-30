"use client";

import { useActionState } from "react";
import { createCatalogItemAction } from "@/app/platform-admin/catalogue-actions";
import { ActionMessage, FieldError } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { ADMIN_UNITS, type ActionState } from "@/lib/validation";

const initialState: ActionState = {};

export function CatalogForm() {
  const [state, formAction] = useActionState(createCatalogItemAction, initialState);
  return (
    <form action={formAction} className="catalog-form">
      <ActionMessage state={state} />
      <div className="form-grid">
        <label className="field">
          <span>Name (English) *</span>
          <input name="name" maxLength={120} placeholder="Sugar" required />
          <FieldError state={state} name="name" />
        </label>
        <label className="field">
          <span>Name (Swahili)</span>
          <input name="nameSw" maxLength={120} placeholder="Sukari" />
          <FieldError state={state} name="nameSw" />
        </label>
      </div>
      <div className="form-grid">
        <label className="field">
          <span>Unit *</span>
          <select name="unit" defaultValue="pcs">
            {ADMIN_UNITS.map((unit) => (
              <option value={unit} key={unit}>
                {unit}
              </option>
            ))}
          </select>
          <FieldError state={state} name="unit" />
        </label>
        <label className="field">
          <span>Category *</span>
          <input
            name="category"
            maxLength={60}
            placeholder="Food"
            required
            list="catalog-categories"
          />
          <datalist id="catalog-categories">
            {["Food", "Household", "Building", "Farm", "Stationery", "Drinks"].map((category) => (
              <option value={category} key={category} />
            ))}
          </datalist>
          <FieldError state={state} name="category" />
        </label>
      </div>
      <label className="field">
        <span>Search aliases</span>
        <input name="aliases" maxLength={400} placeholder="sukari, shugari, sugar" />
        <span className="field-hint">
          Comma separated. Helps shopkeepers find the item by the name they use.
        </span>
      </label>
      <FormSubmitButton pendingLabel="Saving…">Add to catalogue</FormSubmitButton>
    </form>
  );
}

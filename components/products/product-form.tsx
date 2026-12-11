"use client";

import { useActionState } from "react";
import { createProductAction } from "@/app/actions/products";
import { ActionMessage, FieldError } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import type { ActionState } from "@/lib/validation";

const initialState: ActionState = {};

export function ProductForm() {
  const [state, formAction] = useActionState(createProductAction, initialState);
  return (
    <form action={formAction} className="product-create">
      <ActionMessage state={state} />
      <div className="form-grid">
        <label className="field">
          <span>Item name *</span>
          <input name="name" maxLength={120} placeholder="e.g. Sugar" required />
          <FieldError state={state} name="name" />
        </label>
        <label className="field">
          <span>Unit</span>
          <input name="unit" maxLength={20} placeholder="kg, pcs, litre" />
          <FieldError state={state} name="unit" />
        </label>
      </div>
      <label className="field">
        <span>Default price (TZS) *</span>
        <input
          name="unitPrice"
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          placeholder="e.g. 2000"
          required
        />
        <FieldError state={state} name="unitPrice" />
      </label>
      <FormSubmitButton pendingLabel="Saving…">Add item</FormSubmitButton>
    </form>
  );
}

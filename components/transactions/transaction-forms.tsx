"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { recordCreditAction, recordPaymentAction } from "@/app/actions/ledger";
import { ActionMessage, FieldError } from "@/components/ui/action-message";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { formatTzs } from "@/lib/formatters";
import type { ActionState } from "@/lib/validation";

type CustomerOption = { id: string; fullName: string; balanceTzs: number };
type ProductOption = { id: string; name: string; unit: string | null; unitPrice: number | null };
const initialState: ActionState = {};

function newKey() {
  return globalThis.crypto?.randomUUID?.() ?? `row-${Date.now()}-${Math.random()}`;
}

function useSubmissionId() {
  const [id, setId] = useState("");
  useEffect(() => setId(globalThis.crypto?.randomUUID?.() ?? ""), []);
  return id;
}

type LineRow = {
  key: string;
  productId: string;
  name: string;
  quantity: string;
  unitPrice: string;
};

function emptyRow(): LineRow {
  return { key: newKey(), productId: "", name: "", quantity: "1", unitPrice: "" };
}

function lineTotal(row: LineRow) {
  return (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0);
}

function CustomerSelect({
  customers,
  customerId,
  setCustomerId,
  state,
}: {
  customers: CustomerOption[];
  customerId: string;
  setCustomerId: (value: string) => void;
  state: ActionState;
}) {
  return (
    <label className="field">
      <span>Customer *</span>
      <select
        name="customerId"
        value={customerId}
        onChange={(event) => setCustomerId(event.target.value)}
        required
      >
        <option value="">Choose customer</option>
        {customers.map((customer) => (
          <option value={customer.id} key={customer.id}>
            {customer.fullName} Ã¢â‚¬â€ {formatTzs(customer.balanceTzs)}
          </option>
        ))}
      </select>
      <FieldError state={state} name="customerId" />
    </label>
  );
}

function ItemRows({
  products,
  rows,
  setRows,
}: {
  products: ProductOption[];
  rows: LineRow[];
  setRows: (rows: LineRow[]) => void;
}) {
  const byId = useMemo(() => new Map(products.map((item) => [item.id, item])), [products]);

  function update(key: string, patch: Partial<LineRow>) {
    setRows(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function chooseProduct(key: string, productId: string) {
    if (!productId) {
      update(key, { productId: "", name: "", unitPrice: "" });
      return;
    }
    const product = byId.get(productId);
    update(key, {
      productId,
      name: product?.name ?? "",
      unitPrice: product?.unitPrice != null ? String(product.unitPrice) : "",
    });
  }

  return (
    <div className="line-items">
      <div className="line-item line-item-head" aria-hidden="true">
        <span>Item</span>
        <span>Qty</span>
        <span>Unit price</span>
        <span className="line-item-total">Total</span>
        <span />
      </div>
      {rows.map((row) => {
        const custom = !row.productId;
        return (
          <div className="line-item" key={row.key}>
            <div className="line-item-item">
              <select
                value={row.productId}
                onChange={(event) => chooseProduct(row.key, event.target.value)}
                aria-label="Item"
              >
                <option value="">Custom itemÃ¢â‚¬Â¦</option>
                {products.map((product) => (
                  <option value={product.id} key={product.id}>
                    {product.name}
                    {product.unit ? ` (${product.unit})` : ""}
                  </option>
                ))}
              </select>
              {custom ? (
                <input
                  value={row.name}
                  onChange={(event) => update(row.key, { name: event.target.value })}
                  placeholder="Item name"
                  aria-label="Custom item name"
                  maxLength={120}
                />
              ) : null}
            </div>
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={row.quantity}
              onChange={(event) => update(row.key, { quantity: event.target.value })}
              aria-label="Quantity"
            />
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={row.unitPrice}
              onChange={(event) => update(row.key, { unitPrice: event.target.value })}
              placeholder="0"
              aria-label="Unit price"
            />
            <span className="line-item-total">{formatTzs(lineTotal(row))}</span>
            <button
              type="button"
              className="line-item-remove"
              onClick={() =>
                setRows(
                  rows.length > 1 ? rows.filter((item) => item.key !== row.key) : [emptyRow()],
                )
              }
              aria-label="Remove item"
            >
              Ãƒâ€”
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="btn-secondary line-add"
        onClick={() => setRows([...rows, emptyRow()])}
      >
        + Add item
      </button>
    </div>
  );
}

export function CreditForm({
  customers,
  initialCustomerId,
  defaultDueDate,
  products,
  recentProductIds,
}: {
  customers: CustomerOption[];
  initialCustomerId: string;
  defaultDueDate: string;
  products: ProductOption[];
  recentProductIds: string[];
}) {
  const [state, formAction] = useActionState(recordCreditAction, initialState);
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [amount, setAmount] = useState("");
  const [rows, setRows] = useState<LineRow[]>([emptyRow()]);
  const id = useSubmissionId();
  const itemised = products.length > 0;

  const orderedProducts = useMemo(() => {
    const rank = new Map(recentProductIds.map((productId, index) => [productId, index]));
    return [...products].sort((left, right) => {
      const leftRank = rank.get(left.id) ?? Number.MAX_SAFE_INTEGER;
      const rightRank = rank.get(right.id) ?? Number.MAX_SAFE_INTEGER;
      if (leftRank !== rightRank) return leftRank - rightRank;
      return left.name.localeCompare(right.name);
    });
  }, [products, recentProductIds]);

  const selected = useMemo(
    () => customers.find((customer) => customer.id === customerId),
    [customers, customerId],
  );

  const total = itemised ? rows.reduce((sum, row) => sum + lineTotal(row), 0) : Number(amount) || 0;
  const newBalance = (selected?.balanceTzs ?? 0) + total;

  const payload = JSON.stringify(
    rows
      .filter((row) => row.name.trim() && lineTotal(row) > 0)
      .map((row) => ({
        productId: row.productId || null,
        name: row.name.trim(),
        quantity: Number(row.quantity) || 0,
        unitPriceTzs: Number(row.unitPrice) || 0,
      })),
  );

  return (
    <form action={formAction} className="form-card">
      <ActionMessage state={state} />
      <CustomerSelect
        customers={customers}
        customerId={customerId}
        setCustomerId={setCustomerId}
        state={state}
      />
      {itemised ? (
        <>
          <ItemRows products={orderedProducts} rows={rows} setRows={setRows} />
          <input type="hidden" name="items" value={payload} />
        </>
      ) : (
        <div className="form-grid">
          <label className="field">
            <span>Credit amount (TZS) *</span>
            <input
              name="amountTzs"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="e.g. 25000"
              required
            />
            <FieldError state={state} name="amountTzs" />
          </label>
        </div>
      )}
      <div className="form-grid">
        <label className="field">
          <span>Due date *</span>
          <input name="dueDate" type="date" defaultValue={defaultDueDate} required />
          <FieldError state={state} name="dueDate" />
        </label>
        <label className="field">
          <span>Note</span>
          <input name="description" maxLength={1000} placeholder="Optional note" />
          <FieldError state={state} name="description" />
        </label>
      </div>
      <div className="balance-preview">
        <span>Credit total: {formatTzs(total)}</span>
        <strong>New balance: {formatTzs(newBalance)}</strong>
      </div>
      <input type="hidden" name="submissionId" value={id} />
      <p className="notice">
        {itemised ? (
          "Prices are saved with the credit, so changing an item later never rewrites this record."
        ) : (
          <>
            Add catalogue items on the{" "}
            <Link href="/products" className="notice-link">
              Items page
            </Link>{" "}
            to record credit by item instead of a single amount.
          </>
        )}
      </p>
      <div className="form-actions">
        <FormSubmitButton pendingLabel="Recording creditÃ¢â‚¬Â¦">Record credit</FormSubmitButton>
      </div>
    </form>
  );
}

export function PaymentForm({
  customers,
  initialCustomerId,
  today,
}: {
  customers: CustomerOption[];
  initialCustomerId: string;
  today: string;
}) {
  const [state, formAction] = useActionState(recordPaymentAction, initialState);
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [amount, setAmount] = useState("");
  const id = useSubmissionId();
  const selected = useMemo(
    () => customers.find((customer) => customer.id === customerId),
    [customers, customerId],
  );
  const outstanding = selected?.balanceTzs ?? 0;
  const entered = Number(amount) || 0;
  const remaining = outstanding - entered;
  return (
    <form action={formAction} className="form-card">
      <ActionMessage state={state} />
      <CustomerSelect
        customers={customers}
        customerId={customerId}
        setCustomerId={setCustomerId}
        state={state}
      />
      <div className="form-grid">
        <label className="field">
          <span>Payment amount (TZS) *</span>
          <input
            name="amountTzs"
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="e.g. 25000"
            required
          />
          <FieldError state={state} name="amountTzs" />
        </label>
        <label className="field">
          <span>Date received *</span>
          <input name="occurredAt" type="date" defaultValue={today} required />
          <FieldError state={state} name="occurredAt" />
        </label>
      </div>
      <div className="balance-preview">
        <span>Current balance: {formatTzs(outstanding)}</span>
        <strong className={remaining < 0 ? "preview-negative" : ""}>
          Balance after payment: {formatTzs(remaining)}
        </strong>
      </div>
      {remaining < 0 ? (
        <p className="field-error">Payments cannot be greater than the outstanding balance.</p>
      ) : null}
      <div className="form-grid">
        <label className="field">
          <span>How did they pay?</span>
          <select name="paymentMethod" defaultValue="CASH">
            <option value="CASH">Cash</option>
            <option value="MOBILE_MONEY">Mobile money</option>
            <option value="BANK">Bank</option>
            <option value="OTHER">Other</option>
          </select>
          <FieldError state={state} name="paymentMethod" />
        </label>
        <label className="field">
          <span>Reference</span>
          <input
            name="paymentReference"
            maxLength={120}
            placeholder="e.g. M-Pesa code (optional)"
          />
          <FieldError state={state} name="paymentReference" />
        </label>
      </div>
      <label className="field">
        <span>Note</span>
        <textarea name="description" maxLength={1000} placeholder="Optional note" />
        <FieldError state={state} name="description" />
      </label>
      <input type="hidden" name="submissionId" value={id} />
      <p className="notice">
        When a valid mobile number exists, UZAUZA queues a payment confirmation SMS automatically.
      </p>
      <div className="form-actions">
        <FormSubmitButton pendingLabel="Recording paymentÃ¢â‚¬Â¦">Record payment</FormSubmitButton>
      </div>
    </form>
  );
}

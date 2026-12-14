"use client";

import { useState } from "react";
import { startSubscriptionAction, startTopupAction } from "@/app/actions/billing";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { formatTzs } from "@/lib/formatters";

type PlanOption = {
  id: string;
  name: string;
  priceTzs: number;
  priceAnnualTzs: number;
  summary: string;
};
type Topup = { credits: number; amountTzs: number };

export function BillingActions({
  plans,
  topups,
  currentPlan,
  defaultPhone = "",
  providerLabel,
}: {
  plans: PlanOption[];
  topups: readonly Topup[];
  currentPlan: string;
  defaultPhone?: string;
  providerLabel?: string;
}) {
  const [phone, setPhone] = useState(defaultPhone);
  const [cycle, setCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  return (
    <div className="billing-actions">
      <div className="billing-cycle" role="group" aria-label="Billing period">
        <button
          type="button"
          className={cycle === "MONTHLY" ? "filter-pill active" : "filter-pill"}
          onClick={() => setCycle("MONTHLY")}
        >
          Pay monthly
        </button>
        <button
          type="button"
          className={cycle === "ANNUAL" ? "filter-pill active" : "filter-pill"}
          onClick={() => setCycle("ANNUAL")}
        >
          Pay yearly · save 17%
        </button>
      </div>

      <label className="field">
        <span>Payment phone number</span>
        <input
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="e.g. 0745 114 431"
          inputMode="tel"
          maxLength={20}
        />
        <span className="field-hint">
          The number that pays. You will get a prompt on your phone to approve.
          {providerLabel ? ` Payments run through ${providerLabel}.` : ""}
        </span>
      </label>

      <div className="billing-grid">
        {plans.map((plan) => (
          <article className="billing-card" key={plan.id}>
            <h3>{plan.name}</h3>
            <strong>
              {formatTzs(plan.priceTzs)}
              <small>/month</small>
            </strong>
            <p>{plan.summary}</p>
            {plan.id === currentPlan ? (
              <span className="status-badge status-active">Current plan</span>
            ) : (
              <form action={startSubscriptionAction}>
                <input type="hidden" name="plan" value={plan.id} />
                <input type="hidden" name="phone" value={phone} />
                <input type="hidden" name="cycle" value={cycle} />
                <FormSubmitButton pendingLabel="Starting…">Choose {plan.name}</FormSubmitButton>
              </form>
            )}
          </article>
        ))}
      </div>

      <div className="billing-grid">
        {topups.map((topup) => (
          <article className="billing-card" key={topup.credits}>
            <h3>{topup.credits} SMS</h3>
            <strong>{formatTzs(topup.amountTzs)}</strong>
            <p>One credit sends one reminder or confirmation.</p>
            <form action={startTopupAction}>
              <input type="hidden" name="credits" value={topup.credits} />
              <input type="hidden" name="phone" value={phone} />
              <FormSubmitButton pendingLabel="Starting…">Buy {topup.credits}</FormSubmitButton>
            </form>
          </article>
        ))}
      </div>
    </div>
  );
}

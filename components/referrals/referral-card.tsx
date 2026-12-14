"use client";

import { useState } from "react";

export function ReferralCard({
  link,
  code,
  joined,
  qualified,
  rewarded,
  creditedUnits,
}: {
  link: string;
  code: string;
  joined: number;
  qualified: number;
  rewarded: number;
  creditedUnits: number;
}) {
  const [copied, setCopied] = useState(false);

  const message = `Karibu KREDOO — daftari la deni la kidijitali kwa maduka. Jiunge kupitia link yangu: ${link}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(message)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy your link", link);
    }
  }

  return (
    <section className="referral-card" aria-label="Referral link">
      <div>
        <strong>Share KREDOO, earn SMS</strong>
        <span>
          A shop that joins with your link gets 50 SMS credits. When it makes its first payment,
          you both earn more — 100 for you.
        </span>
        <code className="referral-link">{link}</code>
        <span className="row-subtitle">
          {joined} joined · {qualified} qualifying · {rewarded} rewarded · {creditedUnits} SMS
          earned
        </span>
      </div>
      <div className="referral-actions">
        <button className="btn-secondary" type="button" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </button>
        <a className="btn-primary" href={whatsapp} target="_blank" rel="noreferrer">
          Share on WhatsApp
        </a>
        <span className="row-subtitle">Code: {code}</span>
      </div>
    </section>
  );
}

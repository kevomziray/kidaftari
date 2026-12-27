"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PLANS } from "@/lib/plans";
import { BrandWordmark } from "@/components/brand";
import { planFeatureLines } from "@/lib/pricing-lines";
import { planParamValue } from "@/lib/plan-param";
import { PUBLIC_LOCALE_COOKIE, type PublicLocale } from "@/lib/public-copy";

type Lang = PublicLocale;

const copy = {
  sw: {
    nav: { pricing: "Bei", signIn: "Ingia", start: "Anza Bure" },
    hero: {
      eyebrow: "DAFTARI LA DENI LA KIDIJITALI",
      before: "Je! Kuna wateja",
      highlight: "UNAOWADAI",
      after: "?",
      description:
        "Fanya biashara, jaza deni, fuatilia malipo la deni na kuwakumbusha wateja kwa SMS/e-mail kiotomatiki.",
      primary: "Ndio",
      secondary: "Ona Inavyofanya Kazi",
      note: "Rahisi kwa kila duka. Imeundwa kwa Tanzania.",
    },
    visual: {
      date: "Leo",
      label: "Wateja wanakudai",
      sub: "wateja 12 wenye deni",
      actions: ["+ Ongeza mteja", "+ Andika deni", "+ Rekodi malipo"],
      rows: [
        { name: "Neema Juma", note: "Inadaiwa leo", amount: "TZS 85,000" },
        { name: "Safari Stores", note: "Imechelewa", amount: "TZS 240,000" },
        { name: "Juma K.", note: "Inakaribia", amount: "TZS 35,000" },
      ],
    },
    trust: [
      "Bila maneno ya uhasibu",
      "Imeundwa kwa simu",
      "Kiasi kwa TZS",
      "Kwa ajili ya Tanzania",
    ],
    steps: {
      eyebrow: "INAVYOFANYA KAZI",
      title: "Hatua tano rahisi. Bila uhasibu mgumu.",
      intro: "Kuanzia deni la kwanza hadi malipo ya mwisho, KREDOO huweka mambo muhimu wazi.",
      items: [
        {
          title: "Ongeza Mteja",
          text: "Hifadhi jina na namba ya simu ya mteja kwa sekunde chache.",
        },
        { title: "Andika Deni", text: "Andika alichokichukua na tarehe ya kulipa." },
        { title: "Fuatilia Salio", text: "Ona kila wakati kiasi kamili anachodaiwa kila mteja." },
        {
          title: "Tuma Kikumbusho Kiotomatiki",
          text: "Wakumbushe wateja kwa heshima salio linapofika.",
        },
        { title: "Rekodi Malipo", text: "Rekodi malipo na salio libaki sahihi." },
      ],
    },
    pricing: {
      eyebrow: "BEI",
      title: "Anza bure. Panda daraja duka lako linapokua.",
      intro:
        "Kila mpango unajumuisha daftari la deni, vikumbusho vya kiotomatiki na ripoti za uwasilishaji. Hakuna ada ya kuanzisha, hakuna kamisheni kwa mauzo yako.",
      customers: (limit: number | null) =>
        limit === null ? "Wateja bila kikomo" : `Wateja hadi ${limit}`,
      users: (limit: number) => `Watumiaji hadi ${limit}`,
      sms: (count: number) =>
        count === 0 ? "SMS 5 za majaribio mwanzoni" : `SMS ${count} kwa mwezi`,
      featureOne: "Daftari la deni lenye vitu na bei",
      featureTwo: "Vikumbusho vya kiotomatiki na ripoti",
      ctaFree: "Anza bure",
      ctaPlan: (name: string) => `Chagua ${name}`,
      annual: (price: string) => `au ${price} kwa mwaka — miezi miwili bure`,
      note: "Kila SMS (vikumbusho na risiti) inatumia kredit moja ya SMS. SMS za ziada: TZS 25 kila moja, zinauzwa kwa pakiti za 100 au 500. Bei zote kwa TZS. Bei zako na kumbukumbu za wateja hazionekani kwa biashara nyingine.",
    },
    cta: {
      eyebrow: "TAYARI UKO TAYARI?",
      title: "Jua anayedaiwa na wewe, na kiasi gani.",
      body: "Anza daftari lako la deni la kidijitali leo.",
      button: "Anza Bure",
    },
    footer: { tagline: "Daftari Lako la Deni la Kidijitali" },
    switchLabel: "English",
    switchAria: "Badilisha lugha kuwa Kiingereza",
  },
  en: {
    nav: { pricing: "Pricing", signIn: "Sign in", start: "Start Free" },
    hero: {
      eyebrow: "YOUR DIGITAL CREDIT NOTEBOOK",
      before: "Do you have CUSTOMERS that",
      highlight: "OWES",
      after: " you money?",
      description:
        "Do business, record credit, track repayments and automatically remind customers by SMS/email.",
      primary: "Yes",
      secondary: "See How It Works",
      note: "Simple enough for every shop. Built for Tanzania.",
    },
    visual: {
      date: "Today",
      label: "Customers owe you",
      sub: "12 customers with active credit",
      actions: ["+ Add customer", "+ Record credit", "+ Record payment"],
      rows: [
        { name: "Neema Juma", note: "Due today", amount: "TZS 85,000" },
        { name: "Safari Stores", note: "Overdue", amount: "TZS 240,000" },
        { name: "Juma K.", note: "Due soon", amount: "TZS 35,000" },
      ],
    },
    trust: ["No accounting jargon", "Made for mobile", "Amounts in TZS", "Designed for Tanzania"],
    steps: {
      eyebrow: "HOW IT WORKS",
      title: "Five simple steps. No complicated bookkeeping.",
      intro:
        "From the first credit sale to the final payment, KREDOO keeps the important things clear.",
      items: [
        { title: "Add Customer", text: "Save a customer name and mobile number in seconds." },
        { title: "Record Credit", text: "Write down what they took and when it is due." },
        { title: "Track Balance", text: "Always see the exact amount each customer owes." },
        {
          title: "Send Automatic Reminder",
          text: "Remind customers politely when a balance is due.",
        },
        { title: "Record Payment", text: "Record payment and keep the balance up to date." },
      ],
    },
    pricing: {
      eyebrow: "PRICING",
      title: "Start free. Upgrade when your shop grows.",
      intro:
        "Every plan includes the itemised credit notebook, automatic reminders and delivery reports. No setup fee, no commission on your sales.",
      customers: (limit: number | null) =>
        limit === null ? "Unlimited customers" : `Up to ${limit} customers`,
      users: (limit: number) => `Up to ${limit} users`,
      sms: (count: number) =>
        count === 0 ? "5 trial SMS to start" : `${count} SMS included each month`,
      featureOne: "Itemised credit with prices",
      featureTwo: "Automatic reminders and delivery reports",
      ctaFree: "Start free",
      ctaPlan: (name: string) => `Choose ${name}`,
      annual: (price: string) => `or ${price} a year — two months free`,
      note: "Every SMS (reminders and receipts) uses one SMS credit. Extra SMS: TZS 25 each, sold in bundles of 100 or 500. Prices in TZS. Your prices and customer records are never visible to any other business.",
    },
    cta: {
      eyebrow: "READY WHEN YOU ARE",
      title: "Know who owes you, and how much.",
      body: "Start your digital credit notebook today.",
      button: "Start Free",
    },
    footer: { tagline: "Your Digital Credit Notebook" },
    switchLabel: "Kiswahili",
    switchAria: "Badilisha lugha kuwa Kiswahili",
  },
} as const;

const STORAGE_KEY = "kredoo_landing_lang";

function tzs(value: number) {
  return `TZS ${value.toLocaleString("en-TZ")}`;
}

export function LandingPage({ initialLang }: { initialLang: Lang }) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = copy[lang];

  // One-time migration of the old localStorage-only preference into the cookie
  // the server reads, so later visits and auth pages stay in step.
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    const hasCookie = document.cookie
      .split("; ")
      .some((entry) => entry.startsWith(`${PUBLIC_LOCALE_COOKIE}=`));
    if (!hasCookie && (saved === "en" || saved === "sw") && saved !== lang) {
      setLang(saved);
      document.documentElement.lang = saved;
      document.cookie = `${PUBLIC_LOCALE_COOKIE}=${saved}; path=/; max-age=31536000; samesite=lax`;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchLanguage() {
    const next: Lang = lang === "sw" ? "en" : "sw";
    setLang(next);
    document.documentElement.lang = next;
    window.localStorage.setItem(STORAGE_KEY, next);
    document.cookie = `${PUBLIC_LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }

  return (
    <main className="landing-page">
      <nav className="landing-nav" aria-label="Primary navigation">
        <Link href="/" className="landing-brand" aria-label="KREDOO">
          <BrandWordmark />
        </Link>
        <div className="landing-nav-actions">
          <button
            type="button"
            className="landing-lang"
            onClick={switchLanguage}
            aria-label={t.switchAria}
          >
            {t.switchLabel}
          </button>
          <Link className="landing-login" href="#pricing">
            {t.nav.pricing}
          </Link>
          <Link className="landing-login" href="/login" prefetch={false}>
            {t.nav.signIn}
          </Link>
          <Link className="btn-primary" href="/register" prefetch={false}>
            {t.nav.start}
          </Link>
        </div>
      </nav>

      <section className="landing-hero">
        <div className="hero-copy">
          <p className="eyebrow">{t.hero.eyebrow}</p>
          <h1>
            {t.hero.before} <span className="hero-brand">{t.hero.highlight}</span>
            {t.hero.after}
          </h1>
          <p className="hero-description">{t.hero.description}</p>
          <div className="hero-actions">
            <Link className="btn-primary hero-primary" href="/register" prefetch={false}>
              {t.hero.primary} <span aria-hidden="true">→</span>
            </Link>
            <Link className="btn-secondary hero-secondary" href="#how-it-works">
              {t.hero.secondary}
            </Link>
          </div>
          <p className="hero-note">{t.hero.note}</p>
        </div>
        <div className="hero-visual" aria-label="KREDOO dashboard example">
          <div className="visual-top">
            <span className="visual-brand">
              <i>K</i> KREDOO
            </span>
            <span className="visual-date">{t.visual.date}</span>
          </div>
          <div className="visual-balance">
            <span>{t.visual.label}</span>
            <strong>TZS 1,245,000</strong>
            <small>{t.visual.sub}</small>
          </div>
          <div className="visual-actions">
            {t.visual.actions.map((action) => (
              <span key={action}>{action}</span>
            ))}
          </div>
          <div className="visual-list">
            {t.visual.rows.map((row) => (
              <div key={row.name}>
                <b>{row.name}</b>
                <small>{row.note}</small>
                <strong>{row.amount}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-trust">
        {t.trust.map((item) => (
          <span key={item}>{item}</span>
        ))}
      </section>

      <section className="steps-section" id="how-it-works">
        <div className="section-intro">
          <p className="eyebrow">{t.steps.eyebrow}</p>
          <h2>{t.steps.title}</h2>
          <p>{t.steps.intro}</p>
        </div>
        <ol className="steps-grid">
          {t.steps.items.map((step, index) => (
            <li key={step.title}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="pricing-section" id="pricing">
        <div className="section-intro">
          <p className="eyebrow">{t.pricing.eyebrow}</p>
          <h2>{t.pricing.title}</h2>
          <p>{t.pricing.intro}</p>
        </div>
        <div className="pricing-grid">
          {Object.values(PLANS).map((plan) => (
            <article
              className={plan.id === "STARTER" ? "pricing-card pricing-featured" : "pricing-card"}
              key={plan.id}
            >
              <h3>{plan.name}</h3>
              <strong>
                {plan.priceTzs === 0 ? (lang === "sw" ? "Bure" : "Free") : tzs(plan.priceTzs)}
                {plan.priceTzs === 0 ? null : <small>{lang === "sw" ? "/mwezi" : "/month"}</small>}
              </strong>
              {plan.priceAnnualTzs ? (
                <p className="pricing-annual">{t.pricing.annual(tzs(plan.priceAnnualTzs))}</p>
              ) : null}
              <ul>
                {planFeatureLines(t, plan.id).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <Link
                className={plan.id === "STARTER" ? "btn-primary" : "btn-secondary"}
                href={`/register?plan=${planParamValue(plan.id)}`}
                prefetch={false}
              >
                {plan.priceTzs === 0 ? t.pricing.ctaFree : t.pricing.ctaPlan(plan.name)}
              </Link>
            </article>
          ))}
        </div>
        <p className="pricing-note">{t.pricing.note}</p>
      </section>

      <section className="landing-cta">
        <div>
          <p className="eyebrow">{t.cta.eyebrow}</p>
          <h2>{t.cta.title}</h2>
          <p>{t.cta.body}</p>
        </div>
        <Link className="btn-primary" href="/register" prefetch={false}>
          {t.cta.button} <span aria-hidden="true">→</span>
        </Link>
      </section>

      <footer className="landing-footer">
        <Link href="/" className="landing-brand" aria-label="KREDOO">
          <BrandWordmark />
        </Link>
        <p>{t.footer.tagline}</p>
        <span>© {new Date().getFullYear()} KREDOO</span>
      </footer>
    </main>
  );
}

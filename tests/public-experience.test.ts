import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) => (jar.has(key) ? { value: jar.get(key) } : undefined),
  }),
}));

import {
  AUTH_COPY,
  PUBLIC_LOCALE_COOKIE,
  localizeFieldErrors,
  otherLocale,
  resolvePublicLocale,
  translateValidationMessage,
} from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";
import { parsePlanParam, planParamValue } from "@/lib/plan-param";
import { installGuidance, isIosUserAgent, isStandaloneDisplay } from "@/lib/pwa";
import { planFeatureLines } from "@/lib/pricing-lines";
import { isTanzanianMobileInput, normalizeTanzanianPhone } from "@/lib/phone";
import { registerSchema, resolveRegistrationContact } from "@/lib/auth-validation";

function source(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("public locale", () => {
  it("defaults to Swahili and honours an English cookie", async () => {
    expect(resolvePublicLocale(undefined)).toBe("sw");
    expect(resolvePublicLocale("")).toBe("sw");
    expect(resolvePublicLocale("fr")).toBe("sw");
    expect(resolvePublicLocale("EN")).toBe("en");
    expect(PUBLIC_LOCALE_COOKIE).toBe("kredoo_lang");
    expect(otherLocale("sw")).toBe("en");
    expect(otherLocale("en")).toBe("sw");

    jar.clear();
    expect(await getPublicLocale()).toBe("sw");
    jar.set(PUBLIC_LOCALE_COOKIE, "en");
    expect(await getPublicLocale()).toBe("en");
  });

  it("translates shared validation messages for Swahili", () => {
    expect(translateValidationMessage("sw", "Enter your phone number.")).toContain("namba");
    expect(translateValidationMessage("en", "Enter your phone number.")).toBe(
      "Enter your phone number.",
    );
    const localized = localizeFieldErrors("sw", {
      phone: ["Enter your phone number."],
      unknown: ["Some untranslated text"],
    });
    expect(localized.phone?.[0]).toContain("namba");
    expect(localized.unknown?.[0]).toBe("Some untranslated text");
  });

  it("has complete auth copy in both languages", () => {
    for (const locale of ["sw", "en"] as const) {
      const copy = AUTH_COPY[locale];
      expect(copy.login.heading.length).toBeGreaterThan(0);
      expect(copy.register.phoneLabel.length).toBeGreaterThan(0);
      expect(copy.register.planChosen("Starter")).toContain("Starter");
      expect(copy.forgot.heading.length).toBeGreaterThan(0);
      expect(copy.reset.heading.length).toBeGreaterThan(0);
      expect(copy.messages.incorrectCredentials.length).toBeGreaterThan(0);
    }
  });
});

describe("registration phone handling", () => {
  it("accepts the common Tanzanian formats", () => {
    expect(normalizeTanzanianPhone("0712 345 678")).toBe("+255712345678");
    expect(normalizeTanzanianPhone("+255 712-345-678")).toBe("+255712345678");
    expect(normalizeTanzanianPhone("255712345678")).toBe("+255712345678");
    expect(isTanzanianMobileInput("0812345678")).toBe(false);
    expect(isTanzanianMobileInput("not a phone")).toBe(false);
  });

  it("registers with one phone and defaults the business phone to it", () => {
    const parsed = registerSchema.safeParse({
      name: "Asha",
      phone: "0712 345 678",
      password: "secret1",
      businessName: "Duka",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const contact = resolveRegistrationContact(parsed.data);
    expect(contact).toEqual({
      identifier: { email: null, phone: "+255712345678" },
      businessPhone: "+255712345678",
    });
  });

  it("keeps a deliberately separate business phone", () => {
    const parsed = registerSchema.safeParse({
      name: "Asha",
      phone: "0712345678",
      businessPhone: "0754123456",
      password: "secret1",
      businessName: "Duka",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const contact = resolveRegistrationContact(parsed.data);
    expect(contact?.identifier.phone).toBe("+255712345678");
    expect(contact?.businessPhone).toBe("+255754123456");
  });

  it("keeps legacy email registration working", () => {
    const parsed = registerSchema.safeParse({
      name: "Asha",
      identifier: "asha@example.com",
      password: "secret1",
      businessName: "Duka",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const contact = resolveRegistrationContact(parsed.data);
    expect(contact?.identifier).toEqual({ email: "asha@example.com", phone: null });
    expect(contact?.businessPhone).toBeNull();
  });

  it("rejects a registration with no identifier at all", () => {
    expect(
      registerSchema.safeParse({
        name: "Asha",
        password: "secret1",
        businessName: "Duka",
      }).success,
    ).toBe(false);
  });
});

describe("plan parameter", () => {
  it("accepts known plans in any case and rejects unknown values", () => {
    expect(parsePlanParam("starter")).toBe("STARTER");
    expect(parsePlanParam("STARTER")).toBe("STARTER");
    expect(parsePlanParam(["Pro"])).toBe("PRO");
    expect(parsePlanParam("enterprise")).toBe("ENTERPRISE");
    expect(parsePlanParam("free")).toBe("FREE");
    expect(parsePlanParam("gold")).toBeNull();
    expect(parsePlanParam("")).toBeNull();
    expect(parsePlanParam(undefined)).toBeNull();
    expect(planParamValue("STARTER")).toBe("starter");
  });
});

describe("install guidance", () => {
  it("only offers the real prompt when the browser supplied one", () => {
    expect(installGuidance({ hasPrompt: true, isIos: true })).toBe("prompt");
    expect(installGuidance({ hasPrompt: false, isIos: true })).toBe("ios");
    expect(installGuidance({ hasPrompt: false, isIos: false })).toBe("manual");
    expect(isStandaloneDisplay({ matchesStandalone: true })).toBe(true);
    expect(isStandaloneDisplay({ matchesStandalone: false, iosStandalone: true })).toBe(true);
    expect(isIosUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)")).toBe(true);
    expect(isIosUserAgent("Mozilla/5.0 (Linux; Android 14)")).toBe(false);
  });

  it("never renders an automatic install banner on landing or auth shell", () => {
    expect(source("components/landing/landing-page.tsx")).not.toContain("InstallPrompt");
    expect(source("components/app-shell.tsx")).not.toContain("InstallPrompt");
    const control = source("components/pwa/install-prompt.tsx");
    expect(control).not.toContain("setTimeout(");
    expect(control).not.toContain("install-banner");
  });
});

describe("pricing list rendering", () => {
  it("produces plain list lines with no escaped newline characters", () => {
    const copy = {
      pricing: {
        customers: (limit: number | null) => `Wateja hadi ${limit}`,
        users: (limit: number) => `Watumiaji hadi ${limit}`,
        sms: (count: number) => `SMS ${count} kwa mwezi`,
        featureOne: "Daftari la deni lenye vitu na bei",
        featureTwo: "Vikumbusho vya kiotomatiki na ripoti",
      },
    };
    const lines = planFeatureLines(copy, "STARTER");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("Wateja hadi 30");
    for (const line of lines) {
      expect(line).not.toContain("\\n");
      expect(line).not.toContain("\n");
    }
  });

  it("does not render literal escape sequences in the landing pricing list", () => {
    const landing = source("components/landing/landing-page.tsx");
    expect(landing).not.toContain("</li>\\n");
    expect(landing).not.toContain('\\n{" "}');
    expect(landing).toContain("planFeatureLines(");
    expect(landing).toContain("/register?plan=");
  });
});

describe("landing hero copy", () => {
  it("asks the debt question and highlights the key word in both languages", () => {
    const landing = source("components/landing/landing-page.tsx");
    expect(landing).toContain('before: "Je! Kuna wateja"');
    expect(landing).toContain('highlight: "UNAOWADAI"');
    expect(landing).toContain('before: "Do you have CUSTOMERS that"');
    expect(landing).toContain('highlight: "OWES"');
    expect(landing).toContain('className="hero-brand">{t.hero.highlight}');
    expect(landing).not.toContain("t.hero.rest");
  });

  it("uses the Ndio/Yes CTA label and the expanded SMS/email description", () => {
    const landing = source("components/landing/landing-page.tsx");
    expect(landing).toContain('primary: "Ndio"');
    expect(landing).toContain('primary: "Yes"');
    expect(landing).toContain("Fanya biashara, jaza deni, fuatilia malipo la deni");
    expect(landing).toContain("SMS/e-mail");
    // The hero CTA still points to registration.
    expect(landing).toContain('className="btn-primary hero-primary" href="/register"');
  });
});

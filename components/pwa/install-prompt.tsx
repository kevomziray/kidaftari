"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Mode = "prompt" | "ios" | "manual";

const DISMISS_KEY = "kredoo_install_dismissed_at";
const DISMISS_DAYS = 7;

export function InstallPrompt() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) ?? 0);
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000) return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const userAgent = navigator.userAgent;
    if (/iphone|ipad|ipod/i.test(userAgent) && !/crios|fxios/i.test(userAgent)) {
      setMode("ios");
      return;
    }

    const handler = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallEvent);
      setMode("prompt");
    };
    const installed = () => setMode(null);

    window.addEventListener("beforeinstallprompt", handler);
    window.addEventListener("appinstalled", installed);

    // Chrome may never offer the event; show the manual route all the same.
    const fallback = window.setTimeout(() => {
      setMode((current) => current ?? "manual");
    }, 2500);

    return () => {
      window.clearTimeout(fallback);
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setMode(null);
  }

  async function install() {
    if (!deferred) {
      setHelp(true);
      return;
    }
    await deferred.prompt();
    await deferred.userChoice;
    setMode(null);
  }

  if (!mode) return null;

  return (
    <div className="install-banner" role="status">
      <div>
        <strong>Weka KREDOO kwenye kifaa chako</strong>
        <span>
          {mode === "ios"
            ? "Bonyeza Share, kisha Add to Home Screen."
            : deferred
              ? "Ifungue kama app, moja kwa moja kutoka skrini ya nyumbani."
              : "Bonyeza Install kwa maelekezo ya browser yako."}
        </span>
        {help ? (
          <span className="install-help">
            Chrome: aikoni ya install kwenye address bar, au menyu ⋮ → Install KREDOO. Edge: ⋯ →
            Apps → Install this site as an app.
          </span>
        ) : null}
      </div>
      <div className="install-actions">
        {mode === "ios" ? null : (
          <button className="btn-primary product-restore" type="button" onClick={install}>
            Install
          </button>
        )}
        <button className="btn-secondary product-restore" type="button" onClick={dismiss}>
          Baadaye
        </button>
      </div>
    </div>
  );
}

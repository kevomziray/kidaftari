"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "kredoo_install_dismissed_at";
const DISMISS_DAYS = 7;

/**
 * Floats above the bottom navigation so it is actually seen. Shown when the
 * browser offers an install event, or with instructions on iOS, which never
 * fires one. Dismissal expires after a week rather than forever.
 */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) ?? 0);
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000) return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const userAgent = navigator.userAgent;
    if (/iphone|ipad|ipod/i.test(userAgent) && !/crios|fxios/i.test(userAgent)) {
      setIos(true);
      setVisible(true);
      return;
    }

    const handler = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallEvent);
      setVisible(true);
    };
    const installed = () => setVisible(false);

    window.addEventListener("beforeinstallprompt", handler);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setVisible(false);
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className="install-banner" role="status">
      <div>
        <strong>Weka KREDOO kwenye kifaa chako</strong>
        <span>
          {ios
            ? "Bonyeza Share, kisha Add to Home Screen."
            : "Ifungue kama app, moja kwa moja kutoka skrini ya nyumbani."}
        </span>
      </div>
      <div className="install-actions">
        {ios ? null : (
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

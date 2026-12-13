"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "kredoo_install_dismissed";

/**
 * Offers installation where the browser supports it, and explains Apple's
 * Share-sheet route on iOS, which never fires an install event.
 */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (window.localStorage.getItem(DISMISS_KEY)) return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const userAgent = navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(userAgent) && !/crios|fxios/i.test(userAgent);
    if (isIos) {
      setIos(true);
      setVisible(true);
      return;
    }

    const handler = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, "1");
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

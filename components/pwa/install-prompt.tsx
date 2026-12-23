"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { installGuidance, isIosUserAgent, isStandaloneDisplay } from "@/lib/pwa";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/**
 * Optional install control (More page). It never appears automatically. A real
 * install prompt is offered only after the browser fires beforeinstallprompt;
 * every other browser gets instructions rather than a fake "Install" button.
 */
export function InstallAppControl() {
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setStandalone(
      isStandaloneDisplay({
        matchesStandalone: window.matchMedia("(display-mode: standalone)").matches,
        iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
      }),
    );
    setIsIos(isIosUserAgent(navigator.userAgent));

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const mode = installGuidance({ hasPrompt: deferred !== null, isIos });

  async function onAction() {
    if (mode === "prompt" && deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === "accepted") setDeferred(null);
      return;
    }
    setOpen((current) => !current);
  }

  if (standalone) {
    return (
      <Card className="more-card install-control">
        <h2>KREDOO app</h2>
        <p>KREDOO is already installed on this device.</p>
      </Card>
    );
  }

  return (
    <Card className="more-card install-control">
      <h2>Install KREDOO</h2>
      <p>Optional: install KREDOO on this device so it opens from your home screen like an app.</p>
      <button
        type="button"
        className="btn-secondary"
        onClick={onAction}
        aria-expanded={mode === "prompt" ? undefined : open}
        aria-controls={mode === "prompt" ? undefined : "install-guidance"}
      >
        {mode === "prompt" ? "Install KREDOO" : "How to install KREDOO"}
      </button>
      {open && mode !== "prompt" ? (
        <div id="install-guidance" className="install-guidance">
          <p>
            {mode === "ios"
              ? "On iPhone or iPad: tap Share, then Add to Home Screen."
              : "Open your browser menu and choose Install app (Chrome) or Add to Home screen. On a computer, use the install icon in the address bar."}
          </p>
          <button type="button" className="text-button" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      ) : null}
    </Card>
  );
}

/** Pure helpers for the optional install control. */

export type InstallGuidance = "prompt" | "ios" | "manual";

/**
 * Decides what the install control may offer. A browser only gets the real
 * install prompt when it fired beforeinstallprompt; everyone else is shown
 * instructions, never a fake "Install" button.
 */
export function installGuidance(input: { hasPrompt: boolean; isIos: boolean }): InstallGuidance {
  if (input.hasPrompt) return "prompt";
  return input.isIos ? "ios" : "manual";
}

export function isStandaloneDisplay(input: {
  matchesStandalone: boolean;
  iosStandalone?: boolean;
}) {
  return input.matchesStandalone || input.iosStandalone === true;
}

export function isIosUserAgent(userAgent: string) {
  return /iphone|ipad|ipod/i.test(userAgent) && !/crios|fxios/i.test(userAgent);
}

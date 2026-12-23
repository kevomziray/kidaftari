"use client";

import { useEffect } from "react";

/** The admin console is English-only; align the document language after mount. */
export function AdminDocumentLanguage() {
  useEffect(() => {
    document.documentElement.lang = "en";
  }, []);
  return null;
}

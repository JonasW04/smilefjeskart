"use client";

import { useEffect, type ReactNode } from "react";

export default function Stedsdokument({ children }: { children: ReactNode }) {
  // CSP følger dokumentet. En stedside kan laste Clarity, så en vanlig
  // lenke ut av dokumentet må hente ny CSP også ved avslag eller et ukjent sted.
  useEffect(() => {
    const start = performance.getEntriesByType("navigation")[0];
    if (!start || new URL(start.name).pathname !== location.pathname) return;

    function byttDokument(e: MouseEvent) {
      const lenke = e.target instanceof Element && e.target.closest("a[href]");
      if (!(lenke instanceof HTMLAnchorElement) || lenke.origin !== location.origin ||
          lenke.target === "_blank" || lenke.hasAttribute("download") || e.defaultPrevented ||
          e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      if (lenke.pathname === location.pathname && lenke.search === location.search) return;
      // La nettleseren følge lenken i stedet for Next.js-ruteren.
      e.stopPropagation();
      window.clarity?.("stop");
    }
    window.addEventListener("click", byttDokument, true);
    return () => window.removeEventListener("click", byttDokument, true);
  }, []);

  return children;
}

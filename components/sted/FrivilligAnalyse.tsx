"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

type Clarity = ((...args: unknown[]) => void) & { q?: unknown[][] };
declare global {
  interface Window {
    clarity?: Clarity;
  }
}

// Tillat bare en direkte, offentlig stedside uten parametere. Klientnavigering
// fra f.eks. en bekreftelseslenke skal aldri starte et opptak.
function kanDelta() {
  const innlasting = performance.getEntriesByType("navigation")[0];
  return location.origin === "https://smilefjeskartet.no" &&
    /^\/sted\/[^/]+$/.test(location.pathname) && !location.search && !location.hash &&
    innlasting?.name === location.href && !/[?#]/.test(document.referrer) &&
    window.top === window.self && navigator.doNotTrack !== "1" &&
    !(navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;
}

function abonner(oppdater: () => void) {
  window.addEventListener("popstate", oppdater);
  window.addEventListener("hashchange", oppdater);
  return () => {
    window.removeEventListener("popstate", oppdater);
    window.removeEventListener("hashchange", oppdater);
  };
}

function stopp() {
  window.clarity?.("stop");
}

export default function FrivilligAnalyse({ aktiv }: { aktiv: boolean }) {
  const synlig = useSyncExternalStore(abonner, kanDelta, () => false);
  const [valg, velg] = useState<"spør" | "ja" | "nei" | "feil">("spør");

  // CSP følger dokumentet. En stedside kan laste Clarity, så en vanlig
  // lenke ut av dokumentet må hente ny CSP også før eller etter et nei.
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
      stopp();
    }
    window.addEventListener("click", byttDokument, true);
    return () => window.removeEventListener("click", byttDokument, true);
  }, []);

  useEffect(() => {
    if (!aktiv || valg !== "ja" || !synlig || !kanDelta() || window.clarity) return;
    const kø: Clarity = (...args) => { (kø.q ??= []).push(args); };
    window.clarity = kø;
    kø("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
    const tag = document.createElement("script");
    tag.async = true;
    tag.referrerPolicy = "no-referrer";
    tag.src = "https://www.clarity.ms/tag/zyt5bbohc6";
    tag.onerror = () => velg("feil");

    function avslutt() {
      stopp();
      velg("nei");
    }
    window.addEventListener("popstate", avslutt);
    window.addEventListener("pagehide", avslutt);
    document.head.appendChild(tag);
    return () => {
      window.removeEventListener("popstate", avslutt);
      window.removeEventListener("pagehide", avslutt);
      tag.remove();
      stopp();
    };
  }, [aktiv, valg, synlig]);

  if (!aktiv || !synlig || valg === "nei") return null;
  if (valg === "feil") return <p role="status">Kunne ikke starte opptaket. Du kan bruke siden som vanlig.</p>;
  if (valg === "ja") {
    return (
      <div className="fixed bottom-3 left-1/2 z-40 -translate-x-1/2 rounded-full bg-paper shadow-md">
        <button className="btn whitespace-nowrap" onClick={() => { stopp(); location.reload(); }}>
          Stopp opptak og last inn på nytt
        </button>
      </div>
    );
  }
  return (
    <details className="text-sm text-ink-soft">
      <summary className="cursor-pointer font-semibold">Vil du hjelpe oss å forbedre stedsiden?</summary>
      <p className="my-3 max-w-prose">
        Hvis du sier ja, får Microsoft Clarity registrere klikk, rulling, sideadresse og enhetsinformasjon
        for å vise oss et maskert opptak av besøket på denne siden. Tekst skjules. Vi bruker opptaket til å
        forstå hva som er vanskelig å finne. Det er frivillig, og du kan stoppe når som helst.
        Valget gjelder bare denne sidevisningen.{" "}
        <a className="link" href="https://privacy.microsoft.com/nb-no/privacystatement" target="_blank" rel="noopener noreferrer">
          Les om personvern hos Microsoft
        </a>
      </p>
      <div className="flex flex-wrap gap-3">
        <button className="btn" onClick={() => velg("nei")}>Nei takk</button>
        <button className="btn" onClick={() => kanDelta() && velg("ja")}>Ja, start maskert opptak</button>
      </div>
    </details>
  );
}

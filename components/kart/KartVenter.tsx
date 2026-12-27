"use client";

import { createContext, useContext } from "react";
import Link from "next/link";
import Smiley from "@/components/Smiley";

export type ForsideOversikt = {
  antallSteder: number;
  antallTilsyn: number;
  sisteDatoIso: string;
  sisteDatoTekst: string;
};

export const ForsideOversiktContext = createContext<ForsideOversikt | null>(null);

const DATASET_URL = "https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9";
const NLOD_URL = "https://data.norge.no/nlod/no/2.0";

/**
 * Kommunene med flest steder (1 362 i Oslo ned til 116 i Asker i november 2026). Står i forsidens første HTML,
 * så forsiden, som har flest lenker inn, sender søkemotorer videre til kommunesidene. Slugs fra lib/server/omrader.
 */
export const STORE_KOMMUNER = [
  ["oslo", "Oslo"],
  ["bergen", "Bergen"],
  ["trondheim", "Trondheim"],
  ["stavanger", "Stavanger"],
  ["kristiansand", "Kristiansand"],
  ["tromso", "Tromsø"],
  ["drammen", "Drammen"],
  ["lillestrom", "Lillestrøm"],
  ["fredrikstad", "Fredrikstad"],
  ["asker", "Asker"],
] as const;

const SNARVEIER = [
  { href: "/siste", tekst: "🥐 Ferske tilsyn" },
  { href: "/kommune", tekst: "📍 Finn kommunen din" },
  { href: "/om", tekst: "Om tjenesten" },
  { href: "/analyse", tekst: "Analyse" },
  { href: "/rapport", tekst: "Smilefjes-rapporten" },
  { href: "/varsling", tekst: "🔔 Få varsel på e-post" },
] as const;

/**
 * Det som vises mens kartet lastes. Rendres på serveren (som fallback for den klient-lastede
 * KartApp) og av KartApp selv til kartet er klart, så overgangen er sømløs. Gir forsiden innhold
 * og lenker allerede i første HTML, før JavaScript, kartdata og kartfliser har kommet. Uten
 * JavaScript står den igjen med en forklaring i stedet for telleren.
 */
export default function KartVenter() {
  const oversikt = useContext(ForsideOversiktContext);

  return (
    <div className="absolute inset-0 z-30 flex overflow-y-auto bg-paper p-5">
      <section aria-label="Om Smilefjeskartet" className="m-auto w-full max-w-lg text-center">
        <div role="status" className="kart-venter-status">
          <div className="flex justify-center gap-2" aria-hidden>
            {(["smil", "strek", "sur"] as const).map((k, i) => (
              <span key={k} className="inline-block animate-bounce" style={{ animationDelay: `${i * 150}ms` }}>
                <Smiley kind={k} size={44} />
              </span>
            ))}
          </div>
          <p className="mt-3 font-display text-lg font-extrabold">Teller smilefjes…</p>
        </div>
        {/* Uten JavaScript skjules telleren (globals.css), og dette vises i stedet. */}
        <noscript>
          <p className="font-display text-2xl font-extrabold">Kartet trenger JavaScript 🙈</p>
          <p className="mt-1 text-sm text-ink-soft">
            Kartet trenger JavaScript for å vises interaktivt, men du kan utforske tilsyn og statistikk via lenkene under.
          </p>
        </noscript>
        <h2 className="mt-3 font-display text-xl font-extrabold tracking-tight text-ink">
          Mattilsynets smilefjestilsyn på ett kart siden 2016
        </h2>
        <p className="mt-2 text-sm text-ink-soft">
          {oversikt ? (
            <>
              Smilefjeskartet samler alle Mattilsynets{" "}
              <strong className="text-ink">{oversikt.antallTilsyn.toLocaleString("nb-NO")}</strong> smilefjestilsyn hos{" "}
              <strong className="text-ink">{oversikt.antallSteder.toLocaleString("nb-NO")}</strong> restauranter, kafeer
              og serveringssteder i Norge siden 2016 på ett kart, oppdatert hver morgen. Nyeste tilsyn i dataene er fra{" "}
              <time dateTime={oversikt.sisteDatoIso}>{oversikt.sisteDatoTekst}</time>.
            </>
          ) : (
            "Alle Mattilsynets smilefjestilsyn hos restauranter, kafeer og serveringssteder i Norge siden 2016 på ett kart, oppdatert hver morgen."
          )}
        </p>
        <p className="mt-2 text-sm text-ink-soft">
          Vil du sjekke en kafé eller restaurant før du bestiller bord? Søk opp stedet på kartet eller i kommunelisten
          for å se tidligere ordinære tilsyn og oppfølgingstilsyn.
        </p>
        <p lang="en" className="mt-2 text-xs text-ink-soft">
          Smilefjeskartet is an independent interactive map of Mattilsynet restaurant hygiene inspection results in
          Norway since 2016.
        </p>
        <nav aria-label="Utforsk Smilefjeskartet" className="mt-4">
          <ul className="flex flex-wrap justify-center gap-2">
            {SNARVEIER.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  className="inline-flex rounded-full border-2 border-line bg-card px-3 py-1.5 text-sm font-bold hover:bg-accent-soft"
                >
                  {s.tekst}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Største byer" className="mt-4 text-sm text-ink-soft">
          Smilefjes i{" "}
          {STORE_KOMMUNER.map(([slug, navn], i) => (
            <span key={slug}>
              {i > 0 && (i === STORE_KOMMUNER.length - 1 ? " og " : ", ")}
              <Link className="link" href={`/kommune/${slug}`} prefetch={false}>
                {navn}
              </Link>
            </span>
          ))}
        </nav>
        <footer className="mt-5 border-t border-line/20 pt-3 text-xs text-ink-soft">
          <p>
            Vi er <strong className="text-ink">ikke tilknyttet Mattilsynet</strong>.
            {oversikt && (
              <>
                {" "}
                Nyeste tilsyn: <time dateTime={oversikt.sisteDatoIso}>{oversikt.sisteDatoTekst}</time>.
              </>
            )}{" "}
            Data:{" "}
            <a className="link" href={DATASET_URL} target="_blank" rel="noopener noreferrer">
              Mattilsynet
            </a>{" "}
            (
            <a className="link" href={NLOD_URL} target="_blank" rel="noopener noreferrer">
              NLOD 2.0
            </a>
            ).
          </p>
        </footer>
      </section>
    </div>
  );
}

import Link from "next/link";
import { ADRESSE, AVSENDER, KONTAKT_EPOST, MVA_STATUS, ORGNR } from "@/lib/avsender";
import { kommuner, sluttDato } from "@/lib/server/omrader";
import { formatDato } from "@/lib/stats";
import Smiley from "./Smiley";

/** Så mange av kommunene med flest steder lenkes fra bunnen av hver side. */
const STORE_KOMMUNER = 24;

export default function SiteFooter() {
  // Lenkene gir kommunesidene, og stedene de lister, lenker fra hele nettstedet, ikke bare fra /kommune.
  const store = [...kommuner()]
    .sort((a, b) => b.steder.length - a.steder.length || a.navn.localeCompare(b.navn, "nb"))
    .slice(0, STORE_KOMMUNER)
    .sort((a, b) => a.visningsnavn.localeCompare(b.visningsnavn, "nb"));
  return (
    <footer className="mt-16 border-t-2 border-line bg-paper-2">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-sm sm:grid-cols-[1fr_auto]">
        <div className="space-y-2">
          <div className="flex items-center gap-1" aria-hidden>
            <Smiley kind="smil" size={22} />
            <Smiley kind="strek" size={22} />
            <Smiley kind="sur" size={22} />
          </div>
          <p className="max-w-prose text-ink-soft">
            Smilefjeskartet viser Mattilsynets tilsynsresultater for serveringssteder. Vi er{" "}
            <strong className="text-ink">ikke tilknyttet Mattilsynet</strong>. Vi henter nye tilsyn hver morgen, og det
            nyeste i dataene er fra {formatDato(sluttDato())}.
          </p>
          <p className="text-ink-soft">
            Data:{" "}
            <a className="link" href="https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9" target="_blank" rel="noopener noreferrer">
              Mattilsynet
            </a>{" "}
            (
            <a className="link" href="https://data.norge.no/nlod/no/2.0" target="_blank" rel="noopener noreferrer">
              NLOD 2.0
            </a>
            ) · Adresser: Kartverket · Kart: OpenStreetMap
          </p>
          <p className="text-ink-soft">
            Laget av <strong className="text-ink">{AVSENDER}</strong> · Org.nr. {ORGNR} · {MVA_STATUS}
            <br />
            {ADRESSE} · Kontakt:{" "}
            <a className="link" href={`mailto:${KONTAKT_EPOST}`}>
              {KONTAKT_EPOST}
            </a>
          </p>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 font-semibold sm:flex-col sm:items-end sm:gap-1 sm:text-right">
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/">Kart</Link></li>
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/siste">Ferskt fra Mattilsynet</Link></li>
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/quiz">Gjett smilefjeset</Link></li>
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/kommune">Alle kommuner</Link></li>
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/analyse">Analyse</Link></li>
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/rapport">Smilefjes-rapporten</Link></li>
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/prediksjon">Spåkula</Link></li>
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/varsling">Varsling</Link></li>
          <li><Link className="link inline-flex min-h-11 items-center py-2 sm:min-h-6 sm:py-1" href="/om">Om tjenesten</Link></li>
        </ul>
        <nav aria-label="Største byer" className="sm:col-span-2">
          <p className="mb-2 font-semibold text-ink">Smilefjes i de største byene</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {store.map((k) => (
              <li key={k.id}>
                <Link
                  className="link inline-flex min-h-9 items-center py-1.5 sm:min-h-6 sm:py-0.5"
                  href={`/kommune/${k.slug}`}
                  prefetch={false}
                >
                  {k.visningsnavn}
                </Link>
              </li>
            ))}
            <li>
              <Link className="link inline-flex min-h-9 items-center py-1.5 font-semibold sm:min-h-6 sm:py-0.5" href="/kommune">
                Alle kommuner →
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { tall } from "@/lib/chart";
import { getDatasett } from "@/lib/server/data";
import type { Omrade } from "@/lib/server/omrader";
import { sluttDato, stedTupler } from "@/lib/server/omrader";
import { andel, formatDato, prosent } from "@/lib/stats";
import { antallSider, PER_SIDE, sideUtsnitt, stedRad } from "@/lib/stedliste";
import type { Sted } from "@/lib/types";
import { Seksjon } from "./Deler";
import StedRader from "./StedRader";

// Ikke importert fra OmradeSide, som selv importerer StederSideNav herfra.
const SITE = "https://smilefjeskartet.no";

type Sti = "kommune" | "kjede";

const sti = (o: Pick<Omrade, "type">): Sti => (o.type === "kjede" ? "kjede" : "kommune");

export function stederSideSti(o: Pick<Omrade, "type" | "slug">, side: number): string {
  return `/${sti(o)}/${o.slug}/steder/${side}`;
}

/** Parametrene til alle sidene med hele stedslista for områdene som trenger dem. */
export function stederSideParams(omrader: readonly Omrade[]): Array<{ slug: string; side: string }> {
  return omrader.flatMap((o) =>
    Array.from({ length: antallSider(o.steder.length) }, (_, i) => ({ slug: o.slug, side: String(i + 1) })),
  );
}

/** Sidenummeret fra URL-en, eller null hvis det ikke finnes en slik side for området. */
export function lesSide(o: Omrade, side: string): number | null {
  const n = Number(side);
  return /^[1-9]\d*$/.test(side) && n <= antallSider(o.steder.length) ? n : null;
}

const hvor = (o: Omrade) => (o.type === "kjede" ? `hos ${o.navn}` : `i ${o.navn}`);

export function stederSideMetadata(o: Omrade, side: number): Metadata {
  const sider = antallSider(o.steder.length);
  const title = `Alle ${tall(o.steder.length)} spisesteder ${hvor(o)}, side ${side} av ${sider}`;
  const fra = (side - 1) * PER_SIDE + 1;
  const til = Math.min(side * PER_SIDE, o.steder.length);
  const description = `Smilefjes for spisestedene ${hvor(o)} fra A til Å, nummer ${fra}–${til} av ${tall(o.steder.length)}. Siste tilsyn fra Mattilsynet og andel smil for hvert sted.`;
  const url = `${SITE}${stederSideSti(o, side)}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", locale: "nb_NO", siteName: "Smilefjeskartet" },
  };
}

/** Sidetall som vanlige lenker, så Google kan følge dem uten JavaScript. */
export function StederSideNav({ o, aktiv }: { o: Pick<Omrade, "type" | "slug" | "steder">; aktiv?: number }) {
  const sider = antallSider(o.steder.length);
  if (sider === 0) return null;
  return (
    <nav aria-label="Alle steder, side for side" className="flex flex-wrap items-center gap-2 text-sm font-semibold">
      <span className="text-ink-soft">Hele lista fra A til Å:</span>
      {Array.from({ length: sider }, (_, i) => i + 1).map((n) =>
        n === aktiv ? (
          <span key={n} aria-current="page" className="rounded-full bg-ink px-3 py-1 text-paper">
            {n}
          </span>
        ) : (
          <Link key={n} href={stederSideSti(o, n)} prefetch={false} className="rounded-full border-2 border-line bg-card px-3 py-1 hover:bg-accent-soft">
            {n}
          </Link>
        ),
      )}
    </nav>
  );
}

/** Første og siste registrerte tilsynsdato på tvers av alle historikker i et område (inkl. oppfølging). */
function tilsynPeriode(steder: readonly Sted[]): { forste: string; siste: string } | null {
  let forste = "";
  let siste = "";
  for (const s of steder) {
    for (const t of s.tilsyn) {
      if (!t.dato) continue;
      if (!forste || t.dato < forste) forste = t.dato;
      if (!siste || t.dato > siste) siste = t.dato;
    }
  }
  return forste && siste ? { forste, siste } : null;
}

/** Én side av hele stedslista til en kommune eller kjede, alfabetisk. */
export default function StederSide({ o, side }: { o: Omrade; side: number }) {
  const sider = antallSider(o.steder.length);
  const rader = sideUtsnitt(stedTupler(o), side).map(stedRad);
  const tilbake = `/${sti(o)}/${o.slug}`;
  const fra = (side - 1) * PER_SIDE + 1;
  const iDag = getDatasett().generert.slice(0, 10);
  const periode = tilsynPeriode(o.steder);
  const nasjonalSlutt = formatDato(sluttDato());
  const hentet = formatDato(iDag);
  const smilAndel = prosent(andel(o.ordinaer, "smil"));
  return (
    <article className="space-y-6">
      <nav aria-label="Brødsmuler" className="text-sm font-semibold text-ink-soft">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link className="hover:text-ink" href={tilbake}>
              {o.navn}
            </Link>
          </li>
          <li aria-hidden>›</li>
          <li aria-current="page" className="text-ink">
            Alle steder, side {side}
          </li>
        </ol>
      </nav>
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
          Alle spisesteder {hvor(o)}
          <span className="mt-1 block font-sans text-base font-bold tracking-normal text-ink-soft sm:text-lg">
            Smilefjes fra Mattilsynet, side {side} av {sider}
          </span>
        </h1>
        <p className="max-w-prose text-ink-soft">
          {tall(o.steder.length)} steder {hvor(o)} i Mattilsynets datasett hentet {hentet}
          {periode ? `, med tilsyn fra ${formatDato(periode.forste)} til ${formatDato(periode.siste)}` : ""}. {smilAndel} av{" "}
          {tall(o.ordinaer.total)} ordinære tilsyn ({tall(o.tilsyn)} tilsyn totalt) har endt med smil. Fjeset og datoen viser siste tilsyn,
          også oppfølgingstilsyn, og tallet til høyre viser hvor mange av de ordinære tilsynene som endte med smil.{" "}
          <Link className="link" href={tilbake}>
            Se tall og utvikling {hvor(o)}
          </Link>
          .
        </p>
      </header>
      <StederSideNav o={o} aktiv={side} />
      <Seksjon id="steder" emoji="🍽️" tittel={`Nr. ${tall(fra)}–${tall(fra + rader.length - 1)} av ${tall(o.steder.length)}`}>
        <StedRader kolonner={3} rader={rader} />
      </Seksjon>
      <StederSideNav o={o} aktiv={side} />
      <aside className="border-t border-line/15 pt-4 text-sm text-ink-soft">
        <p className="max-w-prose">
          Kilde: Mattilsynets åpne tilsynsdata på{" "}
          <a
            className="link"
            href="https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9"
            target="_blank"
            rel="noopener noreferrer"
          >
            data.norge.no
          </a>{" "}
          (
          <a className="link" href="https://data.norge.no/nlod/no/2.0" target="_blank" rel="noopener noreferrer">
            NLOD 2.0
          </a>
          ), hentet {hentet} (nyeste tilsyn i hele datasettet: {nasjonalSlutt}). Smilefjeskartet er uavhengig og ikke tilknyttet Mattilsynet.{" "}
          {o.type === "kjede"
            ? "Kjede gjettes ut fra stedsnavnet og kan ta feil for enkeltsteder."
            : "Kommune er utledet fra postnummer."}{" "}
          Steder som ikke lenger er i datasettet, er ikke med. Det betyr ikke nødvendigvis at de er lagt ned. Les mer om metode og forbehold på{" "}
          <Link className="link" href="/om">
            Om tjenesten
          </Link>
          .
        </p>
      </aside>
    </article>
  );
}

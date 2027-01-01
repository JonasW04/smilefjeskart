import type { Metadata } from "next";
import Link from "next/link";
import Smiley from "@/components/Smiley";
import { slaaSammen } from "@/lib/analyse";
import { AVSENDER, KONTAKT_EPOST } from "@/lib/avsender";
import { analyse } from "@/lib/server/analyse";
import { getSteder } from "@/lib/server/data";
import { andel, formatDato, prosent, tomFordeling } from "@/lib/stats";

const DATASET_URL = "https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9";
const NLOD_URL = "https://data.norge.no/nlod/no/2.0";

const TITTEL = "Om Smilefjeskartet – slik leser du smilefjesene";
const BESKRIVELSE =
  "Hva betyr smil, strekmunn og sur munn? Slik fungerer Mattilsynets smilefjesordning, hvor dataene kommer fra, og hvorfor vi ser på ordinære tilsyn.";
const SIDE = "https://smilefjeskartet.no/om";

export const metadata: Metadata = {
  title: TITTEL,
  description: BESKRIVELSE,
  alternates: { canonical: SIDE },
  openGraph: { title: TITTEL, description: BESKRIVELSE, url: SIDE, type: "website", locale: "nb_NO", siteName: "Smilefjeskartet" },
  twitter: { card: "summary_large_image", title: TITTEL, description: BESKRIVELSE },
};

const FAQ = [
  {
    q: "Hva er smilefjesordningen?",
    a: "Mattilsynet kontrollerer serveringssteder og viser resultatet som et smilefjes. Fire områder vurderes: rutiner og ledelse, lokaler og utstyr, mathåndtering og tilberedning, og merking og sporbarhet. Det dårligste området bestemmer smilefjeset.",
  },
  {
    q: "Hva betyr smil, strekmunn og sur munn?",
    a: "Smil betyr ingen eller bare små brudd på regelverket. Strekmunn betyr brudd som må følges opp. Sur munn betyr alvorlige brudd. Etter strekmunn eller sur munn kommer Mattilsynet vanligvis tilbake innen kort tid.",
  },
  {
    q: "Hvorfor har nesten alle steder smil på kartet?",
    a: "Fordi steder som får strekmunn eller sur munn, nesten alltid får et oppfølgingstilsyn i løpet av dager eller uker, og da som regel smil. Derfor ser vi også på hvordan det gikk ved de ordinære tilsynene, som sier mer om hvordan stedet drives i hverdagen.",
  },
  {
    q: "Hvor kommer dataene fra?",
    a: "Tilsynsdataene er Mattilsynets åpne datasett (NLOD 2.0). Adresser plasseres på kartet med Kartverkets adresse-API, og kommune hentes fra postnummeret. Typen sted kommer fra næringskoden i Enhetsregisteret (Brønnøysundregistrene, NLOD) og kjøkkentypen i OpenStreetMap (© OpenStreetMap-bidragsytere, ODbL), og fra navnet der de ikke sier noe. Kjeden gjettes ut fra navnet. Begge kan ta feil for enkeltsteder.",
  },
  {
    q: "Er dette Mattilsynets nettside?",
    a: `Nei. Smilefjeskartet er et uavhengig prosjekt som bruker Mattilsynets åpne data. Det er ${AVSENDER} som står bak. Ved spørsmål om et tilsyn må du kontakte Mattilsynet.`,
  },
];

export default function OmSide() {
  const a = analyse();
  const { oppfolging } = a;
  const hentetDato = formatDato(a.generert.slice(0, 10));
  const nyesteTilsynDato = formatDato(a.sluttDato);
  const forsteAar = a.aar[0]?.aar ?? 2016;
  const ordinaerFraForsteAar = a.aar.reduce((acc, rad) => slaaSammen(acc, rad.ordinaer), tomFordeling());
  const stederPaaKart = getSteder().filter((s) => s.lat !== null && s.lng !== null).length;
  const smilAndel = prosent(andel(ordinaerFraForsteAar, "smil"));
  const strekAndel = prosent(andel(ordinaerFraForsteAar, "strek"));
  const surAndel = prosent(andel(ordinaerFraForsteAar, "sur"), 1);

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />

      <header className="flex flex-col items-center gap-4 pt-2 text-center">
        <div className="flex items-center justify-center gap-3" aria-hidden>
          <span className="pop-in -rotate-6"><Smiley kind="smil" size={56} /></span>
          <span className="pop-in rotate-3" style={{ animationDelay: "80ms" }}><Smiley kind="strek" size={56} /></span>
          <span className="pop-in -rotate-3" style={{ animationDelay: "160ms" }}><Smiley kind="sur" size={56} /></span>
        </div>
        <h1 className="font-display text-4xl font-extrabold tracking-tight sm:text-5xl">Om Smilefjeskartet</h1>
        <p className="max-w-2xl text-lg text-ink-soft">
          Datasettet dekker {a.antallTilsyn.toLocaleString("nb-NO")} smilefjestilsyn hos{" "}
          {a.antallSteder.toLocaleString("nb-NO")} serveringssteder fra Mattilsynet, hvorav{" "}
          {stederPaaKart.toLocaleString("nb-NO")} er plassert på kartet. Hentet {hentetDato}, nyeste tilsyn fra{" "}
          {nyesteTilsynDato}.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-3" aria-label="Karakterskalaen for smilefjestilsyn">
        {(
          [
            ["smil", "0–1", "Smil · karakter 0–1", "Ingen eller små brudd på regelverket.", "bg-smil-soft"],
            ["strek", "2", "Strekmunn · karakter 2", "Brudd som må følges opp.", "bg-strek-soft"],
            ["sur", "3", "Sur munn · karakter 3", "Alvorlige brudd på regelverket.", "bg-sur-soft"],
          ] as const
        ).map(([k, karakter, tittel, tekst, bg]) => (
          <article key={k} className={`card ${bg} flex flex-col gap-3 p-5`}>
            <div className="flex items-center justify-between gap-2">
              <Smiley kind={k} size={44} />
              <span className="chip text-xs font-bold">{karakter}</span>
            </div>
            <div>
              <h2 className="font-display text-xl font-extrabold leading-snug">{tittel}</h2>
              <p className="mt-1 text-sm text-ink-soft">{tekst}</p>
            </div>
          </article>
        ))}
      </section>

      <section className="card space-y-5 p-5 sm:p-7">
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-extrabold">Det viktigste tallet: ordinære tilsyn</h2>
          <p className="text-ink-soft">
            Nesten alle steder på kartet har smil akkurat nå. Det er ikke fordi alle er flinke, men fordi Mattilsynet
            ofte kommer tilbake raskt etter brudd. Blant tilfellene som har et senere registrert tilsyn, er median tid
            til neste registrerte tilsyn (både oppfølgings- og ordinære tilsyn){" "}
            <strong className="text-ink">{oppfolging.strek.medianDager} dager</strong> etter strekmunn (n ={" "}
            {oppfolging.strek.n.toLocaleString("nb-NO")}) og{" "}
            <strong className="text-ink">{oppfolging.sur.medianDager} dager</strong> etter sur munn (n ={" "}
            {oppfolging.sur.n.toLocaleString("nb-NO")}).
          </p>
          <p className="text-ink-soft">
            Derfor ser vi også på de vanlige, uanmeldte kontrollene. Blant{" "}
            <strong className="text-ink">
              {ordinaerFraForsteAar.total.toLocaleString("nb-NO")} ordinære tilsyn ({forsteAar}–{nyesteTilsynDato})
            </strong>{" "}
            endte <strong className="text-ink">{smilAndel}</strong> med smil (karakter 0–1),{" "}
            <strong className="text-ink">{strekAndel}</strong> med strekmunn (karakter 2) og{" "}
            <strong className="text-ink">{surAndel}</strong> med sur munn (karakter 3).
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border-2 border-line bg-smil-soft p-4 text-center">
            <p className="font-display text-3xl font-extrabold">{smilAndel}</p>
            <p className="mt-1 text-sm font-bold text-ink-soft">smil (0–1)</p>
          </div>
          <div className="rounded-xl border-2 border-line bg-strek-soft p-4 text-center">
            <p className="font-display text-3xl font-extrabold">{strekAndel}</p>
            <p className="mt-1 text-sm font-bold text-ink-soft">strekmunn (2)</p>
          </div>
          <div className="rounded-xl border-2 border-line bg-sur-soft p-4 text-center">
            <p className="font-display text-3xl font-extrabold">{surAndel}</p>
            <p className="mt-1 text-sm font-bold text-ink-soft">sur munn (3)</p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border-2 border-line bg-paper-2 p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-bold">Median tid til neste registrerte tilsyn</p>
            <p className="text-sm text-ink-soft">
              Gjelder kun tilfeller med et senere registrert tilsyn (inkluderer både oppfølgings- og ordinære tilsyn):
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="chip bg-strek-soft font-bold">
              {oppfolging.strek.medianDager} dager etter strekmunn (n = {oppfolging.strek.n.toLocaleString("nb-NO")})
            </span>
            <span className="chip bg-sur-soft font-bold">
              {oppfolging.sur.medianDager} dager etter sur munn (n = {oppfolging.sur.n.toLocaleString("nb-NO")})
            </span>
          </div>
        </div>

        <div className="border-t-2 border-line/15 pt-4">
          <p className="text-sm text-ink-soft">
            <strong className="text-ink">Viktig om datagrunnlaget:</strong> Mattilsynet publiserer nye
            tilsynsrapporter med noe forsinkelse etter selve besøket, og enkelte steder kan ha eldre dato for siste
            tilsyn dersom det er lenge siden forrige kontroll. Steder som bytter navn kan fortsatt være aktive på en ny
            URL, og at et sted forsvinner fra datasettet betyr ikke alene at stedet er lagt ned.
          </p>
        </div>
      </section>

      <section className="card space-y-5 p-5 sm:p-7">
        <h2 className="font-display text-2xl font-extrabold">Slik sjekker du et spisested før du bestiller bord</h2>
        <ol className="space-y-4">
          <li className="flex items-start gap-3.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-line bg-paper-2 font-display text-sm font-extrabold">
              1
            </span>
            <p className="text-ink-soft">
              Søk opp restauranten eller zoom inn på nabolaget ditt i{" "}
              <Link className="link" href="/">
                Kart
              </Link>{" "}
              for å se gjeldende smilefjes, historikk og dato for siste tilsyn.
            </p>
          </li>
          <li className="flex items-start gap-3.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-line bg-paper-2 font-display text-sm font-extrabold">
              2
            </span>
            <p className="text-ink-soft">
              Sjekk de aller nyeste kontrollene i{" "}
              <Link className="link" href="/siste">
                Ferskt
              </Link>
              , eller utforsk lokale resultater i{" "}
              <Link className="link" href="/kommune">
                Kommuner
              </Link>
              .
            </p>
          </li>
          <li className="flex items-start gap-3.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-line bg-paper-2 font-display text-sm font-extrabold">
              3
            </span>
            <p className="text-ink-soft">
              Se utvikling over tid og nasjonale mønstre i{" "}
              <Link className="link" href="/analyse">
                Analyse
              </Link>{" "}
              og månedsoversikten i{" "}
              <Link className="link" href="/rapport">
                Rapport
              </Link>
              .
            </p>
          </li>
          <li className="flex items-start gap-3.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-line bg-paper-2 font-display text-sm font-extrabold">
              4
            </span>
            <p className="text-ink-soft">
              Vil du ettergå rådataene? Alt bygger på Mattilsynets åpne datasett på{" "}
              <a className="link" href={DATASET_URL} target="_blank" rel="noopener noreferrer">
                data.norge.no
              </a>
              , tilgjengeliggjort under{" "}
              <a className="link" href={NLOD_URL} target="_blank" rel="noopener noreferrer">
                NLOD 2.0
              </a>
              .
            </p>
          </li>
        </ol>
      </section>

      <section className="space-y-4" aria-label="Spørsmål og svar">
        <h2 className="font-display text-2xl font-extrabold">Spørsmål og svar</h2>
        <div className="space-y-3">
          {FAQ.map((f) => (
            <article key={f.q} className="card space-y-2 p-5 sm:p-6">
              <h3 className="font-display text-lg font-extrabold">{f.q}</h3>
              <p className="text-ink-soft">{f.a}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="card space-y-2 p-5 sm:p-6">
        <h2 className="font-display text-xl font-extrabold">Fant du en feil?</h2>
        <p className="text-ink-soft">
          Står et sted på feil sted på kartet, eller har kjeden blitt feil? Send en e-post til{" "}
          <a className="link" href={`mailto:${KONTAKT_EPOST}`}>
            {KONTAKT_EPOST}
          </a>{" "}
          eller meld fra på{" "}
          <a className="link" href="https://github.com/JonasW04/smilefjeskart/issues" target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          . Spørsmål om selve tilsynet må rettes til{" "}
          <a className="link" href="https://www.mattilsynet.no/" target="_blank" rel="noopener noreferrer">
            Mattilsynet
          </a>
          .
        </p>
      </section>

      <section className="card flex flex-col justify-between gap-4 bg-paper-2 p-5 sm:flex-row sm:items-center sm:p-6" lang="en">
        <div className="space-y-1.5">
          <h2 className="font-display text-xl font-extrabold">In English</h2>
          <p className="max-w-xl text-sm text-ink-soft">
            Smilefjeskartet presents Mattilsynet&apos;s public restaurant and café hygiene inspection dataset across
            Norway, covering {a.antallTilsyn.toLocaleString("en-US")} inspections at{" "}
            {a.antallSteder.toLocaleString("en-US")} venues ({stederPaaKart.toLocaleString("en-US")} plotted on the
            map). Explore the interactive{" "}
            <Link className="link" href="/">
              map
            </Link>
            , compare{" "}
            <Link className="link" href="/kommune">
              municipalities
            </Link>
            , or browse{" "}
            <Link className="link" href="/siste">
              recent inspections
            </Link>{" "}
            before you dine.
          </p>
        </div>
        <Link href="/" className="btn shrink-0" lang="nb">
          🗺️ Til kartet
        </Link>
      </section>
    </div>
  );
}

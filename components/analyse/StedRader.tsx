import type { ReactNode } from "react";
import Smiley from "@/components/Smiley";
import { SMILE_LABEL, smileFromKarakter } from "@/lib/smile";
import type { SmileyKind } from "@/lib/smiley";

export type StedRad = {
  key: string;
  slug: string;
  navn: string;
  kind: SmileyKind;
  /** Skjermlesertekst for fjeset (brukes på <Smiley> når srTekst ikke er satt). */
  label?: string;
  /** Skjermlesertekst for utfall og tilsynstype; rendres i en sr-only-span og gjør <Smiley> aria-hidden. */
  srTekst?: string;
  /** Linje under navnet (adresse, kommune …). */
  under?: ReactNode;
  /** Siste tilsynsdato, rendret separat fra den avkortede adresselinjen. */
  dato?: string;
  /** ISO-dato (yyyy-mm-dd) for <time dateTime>. */
  datoIso?: string;
  /** Kort tall/dato til høyre. */
  meta?: string;
  metaTittel?: string;
};

/** Formaterer utfall og tilsynstype for skjermlesere og HTML-lesere (f.eks. «Smil, ordinært tilsyn»). */
export function tilsynSrTekst(karakter: number, oppfolging: boolean): string {
  const smil = smileFromKarakter(karakter);
  const utfall = smil ? SMILE_LABEL[smil] : "Ukjent";
  return `${utfall}, ${oppfolging ? "oppfølgingstilsyn" : "ordinært tilsyn"}`;
}

const KOLONNER = {
  1: "",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
} as const;

/**
 * Kompakt liste med steder, hvert med smilefjes og lenke til /sted/[slug].
 * Stilene ligger på <ul> (Tailwind-varianter for etterkommere), så hver rad er minimal markup –
 * viktig når Oslo har over tusen steder.
 */
export default function StedRader({ rader, kolonner = 1 }: { rader: StedRad[]; kolonner?: keyof typeof KOLONNER }) {
  return (
    <ul
      className={`grid gap-x-6 ${KOLONNER[kolonner]} [&_svg]:shrink-0 [&>li]:min-w-0 [&>li]:border-b [&>li]:border-line/10 [&_a]:-mx-2 [&_a]:flex [&_a]:items-center [&_a]:gap-2.5 [&_a]:rounded-xl [&_a]:px-2 [&_a]:py-1.5 [&_a:hover]:bg-accent-soft [&_a>span:not(.sr-only)]:min-w-0 [&_a>span:not(.sr-only)]:flex-1 [&_strong]:block [&_strong]:truncate [&_strong]:text-sm [&_strong]:font-semibold [&_a>span>span]:block [&_a>span>span]:truncate [&_a>span>span]:text-xs [&_a>span>span]:text-ink-soft [&_a>span>time]:block [&_a>span>time]:whitespace-nowrap [&_a>span>time]:text-xs [&_a>span>time]:tabular-nums [&_a>span>time]:text-ink-soft [&_small]:shrink-0 [&_small]:text-xs [&_small]:font-semibold [&_small]:tabular-nums [&_small]:text-ink-soft`}
    >
      {rader.map((r) => (
        <li key={r.key}>
          {/* Vanlig <a>: lange lister skal ikke forhåndslaste hundrevis av sider, og gir mindre RSC-payload. */}
          <a href={`/sted/${r.slug}`}>
            <Smiley kind={r.kind} size={24} label={r.srTekst ? undefined : r.label} />
            {r.srTekst && <span className="sr-only">{`${r.srTekst} `}</span>}
            <span>
              <strong>{r.navn}</strong>
              {r.under && " "}
              {r.under && <span>{r.under}</span>}
              {r.dato && " "}
              {r.dato && <time dateTime={r.datoIso}>{r.dato}</time>}
            </span>
            {r.meta && " "}
            {r.meta && <small {...(r.metaTittel ? { title: r.metaTittel } : {})}>{r.meta}</small>}
          </a>
        </li>
      ))}
    </ul>
  );
}

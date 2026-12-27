"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { StedApi } from "@/app/api/sted/[slug]/route";
import FordelingBar from "@/components/FordelingBar";
import Smiley from "@/components/Smiley";
import BildekortKnapp from "@/components/del/BildekortKnapp";
import DelKnapp from "@/components/del/DelKnapp";
import { varslingLenke } from "@/lib/deling";
import { SMILE_LABEL, smileFromKarakter, type Smile } from "@/lib/smile";
import { kindFromKarakter } from "@/lib/smiley";
import { andel, formatDato, prosent, tidSiden } from "@/lib/stats";

type Props = { slug: string; onLukk: () => void };

type Feil = null | "ikke-funnet" | "nettverk";
type Tilstand = { slug: string; data: StedApi | null; feil: Feil };

export default function StedPanel({ slug, onLukk }: Props) {
  const [tilstand, setTilstand] = useState<Tilstand>({ slug, data: null, feil: null });
  const [forsok, setForsok] = useState(0);
  const lukkRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/sted/${encodeURIComponent(slug)}`, { signal: ctrl.signal })
      .then(async (r) => {
        if (r.status === 404) {
          if (!ctrl.signal.aborted) setTilstand({ slug, data: null, feil: "ikke-funnet" });
          return;
        }
        if (!r.ok) throw new Error(String(r.status));
        const data: StedApi = await r.json();
        if (!ctrl.signal.aborted) setTilstand({ slug, data, feil: null });
      })
      .catch((e) => {
        if (e instanceof Error && e.name === "AbortError") return;
        if (!ctrl.signal.aborted) setTilstand({ slug, data: null, feil: "nettverk" });
      });
    return () => ctrl.abort();
  }, [slug, forsok]);

  useEffect(() => {
    lukkRef.current?.focus({ preventScroll: true });
  }, [slug]);

  const gjeldende: Tilstand = tilstand.slug === slug ? tilstand : { slug, data: null, feil: null };
  const d = gjeldende.data;
  const stedHref = `/sted/${encodeURIComponent(slug)}`;

  const provIgjen = () => {
    setTilstand({ slug, data: null, feil: null });
    setForsok((n) => n + 1);
  };

  return (
    <aside
      aria-label={d ? `Om ${d.navn}` : "Stedsinformasjon"}
      className="card absolute inset-x-2 bottom-2 z-20 max-h-[62%] overflow-y-auto p-4 sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-3 sm:max-h-[calc(100%-1.5rem)] sm:w-[380px] sm:p-5"
    >
      <button
        ref={lukkRef}
        type="button"
        onClick={onLukk}
        aria-label="Lukk"
        className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full border-2 border-line bg-card text-lg font-bold hover:bg-accent-soft"
      >
        ✕
      </button>

      {gjeldende.feil === "nettverk" && (
        <div className="space-y-3" role="alert">
          <p className="pr-10 font-semibold">Oi, klarte ikke å hente stedet akkurat nå.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn" onClick={provIgjen}>
              Prøv igjen
            </button>
            <Link href={stedHref} className="link text-sm">
              Åpne stedssiden →
            </Link>
          </div>
        </div>
      )}

      {gjeldende.feil === "ikke-funnet" && (
        <div className="space-y-3" role="status">
          <p className="pr-10 font-semibold">Vi fant ikke stedet på kartet med denne lenken.</p>
          <p className="text-sm text-ink-soft">
            Stedet kan ha fått en ny nettadresse.
          </p>
          <Link href={stedHref} className="btn btn-primary">
            Åpne stedssiden →
          </Link>
        </div>
      )}

      {!d && !gjeldende.feil && (
        <div className="animate-pulse space-y-3 pr-10" aria-busy="true" aria-label="Laster">
          <div className="h-16 w-16 rounded-full bg-paper-2" />
          <div className="h-6 w-3/4 rounded bg-paper-2" />
          <div className="h-4 w-1/2 rounded bg-paper-2" />
          <div className="h-20 rounded-xl bg-paper-2" />
        </div>
      )}

      {d && <Innhold d={d} />}
    </aside>
  );
}

function Innhold({ d }: { d: StedApi }) {
  const siste = d.tilsyn[d.tilsyn.length - 1];
  const sisteSmil = smileFromKarakter(siste.karakter);
  const visHistorikk = d.tilsyn.slice(-16);
  const egenAndel = andel(d.ordinaer, "smil");

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 pr-10">
        <span className="pop-in shrink-0" key={d.slug}>
          <Smiley kind={kindFromKarakter(siste.karakter)} size={64} label={sisteSmil ? SMILE_LABEL[sisteSmil] : "Ukjent"} />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-xl font-extrabold leading-tight">{d.navn}</h2>
          <p className="text-sm text-ink-soft">{d.adresse}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <span className="chip">{d.kategori}</span>
        {d.kjede && <span className="chip">🔗 {d.kjede}</span>}
      </div>

      <p className="text-sm">
        <strong>{sisteSmil ? SMILE_LABEL[sisteSmil] : "Ukjent"}</strong> ved siste tilsyn {formatDato(siste.dato)}{" "}
        <span className="text-ink-soft">({tidSiden(siste.dato)})</span>
        {siste.oppfolging && <span className="text-ink-soft">, et oppfølgingstilsyn</span>}.
      </p>

      {d.gammel && (
        <p role="status" className="rounded-xl bg-paper px-3 py-1.5 text-sm font-semibold">
          ⏳ Det er over to år siden forrige tilsyn – ting kan ha endret seg siden.
        </p>
      )}

      <div>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft">
          {d.tilsyn.length > visHistorikk.length ? `Siste ${visHistorikk.length} av ${d.tilsyn.length} tilsyn` : `Alle ${d.tilsyn.length} tilsyn`}
        </p>
        <ol className="flex flex-wrap gap-1" aria-label="Tilsynshistorikk, eldste først">
          {visHistorikk.map((t, i) => {
            const sm = smileFromKarakter(t.karakter);
            const tekst = `${formatDato(t.dato)}: ${sm ? SMILE_LABEL[sm] : "ukjent"}${t.oppfolging ? " (oppfølging)" : ""}`;
            return (
              <li key={i} title={tekst} className={t.oppfolging ? "opacity-60" : ""}>
                <Smiley kind={kindFromKarakter(t.karakter)} size={22} label={tekst} />
              </li>
            );
          })}
        </ol>
      </div>

      {d.ordinaer.total > 0 && (
        <div className="space-y-2 rounded-2xl bg-paper p-3">
          <FordelingBar fordeling={d.ordinaer} label="Ordinære tilsyn her" />
          <p className="text-xs text-ink-soft">
            {egenAndel < d.landAndelSmil - 0.15
              ? `Under snittet: ${prosent(egenAndel)} smil mot ${prosent(d.landAndelSmil)} i hele Norge.`
              : egenAndel >= d.landAndelSmil
                ? `Like bra som eller bedre enn snittet i Norge (${prosent(d.landAndelSmil)}).`
                : `Litt under snittet i Norge (${prosent(d.landAndelSmil)}).`}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href={`/sted/${d.slug}`} className="btn btn-primary">
          Se hele historikken →
        </Link>
        {/* Del stedssiden: den har eget delingsbilde og mer innhold enn en kartlenke. */}
        <DelKnapp key={`del-${d.slug}`} etikett="🔗 Del resultat" tittel={d.navn} tekst={delTekst(d.navn, sisteSmil)} url={`/sted/${encodeURIComponent(d.slug)}`} />
        <BildekortKnapp key={`kort-${d.slug}`} slug={d.slug} navn={d.navn} />
      </div>

      {d.lat !== null && d.lng !== null && (
        <Link href={varslingLenke({ lat: d.lat, lng: d.lng, navn: d.navn })} className="link inline-block text-sm">
          🔔 Varsle meg ved nytt tilsyn i nærheten →
        </Link>
      )}
    </div>
  );
}

function delTekst(navn: string, smil: Smile | null): string {
  return smil ? `${navn} fikk ${SMILE_LABEL[smil].toLowerCase()} ved siste tilsyn fra Mattilsynet.` : `Se tilsynene til ${navn} fra Mattilsynet.`;
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import FordelingBar from "@/components/FordelingBar";
import Smiley from "@/components/Smiley";
import BildekortKnapp from "@/components/del/BildekortKnapp";
import DelKnapp from "@/components/del/DelKnapp";
import KopierKnapp from "@/components/del/KopierKnapp";
import StedSpaakort from "@/components/prediksjon/StedSpaakort";
import FrivilligAnalyse from "@/components/sted/FrivilligAnalyse";
import Tidslinje from "@/components/sted/Tidslinje";
import { tall } from "@/lib/chart";
import { KATEGORI_EMOJI, KATEGORI_NAVN } from "@/lib/classify";
import { varslingLenke } from "@/lib/deling";
import { KATEGORI_TEKST } from "@/lib/lokal";
import { finnSted, getDatasett, getSteder, kjedeFordeling, kjedeSteder, kommuneFordeling, landFordeling, naermeste } from "@/lib/server/data";
import { kategoriSideFor, lokalUrlSti, strokSideFor } from "@/lib/server/lokal";
import { fylkeSlugFraNr, getOmrade, kommuneSlug } from "@/lib/server/omrader";
import { forhandsbygdeSteder, merkeEierLenke, merkeEierTekst, merkeMarkdown, merkeSnippet, stedBeskrivelse, stedBrodsmulerLd, stedLd, stedTittel } from "@/lib/seo";
import { KARAKTER_FORKLARING, SMILE_LABEL, TEMAER, isGraded, smileFromKarakter } from "@/lib/smile";
import { kindFromKarakter } from "@/lib/smiley";
import { andel, dagerMellom, fordeling, formatDato, ordinaereKarakterer, prosent, renRekke, sisteTilsyn, stedStats, tidSiden } from "@/lib/stats";
import type { Sted } from "@/lib/types";

type Params = { slug: string };

/** Så mange stedsider bygges ved deploy. Resten lages ved første besøk og caches til neste deploy. */
const FORHANDSBYGD = 250;

// Data oppdateres daglig via deploy, og hver deploy tømmer cachen. De sist inspiserte stedene bygges derfor på
// forhånd, så de som søkes opp mest etter et tilsyn ikke må lages på nytt ved første besøk.
export function generateStaticParams(): Params[] {
  return forhandsbygdeSteder(getSteder(), FORHANDSBYGD).map((slug) => ({ slug }));
}

const SITE = "https://smilefjeskartet.no";

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const funnet = finnSted(slug);
  // Et flyttet sted sendes videre av siden selv, så metadataene trengs ikke.
  if (!funnet || funnet.type === "flyttet") return { title: "Fant ikke stedet – Smilefjeskartet" };
  const s = funnet.sted;
  const title = stedTittel(s, getDatasett().generert.slice(0, 10));
  const description = `${funnet.type === "fjernet" ? "Ikke lenger i Mattilsynets smilefjesregister. " : ""}${stedBeskrivelse(s)}`;
  return {
    title,
    description,
    alternates: { canonical: `${SITE}/sted/${s.slug}` },
    openGraph: { title, description, url: `${SITE}/sted/${s.slug}`, type: "website", locale: "nb_NO", siteName: "Smilefjeskartet" },
    twitter: { card: "summary_large_image", title, description },
  };
}

const HERO_TEKST: Record<string, { tittel: string; undertekst: string; bg: string }> = {
  smil: { tittel: "Smil! 🎉", undertekst: "Kjøkkenet fikk godkjent ved siste tilsyn.", bg: "bg-smil-soft" },
  strek: { tittel: "Strekmunn 😬", undertekst: "Mattilsynet fant brudd som må følges opp.", bg: "bg-strek-soft" },
  sur: { tittel: "Sur munn! 🚨", undertekst: "Mattilsynet fant alvorlige brudd på regelverket.", bg: "bg-sur-soft" },
  ukjent: { tittel: "Ukjent", undertekst: "Siste tilsyn mangler karakter.", bg: "bg-ukjent-soft" },
};

export default async function StedSide({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const funnet = finnSted(slug);
  if (!funnet) notFound();
  // Samme tilsynsobjekt med nytt navn eller poststed: Google skal flytte rangeringen til den nye adressen.
  if (funnet.type === "flyttet") permanentRedirect(`/sted/${funnet.slug}`);
  const s = funnet.sted;
  // Borte fra Mattilsynets data. Siden beholdes med siste kjente historikk, siden folk fortsatt søker på stedet.
  const fjernet = funnet.type === "fjernet" ? funnet.fjernet : null;

  const iDag = getDatasett().generert.slice(0, 10);
  const siste = sisteTilsyn(s);
  const kind = kindFromKarakter(siste.karakter);
  const hero = HERO_TEKST[kind];
  const stats = stedStats(s);
  const gammel = dagerMellom(siste.dato, iDag) > 730;
  const nabo = naermeste(s, 6);
  const kjede = s.kjedeSlug ? kjedeSteder(s.kjedeSlug).filter((k) => k.id !== s.id) : [];
  const egen = fordeling(ordinaereKarakterer(s));
  const land = landFordeling();
  const egenAndel = andel(egen, "smil");
  const landAndel = andel(land, "smil");
  const innsikt =
    egen.total >= 3 && egenAndel <= landAndel - 0.15
      ? `Men: bare ${prosent(egenAndel)} av de ordinære tilsynene her har endt med smil. Snittet i Norge er ${prosent(landAndel)}.`
      : egen.total >= 4 && egen.smil === egen.total
        ? `Feilfri rekke: alle ${egen.total} ordinære tilsyn har gitt smil. 🏆`
        : null;
  const kSlug = kommuneSlug(s.kommunenr);
  const fSlug = fylkeSlugFraNr(s.fylkenr);
  const kjedeSide = s.kjedeSlug ? getOmrade("kjede", s.kjedeSlug) : null;
  const kategoriSide = kategoriSideFor(s.kommunenr, s.kategori);
  const strokSide = strokSideFor(s);
  const rekke = renRekke(s, iDag);
  const merkeAlt = `Smilefjes-merke for ${s.navn}: ${kind === "ukjent" ? "ukjent" : SMILE_LABEL[kind].toLowerCase()}`;
  const smil = smileFromKarakter(siste.karakter);
  const delTekst = smil ? `${s.navn} fikk ${SMILE_LABEL[smil].toLowerCase()} ved siste tilsyn fra Mattilsynet.` : `Se tilsynene til ${s.navn} fra Mattilsynet.`;
  const kjedeRate = (k: Sted) => {
    const f = fordeling(ordinaereKarakterer(k));
    return f.total ? andel(f, "smil") : -1;
  };

  return (
    <article className="space-y-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(stedLd(s)).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(stedBrodsmulerLd(s, fSlug, kSlug)).replace(/</g, "\\u003c") }} />

      <nav aria-label="Brødsmuler" className="text-sm font-semibold text-ink-soft">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li><Link className="hover:text-ink" href="/">Kart</Link></li>
          {s.fylke && (<><li aria-hidden>›</li><li>{fSlug ? <Link className="hover:text-ink" href={`/fylke/${fSlug}`}>{s.fylke}</Link> : s.fylke}</li></>)}
          {s.kommune && s.kommune !== s.fylke && (<><li aria-hidden>›</li><li>{kSlug ? <Link className="hover:text-ink" href={`/kommune/${kSlug}`}>{s.kommune}</Link> : s.kommune}</li></>)}
          <li aria-hidden>›</li>
          <li aria-current="page" className="text-ink">{s.navn}</li>
        </ol>
      </nav>

      {fjernet && (
        <p role="status" className="card bg-paper-2 p-4 font-semibold">
          🚪 {s.navn} er ikke lenger med i Mattilsynets smilefjesregister, og har manglet i dataene siden {formatDato(fjernet)}. Stedet kan
          være nedlagt eller ha byttet eier. Historikken under er den siste vi har.
        </p>
      )}

      {/* Hero */}
      <section className={`card relative overflow-hidden ${hero.bg} p-5 sm:p-8`}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-8">
          <div className="pop-in shrink-0 -rotate-6">
            <Smiley kind={kind} size={132} label={kind === "ukjent" ? "Ukjent karakter" : SMILE_LABEL[kind]} />
          </div>
          <div className="min-w-0 space-y-3">
            <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              {s.navn}
              <span className="mt-1 block font-sans text-base font-bold tracking-normal text-ink-soft sm:text-lg">
                Smilefjes og tilsyn fra Mattilsynet
              </span>
            </h1>
            <p className="text-lg text-ink-soft">
              {[s.adresse, [s.postnr, s.poststed].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
            </p>
            <div className="flex flex-wrap gap-2">
              {kategoriSide ? (
                <Link className="chip" href={lokalUrlSti(kategoriSide)} title={`Alle ${KATEGORI_TEKST[kategoriSide.kategori!].ubestemt} i ${kategoriSide.kommune.navn}`}>
                  {KATEGORI_EMOJI[s.kategori]} {KATEGORI_NAVN[s.kategori]}
                </Link>
              ) : (
                <span className="chip">{KATEGORI_EMOJI[s.kategori]} {KATEGORI_NAVN[s.kategori]}</span>
              )}
              {s.kjede && (kjedeSide ? <Link className="chip" href={`/kjede/${kjedeSide.slug}`}>🔗 {s.kjede}</Link> : <span className="chip">🔗 {s.kjede}</span>)}
              {s.kommune && (kSlug ? <Link className="chip" href={`/kommune/${kSlug}`}>📍 {s.kommune}</Link> : <span className="chip">📍 {s.kommune}</span>)}
              {strokSide && <Link className="chip" href={lokalUrlSti(strokSide)}>🏘️ {strokSide.navn}</Link>}
              {s.orgnr && (
                <a className="chip" href={`https://virksomhet.brreg.no/oppslag/enheter/${s.orgnr}`} target="_blank" rel="noopener noreferrer">
                  🏢 Org.nr {s.orgnr}
                </a>
              )}
            </div>
          </div>
        </div>
        <div className="mt-6 grid gap-3 border-t-2 border-dashed border-line/40 pt-5 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="font-display text-2xl font-extrabold">{hero.tittel}</p>
            <p className="text-ink-soft">
              {hero.undertekst} Siste tilsyn: <strong className="text-ink">{formatDato(siste.dato)}</strong> ({tidSiden(siste.dato, new Date(iDag))})
              {siste.oppfolging && " – et oppfølgingstilsyn"}.
            </p>
            {innsikt && <p className="mt-2 font-semibold">{innsikt}</p>}
            {gammel && (
              <p className="mt-2 inline-block rounded-xl bg-card/70 px-3 py-1.5 text-sm font-semibold">
                ⏳ Det er over to år siden forrige tilsyn – ting kan ha endret seg siden.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3 sm:items-end">
            <div className="flex flex-wrap gap-2 sm:justify-end">
              {s.lat !== null && !fjernet && (
                <Link href={`/?sted=${encodeURIComponent(s.slug)}`} className="btn btn-primary">
                  🗺️ Vis på kartet
                </Link>
              )}
              <DelKnapp etikett="🔗 Del resultat" tittel={s.navn} tekst={delTekst} url={`/sted/${s.slug}`} />
              {!fjernet && <BildekortKnapp slug={s.slug} navn={s.navn} />}
            </div>
            {s.lat !== null && s.lng !== null && (
              <Link href={varslingLenke({ lat: s.lat, lng: s.lng, navn: s.navn })} className="link text-sm">
                🔔 Varsle meg ved nytt tilsyn i nærheten →
              </Link>
            )}
          </div>
        </div>
      </section>

      <FrivilligAnalyse key={s.slug} aktiv={!fjernet} />

      {rekke && !fjernet && (
        <section className="card flex flex-col gap-4 bg-smil-soft p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6" aria-labelledby="eier-tittel">
          <span className="pop-in shrink-0 rotate-3 text-5xl" aria-hidden>🏆</span>
          <div className="min-w-0 flex-1 space-y-2">
            <h2 id="eier-tittel" className="font-display text-xl font-extrabold sm:text-2xl">
              Driver du dette stedet? 100 % smil siden {rekke.siden} – vis merket på nettsiden din
            </h2>
            <p className="text-sm text-ink-soft">
              {rekke.ordinaere} ordinære tilsyn på rad har endt med smil. Merket er gratis, oppdaterer seg selv etter hvert tilsyn
              og lenker gjestene rett hit.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a href="#merke" className="btn btn-primary text-sm">
                🏷️ Hent merket
              </a>
              <DelKnapp
                etikett="📨 Del merke-lenke til eier"
                className="btn text-sm"
                tittel={`Smilefjes-merke for ${s.navn}`}
                tekst={merkeEierTekst(s, rekke.siden)}
                url={merkeEierLenke(s)}
                kopierTekst
              />
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="shrink-0 self-start sm:self-center" src={`/sted/${s.slug}/merke.png`} alt={merkeAlt} width={220} height={56} />
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* Tema for tema */}
          <section className="card p-5 sm:p-6" aria-labelledby="tema-tittel">
            <h2 id="tema-tittel" className="font-display text-2xl font-extrabold">Tema for tema</h2>
            <p className="mb-4 text-sm text-ink-soft">
              Mattilsynet vurderer fire områder. Det dårligste området bestemmer smilefjeset.
            </p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {TEMAER.map((tema, i) => {
                const k = siste.temaer[i];
                return (
                  <li key={tema.key} className="flex gap-3 rounded-2xl border-2 border-line/20 bg-paper p-3">
                    {isGraded(k) ? <Smiley kind={kindFromKarakter(k)} size={40} /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-dashed border-line/40 text-lg" aria-hidden>–</span>}
                    <div>
                      <p className="font-bold">{tema.navn}</p>
                      <p className="text-sm text-ink-soft">{KARAKTER_FORKLARING[k] ?? "Ingen vurdering registrert."}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Historikk */}
          <section className="card p-5 sm:p-6" aria-labelledby="historikk-tittel">
            <h2 id="historikk-tittel" className="font-display text-2xl font-extrabold">Historikken</h2>
            <p className="mb-4 text-sm text-ink-soft">
              {stats.antall} tilsyn siden {formatDato(stats.forste)}
              {stats.antallOppfolging > 0 && `, hvorav ${stats.antallOppfolging} oppfølging${stats.antallOppfolging > 1 ? "er" : ""}`}.
            </p>
            <Tidslinje tilsyn={s.tilsyn} iDag={iDag} />
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-line">
                    <th scope="col" className="py-2 pr-3">Dato</th>
                    <th scope="col" className="py-2 pr-3">Resultat</th>
                    {TEMAER.map((t) => (
                      <th key={t.key} scope="col" className="hidden py-2 pr-3 sm:table-cell" title={t.navn}>{t.kort}</th>
                    ))}
                    <th scope="col" className="py-2">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {[...s.tilsyn].reverse().map((t, i) => {
                    const sm = smileFromKarakter(t.karakter);
                    return (
                      <tr key={i} className="border-b border-line/15">
                        <td className="py-2 pr-3 tabular-nums">{formatDato(t.dato)}</td>
                        <td className="py-2 pr-3">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <Smiley kind={kindFromKarakter(t.karakter)} size={20} />
                            {sm ? SMILE_LABEL[sm] : "Ukjent"}
                          </span>
                        </td>
                        {t.temaer.map((k, j) => (
                          <td key={j} className="hidden py-2 pr-3 sm:table-cell">
                            {isGraded(k) ? <Smiley kind={kindFromKarakter(k)} size={18} label={`${TEMAER[j].navn}: karakter ${k}`} /> : <span className="text-ink-soft" title={KARAKTER_FORKLARING[k]}>–</span>}
                          </td>
                        ))}
                        <td className="py-2 text-ink-soft">{t.oppfolging ? "Oppfølging" : "Ordinært"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          <section className="card p-5" aria-labelledby="fakta-tittel">
            <h2 id="fakta-tittel" className="font-display text-xl font-extrabold">Kort fortalt</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              <Fakta tall={String(stats.antall)} tekst="tilsyn totalt" />
              <Fakta tall={`${egen.smil}/${egen.total}`} tekst="ordinære tilsyn med smil" />
              <Fakta tall={String(stats.fordeling.sur)} tekst={stats.fordeling.sur === 1 ? "sur munn" : "sure munner"} />
              <Fakta tall={String(stats.lengsteSmilRekke)} tekst="smil på rad (rekord)" />
            </dl>
          </section>

          <section className="card space-y-4 p-5" aria-labelledby="sammenlign-tittel">
            <h2 id="sammenlign-tittel" className="font-display text-xl font-extrabold">Sånn er det ellers</h2>
            <p className="text-sm text-ink-soft">
              Utfall av ordinære tilsyn siden 2016. Oppfølgingstilsyn er holdt utenfor, siden nesten alle ender med smil.
            </p>
            {egen.total > 0 && <FordelingBar fordeling={egen} label={s.navn} />}
            {s.kjedeSlug && <FordelingBar fordeling={kjedeFordeling(s.kjedeSlug)} label={`Hele ${s.kjede}`} compact />}
            {s.kommunenr && <FordelingBar fordeling={kommuneFordeling(s.kommunenr)} label={s.kommune ?? "Kommunen"} compact />}
            <FordelingBar fordeling={land} label="Hele Norge" compact />
          </section>

          <StedSpaakort slug={s.slug} />

          {nabo.length > 0 && (
            <section className="card p-5" aria-labelledby="naer-tittel">
              <h2 id="naer-tittel" className="font-display text-xl font-extrabold">Naboene</h2>
              <ul className="mt-3 space-y-1">
                {nabo.map(({ sted, km }) => (
                  <StedLenke key={sted.id} sted={sted} meta={km < 0.03 ? "samme adresse" : km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace(".", ",")} km`} />
                ))}
              </ul>
              {(kategoriSide || strokSide) && (
                <ul className="mt-3 space-y-1 text-sm">
                  {kategoriSide && (
                    <li>
                      <Link className="link" href={lokalUrlSti(kategoriSide)}>
                        Alle {tall(kategoriSide.steder.length)} {KATEGORI_TEKST[kategoriSide.kategori!].ubestemt} i {kategoriSide.kommune.navn} →
                      </Link>
                    </li>
                  )}
                  {strokSide && (
                    <li>
                      <Link className="link" href={lokalUrlSti(strokSide)}>
                        Alle {tall(strokSide.steder.length)} steder {strokSide.strok!.iNavn} →
                      </Link>
                    </li>
                  )}
                </ul>
              )}
            </section>
          )}

          {kjede.length > 0 && (
            <section className="card p-5" aria-labelledby="kjede-tittel">
              <h2 id="kjede-tittel" className="font-display text-xl font-extrabold">
                Resten av {kjedeSide ? <Link className="hover:text-accent hover:underline" href={`/kjede/${kjedeSide.slug}`}>{s.kjede}</Link> : s.kjede}
              </h2>
              <p className="mt-1 text-sm text-ink-soft">
                {kjede.length} andre steder. Sortert etter andel ordinære tilsyn med smil.
              </p>
              <ul className="mt-3 space-y-1">
                {kjede
                  .map((k) => ({ k, rate: kjedeRate(k) }))
                  .sort((a, b) => b.rate - a.rate || a.k.navn.localeCompare(b.k.navn, "nb"))
                  .slice(0, 6)
                  .map(({ k, rate }) => (
                    <StedLenke key={k.id} sted={k} meta={rate >= 0 ? prosent(rate) : "–"} />
                  ))}
              </ul>
              {kjedeSide && (
                <Link className="link mt-3 inline-block text-sm" href={`/kjede/${kjedeSide.slug}`}>
                  Se alle {kjedeSide.steder.length} steder og utviklingen →
                </Link>
              )}
            </section>
          )}

          {!fjernet && (
            <section id="merke" className="card scroll-mt-24 space-y-3 p-5" aria-labelledby="merke-tittel">
              <h2 id="merke-tittel" className="font-display text-xl font-extrabold">Vis smilefjeset på nettsiden din</h2>
              <p className="text-sm text-ink-soft">Driver du {s.navn}? Lim inn koden under på nettsiden deres. Merket oppdaterer seg selv når det kommer nye tilsyn.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/sted/${s.slug}/merke.png`} alt={merkeAlt} width={220} height={56} loading="lazy" />
              <Snutt tittel="HTML" kode={merkeSnippet(s)} />
              <Snutt tittel="Markdown" kode={merkeMarkdown(s)} />
              <p className="text-xs text-ink-soft">
                WordPress: lim inn HTML-koden i en «Egendefinert HTML»-blokk. Squarespace: bruk en «Code»-blokk. Wix: «Bygg inn
                HTML». Merket lenker til smilefjeskartet.no, så gjestene kan se hele historikken.
              </p>
              <DelKnapp
                etikett="📨 Del merke-lenke til eier"
                className="btn text-sm"
                tittel={`Smilefjes-merke for ${s.navn}`}
                tekst={merkeEierTekst(s, rekke?.siden ?? null)}
                url={merkeEierLenke(s)}
                kopierTekst
              />
            </section>
          )}
        </aside>
      </div>
    </article>
  );
}

function Snutt({ tittel, kode }: { tittel: string; kode: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">{tittel}</p>
        <KopierKnapp tekst={kode} etikett={`📋 Kopier ${tittel}`} className="px-3 py-1" />
      </div>
      <pre className="select-all overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-paper p-3 text-xs"><code>{kode}</code></pre>
    </div>
  );
}

function Fakta({ tall, tekst }: { tall: string; tekst: string }) {
  return (
    <div className="rounded-2xl bg-paper p-3">
      <dt className="sr-only">{tekst}</dt>
      <dd>
        <span className="block font-display text-2xl font-extrabold tabular-nums">{tall}</span>
        <span className="text-xs font-semibold text-ink-soft" aria-hidden>{tekst}</span>
      </dd>
    </div>
  );
}

function StedLenke({ sted, meta }: { sted: Sted; meta: string }) {
  return (
    <li>
      <Link href={`/sted/${sted.slug}`} className="-mx-2 flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-accent-soft">
        <Smiley kind={kindFromKarakter(sisteTilsyn(sted).karakter)} size={24} />
        <span className="min-w-0 flex-1 truncate font-semibold">{sted.navn}</span>
        <span className="shrink-0 text-xs tabular-nums text-ink-soft">{meta}</span>
      </Link>
    </li>
  );
}

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AnalysePage from "@/app/(site)/analyse/page";
import SisteSide from "@/app/(site)/siste/page";
import LokalSide from "@/components/analyse/LokalSide";
import OmradeSide from "@/components/analyse/OmradeSide";
import StedRader, { tilsynSrTekst } from "@/components/analyse/StedRader";
import StederSide from "@/components/analyse/StederSide";
import { TilsynListe } from "@/components/analyse/TilsynListe";
import { getLokalSide } from "@/lib/server/lokal";
import { getOmrade, stedTupler, type Omrade } from "@/lib/server/omrader";
import { filtrerSteder, stedRad } from "@/lib/stedliste";
import type { Sted, Tilsyn } from "@/lib/types";

const VERDICT_PREFIX_RE = /^(Smil|Strekmunn|Sur munn|Ukjent), (ordinært tilsyn|oppfølgingstilsyn) /;
const INSPECTION_TYPE_RE = /(ordinært tilsyn|oppfølgingstilsyn|\boppfølging\b)/gi;

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function stripTagsToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<\/(strong|span|small|a)>/g, "</$1> ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

/** Beregner tilgjengelig lenkenavn fra SSR-HTML ved å fjerne aria-hidden-elementer. */
function accessibleLinkName(liHtml: string): string {
  const anchorMatch = liHtml.match(/<a\b[^>]*>([\s\S]*?)<\/a>/);
  expect(anchorMatch).not.toBeNull();
  let inner = anchorMatch![1];
  inner = inner.replace(/<svg\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>/g, "");
  let prev = "";
  while (prev !== inner) {
    prev = inner;
    inner = inner.replace(/<span\b[^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, "");
  }
  return stripTagsToText(inner);
}

/** Beregner synlig tekst (uten sr-only og svg) for å bekrefte at oppsettet er uendret. */
function visibleLinkText(liHtml: string): string {
  const anchorMatch = liHtml.match(/<a\b[^>]*>([\s\S]*?)<\/a>/);
  expect(anchorMatch).not.toBeNull();
  const inner = anchorMatch![1]
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/g, "")
    .replace(/<span\b[^>]*class="sr-only"[^>]*>[\s\S]*?<\/span>/g, "");
  return stripTagsToText(inner);
}

function listItems(sectionHtml: string): string[] {
  return [...sectionHtml.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
}

function assertSingleVerdictAndType(liHtml: string, { allowStreakCount = false }: { allowStreakCount?: boolean } = {}) {
  expect(liHtml.match(/<a /g)).toHaveLength(1);
  expect(liHtml).toContain('aria-hidden="true"');
  expect(liHtml).not.toContain("aria-label=");

  const name = accessibleLinkName(liHtml);
  const match = name.match(VERDICT_PREFIX_RE);
  expect(match, `Mangler utfall og tilsynstype i tilgjengelig navn: "${name}"`).not.toBeNull();

  // Fjern stedsnavnet før vi sjekker duplikater (et spisested kan hete noe med «Smil»).
  const venueName = stripTagsToText(liHtml.match(/<strong[^>]*>([\s\S]*?)<\/strong>/)?.[1] ?? "");
  let withoutVenue = venueName ? name.replace(venueName, " ") : name;
  if (allowStreakCount) {
    // «sur 2016 → 9 smil» er antall smil på rad, ikke gjentatt utfall.
    withoutVenue = withoutVenue.replace(/→\s*\d+\s+smil\b/gi, "");
  }

  const typeMatches = withoutVenue.match(INSPECTION_TYPE_RE) ?? [];
  expect(typeMatches, `Forventet nøyaktig én tilsynstype i "${name}"`).toHaveLength(1);

  const currentVerdict = match![1];
  const verdictRe = new RegExp(`\\b${currentVerdict.replace(/ /g, "\\s+")}\\b`, "gi");
  const verdictMatches = withoutVenue.match(verdictRe) ?? [];
  expect(verdictMatches, `Forventet nøyaktig ett nåværende utfall (${currentVerdict}) i "${name}"`).toHaveLength(1);

  return name;
}

function makeSted(id: string, navn: string, tilsyn: Tilsyn[], overrides: Partial<Sted> = {}): Sted {
  return {
    id,
    slug: id,
    navn,
    orgnr: null,
    adresse: "Storgata 1",
    postnr: "7010",
    poststed: "Trondheim",
    kommunenr: "5001",
    kommune: "Trondheim",
    fylkenr: "50",
    fylke: "Trøndelag",
    kategori: "restaurant",
    kjede: null,
    kjedeSlug: null,
    lng: 10.4,
    lat: 63.4,
    tilsyn,
    ...overrides,
  };
}

describe("StedRader skjermlesertekst for utfall og tilsynstype", () => {
  it("formaterer bokmålsutfall og tilsynstype for alle karakterer", () => {
    expect(tilsynSrTekst(0, false)).toBe("Smil, ordinært tilsyn");
    expect(tilsynSrTekst(1, true)).toBe("Smil, oppfølgingstilsyn");
    expect(tilsynSrTekst(2, false)).toBe("Strekmunn, ordinært tilsyn");
    expect(tilsynSrTekst(3, true)).toBe("Sur munn, oppfølgingstilsyn");
    expect(tilsynSrTekst(-1, false)).toBe("Ukjent, ordinært tilsyn");
    expect(tilsynSrTekst(5, true)).toBe("Ukjent, oppfølgingstilsyn");
  });

  it("rendrer sr-only-span og gjør Smiley aria-hidden når srTekst er satt (unngår dobbeltopplesing)", () => {
    const html = renderToStaticMarkup(
      <StedRader
        rader={[
          {
            key: "1",
            slug: "cafe-bolgen",
            navn: "Café Bølgen",
            kind: "smil",
            label: "Smil",
            srTekst: tilsynSrTekst(0, false),
            under: "Strandgata 1",
            meta: "22. des. 2025",
          },
          {
            key: "2",
            slug: "kebab-hjornet",
            navn: "Kebabhjørnet",
            kind: "sur",
            label: "Sur munn",
            under: "Torget 2",
            meta: "1/4",
          },
        ]}
      />,
    );

    const items = listItems(html);
    expect(items).toHaveLength(2);

    expect(accessibleLinkName(items[0])).toBe("Smil, ordinært tilsyn Café Bølgen Strandgata 1 22. des. 2025");
    expect(visibleLinkText(items[0])).toBe("Café Bølgen Strandgata 1 22. des. 2025");
    expect(items[0]).toContain('aria-hidden="true"');
    expect(items[0]).not.toContain("aria-label=");
    expect(items[0].match(/<a /g)).toHaveLength(1);

    // Rad uten srTekst: beholder aria-label på Smiley som før
    expect(items[1]).not.toContain("sr-only");
    expect(items[1]).toContain('role="img" aria-label="Sur munn"');
    expect(items[1].match(/<a /g)).toHaveLength(1);
  });

  it("bruker tilsynet for den viste datoen i TilsynListe, også når samme sted har to ulike tilsyn", () => {
    const tidligOrdinaer: Tilsyn = { dato: "2025-11-05", karakter: 3, oppfolging: false, temaer: [3, 0, 0, 0] };
    const senereOppfolging: Tilsyn = { dato: "2025-11-28", karakter: 0, oppfolging: true, temaer: [0, 0, 0, 0] };
    const sted = makeSted("bistro-nord", "Bistro Nord", [tidligOrdinaer, senereOppfolging], { adresse: "Fjordgata 12" });

    const html = renderToStaticMarkup(
      <TilsynListe
        liste={[
          { sted, tilsyn: tidligOrdinaer },
          { sted, tilsyn: senereOppfolging },
        ]}
      />,
    );

    const items = listItems(html);
    expect(items).toHaveLength(2);
    expect(assertSingleVerdictAndType(items[0])).toBe("Sur munn, ordinært tilsyn Bistro Nord Fjordgata 12 5. nov. 2025");
    expect(assertSingleVerdictAndType(items[1])).toBe("Smil, oppfølgingstilsyn Bistro Nord Fjordgata 12 28. nov. 2025");
  });

  it("fører siste tilsyns type gjennom stedTupler, søk og paginerte stedsider uten å endre poengsum", () => {
    const oppfolgingSted = makeSted(
      "alpha-bistro",
      "Alpha Bistro",
      [
        { dato: "2025-10-01", karakter: 3, oppfolging: false, temaer: [3, 0, 0, 0] },
        { dato: "2025-10-20", karakter: 0, oppfolging: true, temaer: [0, 0, 0, 0] },
      ],
      { adresse: "Kongens gate 5" },
    );
    const ordinaertSted = makeSted(
      "beta-kafe",
      "Beta Kafé",
      [
        { dato: "2025-09-01", karakter: 0, oppfolging: true, temaer: [0, 0, 0, 0] },
        { dato: "2025-11-01", karakter: 2, oppfolging: false, temaer: [2, 0, 0, 0] },
      ],
      { adresse: "Munkegata 8" },
    );

    const omrade: Omrade = {
      type: "kommune",
      id: "5001",
      slug: "trondheim",
      navn: "Trondheim",
      visningsnavn: "Trondheim",
      fylke: "Trøndelag",
      fylkeSlug: "trondelag",
      steder: [oppfolgingSted, ordinaertSted],
      ordinaer: { total: 2, smil: 0, strek: 1, sur: 1 },
      tilsyn: 4,
    };

    const tupler = stedTupler(omrade);
    expect(tupler).toEqual([
      ["alpha-bistro", "Alpha Bistro", "smil", "Kongens gate 5", "0/1", true, "2025-10-20"],
      ["beta-kafe", "Beta Kafé", "strek", "Munkegata 8", "0/1", false, "2025-11-01"],
    ]);

    // Søk bevarer oppfølgingstypen og siste tilsynsdato
    const treff = filtrerSteder(tupler, "alpha");
    expect(treff).toHaveLength(1);
    const sokHtml = renderToStaticMarkup(<StedRader rader={treff.map(stedRad)} />);
    expect(assertSingleVerdictAndType(listItems(sokHtml)[0])).toBe("Smil, oppfølgingstilsyn Alpha Bistro Kongens gate 5 20. okt. 2025 0/1");

    // Paginert stedside bruker samme tupler og gir komplett tilgjengelig lenkenavn
    const sideHtml = renderToStaticMarkup(<StederSide o={omrade} side={1} />);
    const sideMatch = sideHtml.match(/<section[^>]*id="steder"[\s\S]*?<\/section>/);
    expect(sideMatch).not.toBeNull();
    const sideItems = listItems(sideMatch![0]);
    expect(sideItems).toHaveLength(2);
    expect(assertSingleVerdictAndType(sideItems[0])).toBe("Smil, oppfølgingstilsyn Alpha Bistro Kongens gate 5 20. okt. 2025 0/1");
    expect(assertSingleVerdictAndType(sideItems[1])).toBe("Strekmunn, ordinært tilsyn Beta Kafé Munkegata 8 1. nov. 2025 0/1");
  });

  it("gir nøyaktig ett utfall og én tilsynstype i alle kompakte lister på /kommune/trondheim", () => {
    const trondheim = getOmrade("kommune", "trondheim");
    expect(trondheim).not.toBeNull();

    const html = renderToStaticMarkup(<OmradeSide o={trondheim!} />);

    for (const id of ["anmerkninger", "nylig", "gjengangere", "steder"]) {
      const sectionMatch = html.match(new RegExp(`<section[^>]*id="${id}"[\\s\\S]*?<\\/section>`));
      expect(sectionMatch, `Fant ikke seksjonen #${id}`).not.toBeNull();
      const items = listItems(sectionMatch![0]);
      expect(items.length, `Forventet rader i #${id}`).toBeGreaterThan(0);
      for (const item of items) {
        assertSingleVerdictAndType(item);
      }
    }
  });

  it("sjekker Siste 7 dager-seksjonen og StedListe-kortene direkte på /analyse", () => {
    const html = renderToStaticMarkup(<AnalysePage />);

    for (const heading of ["Comeback-kids", "Feilfrie veteraner", "Gjengangerne"]) {
      const cardMatch = html.match(
        new RegExp(`<div class="card p-5"><h3[^>]*>(?:(?!<\\/h3>)[\\s\\S])*?${heading}<\\/h3>[\\s\\S]*?<\\/ul><\\/div><\\/div>`),
      );
      expect(cardMatch, `Fant ikke kortet ${heading}`).not.toBeNull();
      const items = listItems(cardMatch![0]);
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        assertSingleVerdictAndType(item, { allowStreakCount: heading === "Comeback-kids" });
      }
    }

    const siste7Match = html.match(/<section[^>]*id="siste"[\s\S]*?<\/section>/);
    expect(siste7Match, "Fant ikke seksjonen #siste (Siste 7 dager)").not.toBeNull();
    const siste7Items = listItems(siste7Match![0]);
    expect(siste7Items.length).toBeGreaterThan(0);
    for (const item of siste7Items) {
      assertSingleVerdictAndType(item);
    }
  });

  it("gir nøyaktig ett utfall og én tilsynstype i alle seksjoner på /siste uten å endre synlig oppsett", () => {
    const html = renderToStaticMarkup(<SisteSide />);

    for (const id of ["sur", "comebacks", "strek", "nye"]) {
      const sectionMatch = html.match(new RegExp(`<section[^>]*id="${id}"[\\s\\S]*?<\\/section>`));
      expect(sectionMatch, `Fant ikke seksjonen #${id}`).not.toBeNull();
      const items = listItems(sectionMatch![0]);
      for (const item of items) {
        assertSingleVerdictAndType(item);
      }
    }

    const dagForDagMatch = html.match(/<section[^>]*id="dag-for-dag"[\s\S]*?<\/section>(?=<section[^>]*id="kilde-og-metode")/);
    expect(dagForDagMatch).not.toBeNull();
    const items = listItems(dagForDagMatch![0]);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      assertSingleVerdictAndType(item);
    }

    expect(dagForDagMatch![0]).toContain("ordinært tilsyn");
    expect(html).toContain("inkl. oppfølging");
  });

  it("gir nøyaktig ett utfall og én tilsynstype i sorterbar stedsliste på lokale kategori- og strøksider", () => {
    for (const [kommune, slug] of [
      ["oslo", "pizza"],
      ["oslo", "grunerlokka"],
    ] as const) {
      const side = getLokalSide(kommune, slug);
      expect(side, `Fant ikke /kommune/${kommune}/${slug}`).not.toBeNull();

      const html = renderToStaticMarkup(<LokalSide side={side!} />);
      const sectionMatch = html.match(/<section[^>]*id="steder"[\s\S]*?<\/section>/);
      expect(sectionMatch, `Fant ikke #steder på /kommune/${kommune}/${slug}`).not.toBeNull();

      const items = listItems(sectionMatch![0]);
      expect(items.length).toBe(side!.steder.length);

      let harOrdinaer = false;
      let harOppfolging = false;
      for (const item of items) {
        const name = assertSingleVerdictAndType(item);
        if (name.includes("ordinært tilsyn")) harOrdinaer = true;
        if (name.includes("oppfølgingstilsyn")) harOppfolging = true;
      }
      expect(harOrdinaer).toBe(true);
      expect(harOppfolging).toBe(true);
    }
  });
});

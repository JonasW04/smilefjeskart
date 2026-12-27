import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import OmradeSide from "@/components/analyse/OmradeSide";
import StederSide from "@/components/analyse/StederSide";
import { tall } from "@/lib/chart";
import { getDatasett } from "@/lib/server/data";
import { getOmrade, kommuner, sluttDato, stedTupler, type Omrade } from "@/lib/server/omrader";
import { andel, formatDato, prosent } from "@/lib/stats";
import { HELE_LISTA_MAKS, sideUtsnitt } from "@/lib/stedliste";
import type { Sted, Tilsyn } from "@/lib/types";

const DATASET_CAVEAT = "Steder som ikke lenger er i datasettet, er ikke med. Det betyr ikke nødvendigvis at de er lagt ned.";
const DATE_EXPLANATION = "Fjeset og datoen viser siste tilsyn, også oppfølgingstilsyn";

function extractTag(html: string, tag: string): string {
  const match = html.match(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*<\\/${tag}>`));
  expect(match, `Fant ikke <${tag}>`).not.toBeNull();
  return match![0];
}

function listItems(sectionHtml: string): string[] {
  return [...sectionHtml.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
}

function lokalPeriode(steder: readonly Sted[]): { forste: string; siste: string } {
  let forste = "";
  let siste = "";
  for (const s of steder) {
    for (const t of s.tilsyn) {
      if (!forste || t.dato < forste) forste = t.dato;
      if (!siste || t.dato > siste) siste = t.dato;
    }
  }
  return { forste, siste };
}

function makeSted(id: string, navn: string, tilsyn: Tilsyn[], overrides: Partial<Sted> = {}): Sted {
  return {
    id,
    slug: id,
    navn,
    orgnr: null,
    adresse: "Storgata 1",
    postnr: "4006",
    poststed: "Fjordby",
    kommunenr: "1199",
    kommune: "Fjordby",
    fylkenr: "11",
    fylke: "Rogaland",
    kategori: "restaurant",
    kjede: null,
    kjedeSlug: null,
    lng: 5.7,
    lat: 58.9,
    tilsyn,
    ...overrides,
  };
}

describe("StederSide quotable summary, attribution, caveats, and per-venue dates", () => {
  const iDag = getDatasett().generert.slice(0, 10);
  const nasjonalSluttIso = sluttDato();
  const forventetNasjonalSlutt = formatDato(nasjonalSluttIso);
  const forventetHentet = formatDato(iDag);

  it("derives local first and last inspection dates from all histories (including 2015 and follow-ups before national latest date) and separates long address from date", () => {
    const lokalSluttIso = "2025-06-15";
    expect(lokalSluttIso < nasjonalSluttIso).toBe(true);

    const langAdresse = "Kong Christian Frederiks plass 123, inngang B, 2. etasje, nordfløyen";
    const sted1 = makeSted(
      "alpha-kro",
      "Alpha Kro",
      [
        { dato: "2015-12-10", karakter: 2, oppfolging: false, temaer: [2, 0, 0, 0] },
        { dato: "2024-03-14", karakter: 0, oppfolging: false, temaer: [0, 0, 0, 0] },
      ],
      { adresse: langAdresse },
    );
    const sted2 = makeSted(
      "beta-bistro",
      "Beta Bistro",
      [
        { dato: "2025-05-01", karakter: 3, oppfolging: false, temaer: [3, 0, 0, 0] },
        { dato: lokalSluttIso, karakter: 0, oppfolging: true, temaer: [0, 0, 0, 0] },
      ],
      { adresse: "Torget 4" },
    );

    const kommuneFixture: Omrade = {
      type: "kommune",
      id: "1199",
      slug: "fjordby",
      navn: "Fjordby",
      visningsnavn: "Fjordby",
      fylke: "Rogaland",
      fylkeSlug: "rogaland",
      steder: [sted1, sted2],
      ordinaer: { total: 3, smil: 1, strek: 1, sur: 1 },
      tilsyn: 4,
    };

    const html = renderToStaticMarkup(<StederSide o={kommuneFixture} side={1} />);
    const article = extractTag(html, "article");
    const header = extractTag(article, "header");
    const aside = extractTag(article, "aside");

    expect(header).toContain(
      `2 steder i Fjordby i Mattilsynets datasett hentet ${forventetHentet}, med tilsyn fra 10. des. 2015 til 15. juni 2025.`,
    );
    expect(header).not.toContain("fra 2016 til");
    expect(header).not.toContain(`til ${forventetNasjonalSlutt}`);
    expect(header).toContain("33 % av 3 ordinære tilsyn (4 tilsyn totalt) har endt med smil.");
    expect(header).toContain(DATE_EXPLANATION);

    expect(aside).toContain(`nyeste tilsyn i hele datasettet: ${forventetNasjonalSlutt}`);
    expect(aside).toContain("Kommune er utledet fra postnummer.");
    expect(aside).not.toContain("Kjede gjettes ut fra stedsnavnet");
    expect(aside).toContain(DATASET_CAVEAT);
    expect(aside).toContain('href="https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9"');
    expect(aside).toContain('href="https://data.norge.no/nlod/no/2.0"');
    expect(aside).toContain("NLOD 2.0");
    expect(aside).toContain("Smilefjeskartet er uavhengig og ikke tilknyttet Mattilsynet.");
    expect(aside).toContain('href="/om"');

    const sectionMatch = article.match(/<section[^>]*id="steder"[\s\S]*?<\/section>/);
    expect(sectionMatch).not.toBeNull();
    const items = listItems(sectionMatch![0]);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain(`<span>${langAdresse}</span> <time dateTime="2024-03-14">14. mars 2024</time>`);
    expect(items[1]).toContain('<span>Torget 4</span> <time dateTime="2025-06-15">15. juni 2025</time>');
    expect(items[0].replace(/<[^>]*>/g, "")).toBe(`Smil, ordinært tilsyn Alpha Kro ${langAdresse} 14. mars 2024 1/2`);
    expect(items[1].replace(/<[^>]*>/g, "")).toBe("Smil, oppfølgingstilsyn Beta Bistro Torget 4 15. juni 2025 0/1");
  });

  it("renders local date span, caveats, attribution, and separate per-venue dates for real municipalities", () => {
    for (const slug of ["oslo", "stavanger"] as const) {
      const kommune = getOmrade("kommune", slug);
      expect(kommune).not.toBeNull();
      const periode = lokalPeriode(kommune!.steder);

      const html = renderToStaticMarkup(<StederSide o={kommune!} side={1} />);
      const article = extractTag(html, "article");
      const header = extractTag(article, "header");
      const aside = extractTag(article, "aside");

      expect(header).toContain(
        `${tall(kommune!.steder.length)} steder i ${kommune!.navn} i Mattilsynets datasett hentet ${forventetHentet}, med tilsyn fra ${formatDato(periode.forste)} til ${formatDato(periode.siste)}.`,
      );
      expect(header).toContain(
        `${prosent(andel(kommune!.ordinaer, "smil"))} av ${tall(kommune!.ordinaer.total)} ordinære tilsyn (${tall(kommune!.tilsyn)} tilsyn totalt) har endt med smil.`,
      );
      expect(header).toContain(DATE_EXPLANATION);

      expect(aside).toContain(`nyeste tilsyn i hele datasettet: ${forventetNasjonalSlutt}`);
      expect(aside).toContain("Kommune er utledet fra postnummer.");
      expect(aside).not.toContain("Kjede gjettes ut fra stedsnavnet");
      expect(aside).toContain(DATASET_CAVEAT);
      expect(aside).toContain('href="https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9"');
      expect(aside).toContain('href="https://data.norge.no/nlod/no/2.0"');
      expect(aside).toContain("NLOD 2.0");
      expect(aside).toContain("Smilefjeskartet er uavhengig og ikke tilknyttet Mattilsynet.");
      expect(aside).toContain('href="/om"');

      const sectionMatch = article.match(/<section[^>]*id="steder"[\s\S]*?<\/section>/);
      expect(sectionMatch).not.toBeNull();
      const tupler = sideUtsnitt(stedTupler(kommune!), 1);
      const items = listItems(sectionMatch![0]);
      expect(items).toHaveLength(tupler.length);
      for (let i = 0; i < tupler.length; i++) {
        const sisteDato = tupler[i][6];
        expect(sisteDato).toBeDefined();
        expect(items[i]).toContain(`<time dateTime="${sisteDato}">${formatDato(sisteDato!)}</time>`);
      }
    }
  });

  it("renders chain-matching caveat, dataset caveat, local dates, labelled national date, and separate per-venue dates for a chain", () => {
    const kjede = getOmrade("kjede", "burger-king");
    expect(kjede).not.toBeNull();
    const periode = lokalPeriode(kjede!.steder);

    const html = renderToStaticMarkup(<StederSide o={kjede!} side={1} />);
    const article = extractTag(html, "article");
    const header = extractTag(article, "header");
    const aside = extractTag(article, "aside");

    expect(header).toContain(
      `${tall(kjede!.steder.length)} steder hos ${kjede!.navn} i Mattilsynets datasett hentet ${forventetHentet}, med tilsyn fra ${formatDato(periode.forste)} til ${formatDato(periode.siste)}.`,
    );
    expect(header).toContain(
      `${prosent(andel(kjede!.ordinaer, "smil"))} av ${tall(kjede!.ordinaer.total)} ordinære tilsyn (${tall(kjede!.tilsyn)} tilsyn totalt) har endt med smil.`,
    );
    expect(header).toContain(DATE_EXPLANATION);

    expect(aside).toContain(`nyeste tilsyn i hele datasettet: ${forventetNasjonalSlutt}`);
    expect(aside).toContain("Kjede gjettes ut fra stedsnavnet og kan ta feil for enkeltsteder.");
    expect(aside).not.toContain("Kommune er utledet fra postnummer.");
    expect(aside).toContain(DATASET_CAVEAT);
    expect(aside).toContain('href="https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9"');
    expect(aside).toContain('href="https://data.norge.no/nlod/no/2.0"');
    expect(aside).toContain("NLOD 2.0");
    expect(aside).toContain("Smilefjeskartet er uavhengig og ikke tilknyttet Mattilsynet.");
    expect(aside).toContain('href="/om"');

    const sectionMatch = article.match(/<section[^>]*id="steder"[\s\S]*?<\/section>/);
    expect(sectionMatch).not.toBeNull();
    const tupler = sideUtsnitt(stedTupler(kjede!), 1);
    const items = listItems(sectionMatch![0]);
    expect(items).toHaveLength(tupler.length);
    for (let i = 0; i < tupler.length; i++) {
      const [, navn, , kommune, meta, , sisteDato] = tupler[i];
      expect(sisteDato).toBeDefined();
      expect(items[i]).toContain(`<time dateTime="${sisteDato}">${formatDato(sisteDato!)}</time>`);
      const tekst = [navn, kommune, formatDato(sisteDato!), meta].filter(Boolean).join(" ");
      expect(items[i].replace(/<[^>]*>/g, "")).toContain(renderToStaticMarkup(tekst));
    }
  });

  it("explains the face and date in OmradeSide #steder on both short and long overview lists", () => {
    const kortKommune = kommuner().find((k) => k.steder.length > 0 && k.steder.length <= HELE_LISTA_MAKS);
    const langKommune = getOmrade("kommune", "oslo");
    const kjede = getOmrade("kjede", "burger-king");

    expect(kortKommune).toBeDefined();
    expect(langKommune).not.toBeNull();
    expect(langKommune!.steder.length).toBeGreaterThan(HELE_LISTA_MAKS);
    expect(kjede).not.toBeNull();

    for (const omrade of [kortKommune!, langKommune!, kjede!]) {
      const html = renderToStaticMarkup(<OmradeSide o={omrade} />);
      const sectionMatch = html.match(/<section[^>]*id="steder"[\s\S]*?<\/section>/);
      expect(sectionMatch, `Fant ikke #steder for ${omrade.slug}`).not.toBeNull();
      expect(sectionMatch![0]).toContain(`${DATE_EXPLANATION}.`);
    }
  });
});

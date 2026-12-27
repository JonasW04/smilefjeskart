import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SisteSide from "@/app/(site)/siste/page";
import { tall } from "@/lib/chart";
import { getDatasett, getSteder } from "@/lib/server/data";
import { getOmrade, kommuneSlug, sluttDato } from "@/lib/server/omrader";
import { ferskeTilsyn } from "@/lib/siste";
import { smileFromKarakter } from "@/lib/smile";
import { formatDato, prosent } from "@/lib/stats";

const DATASET_URL = "https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9";
const NLOD_URL = "https://data.norge.no/nlod/no/2.0";

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function assertNoNestedAnchors(html: string) {
  let depth = 0;
  for (const m of html.matchAll(/<(\/)?a\b[^>]*>/gi)) {
    if (m[1]) {
      depth -= 1;
      expect(depth).toBeGreaterThanOrEqual(0);
    } else {
      depth += 1;
      expect(depth, "Fant nestet <a>-element i SSR-HTML").toBe(1);
    }
  }
  expect(depth).toBe(0);
}

describe("/siste SSR AI/SEO og datagrunnlag", () => {
  const html = renderToStaticMarkup(<SisteSide />);
  const slutt = sluttDato();
  const hentetDato = formatDato(getDatasett().generert.slice(0, 10));
  const alle = ferskeTilsyn(getSteder(), slutt);

  it("splitter ordinære og oppfølgingstilsyn i KPI-stripen og bruker ordinær smilandel som hovedtall", () => {
    const dlMatch = html.match(/<dl\b[^>]*>[\s\S]*?<\/dl>/);
    expect(dlMatch, "Fant ikke KPI-listen <dl>").not.toBeNull();
    const dlHtml = dlMatch![0];

    const ordinaere = alle.filter((f) => !f.tilsyn.oppfolging);
    const oppfolginger = alle.filter((f) => f.tilsyn.oppfolging);
    const ordinaerSmil = ordinaere.filter((f) => smileFromKarakter(f.tilsyn.karakter) === "smil").length;
    const ordinaerMedResultat = ordinaere.filter((f) => smileFromKarakter(f.tilsyn.karakter) !== null).length;
    const medSmil = alle.filter((f) => smileFromKarakter(f.tilsyn.karakter) === "smil").length;
    const medResultat = alle.filter((f) => smileFromKarakter(f.tilsyn.karakter) !== null).length;

    const fliser = [...dlHtml.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => ({
      etikett: stripTags(m[1]),
      ddHtml: m[2],
      ddTekst: stripTags(m[2]),
    }));
    expect(fliser.length).toBe(4);

    const tilsynFlis = fliser[0];
    const antallDager = new Set(alle.map((f) => f.tilsyn.dato)).size;
    const dagTekst = antallDager === 1 ? "dag" : "dager";
    expect(tilsynFlis.etikett).toBe("Tilsyn");
    expect(tilsynFlis.ddTekst).toBe(
      `${tall(alle.length)} ${tall(ordinaere.length)} ordinære · ${tall(oppfolginger.length)} oppfølgingstilsyn · ${antallDager} ${dagTekst} med tilsyn`,
    );

    const smilFlis = fliser[1];
    expect(smilFlis.etikett).toBe("Med smil (ordinære)");
    const hovedVerdiMatch = smilFlis.ddHtml.match(/<span[^>]*>([\s\S]*?)<\/span>/);
    expect(hovedVerdiMatch).not.toBeNull();
    const forventetOrdinaerProsent = ordinaerMedResultat ? prosent(ordinaerSmil / ordinaerMedResultat) : "–";
    expect(stripTags(hovedVerdiMatch![1])).toBe(forventetOrdinaerProsent);
    expect(smilFlis.ddTekst).toContain(`${tall(ordinaerSmil)} av ${tall(ordinaerMedResultat)} ordinære`);
    if (medResultat > 0) {
      expect(smilFlis.ddTekst).toContain(`${prosent(medSmil / medResultat)} inkl. oppfølging`);
    }
  });

  it("viser 4-sifret årstall på alle datoer i høydepunktseksjonene", () => {
    let antallDatoTags = 0;
    for (const id of ["sur", "comebacks", "strek", "nye"]) {
      const sectionMatch = html.match(new RegExp(`<section[^>]*id="${id}"[\\s\\S]*?<\\/section>`));
      expect(sectionMatch, `Fant ikke seksjonen #${id}`).not.toBeNull();
      const smalls = [...sectionMatch![0].matchAll(/<small[^>]*>([\s\S]*?)<\/small>/g)].map((m) => stripTags(m[1]));
      for (const datoTekst of smalls) {
        antallDatoTags += 1;
        expect(datoTekst, `Mangler 4-sifret år i #${id}: "${datoTekst}"`).toMatch(/\b\d{4}$/);
      }
    }
    expect(antallDatoTags).toBeGreaterThan(0);
  });

  it("viser hentedato for datasettet i <header>", () => {
    const headerMatch = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/);
    expect(headerMatch, "Fant ikke <header>").not.toBeNull();
    expect(stripTags(headerMatch![0])).toContain(`Hentet ${hentetDato}`);
  });

  it("viser Kilde og metode-blokk med Mattilsynet, data.norge.no, NLOD 2.0, hentedato, uavhengighet og lenker til /om og /rapport", () => {
    const kildeMatch = html.match(/<section[^>]*id="kilde-og-metode"[\s\S]*?<\/section>/);
    expect(kildeMatch, "Fant ikke seksjonen #kilde-og-metode").not.toBeNull();
    const kildeHtml = kildeMatch![0];
    const kildeTekst = stripTags(kildeHtml);

    expect(kildeTekst).toContain("Kilde og metode");
    expect(kildeTekst).toContain("Mattilsynets");
    expect(kildeTekst).toContain(hentetDato);
    expect(kildeTekst).toMatch(/uavhengig.*ikke tilknyttet Mattilsynet/i);
    expect(kildeHtml).toContain(`href="${DATASET_URL}"`);
    expect(kildeHtml).toContain(`href="${NLOD_URL}"`);
    expect(kildeHtml).toContain('href="/om"');
    expect(kildeHtml).toContain('href="/rapport"');
  });

  it("lenker alle aktive kommuner til /kommune/[slug] i sortert rekkefølge med antall og uten nestede <a>", () => {
    assertNoNestedAnchors(html);

    const forventetMap = new Map<string, { slug: string; navn: string; antall: number }>();
    for (const f of alle) {
      const slug = kommuneSlug(f.sted.kommunenr);
      if (!slug) continue;
      const eks = forventetMap.get(slug);
      if (eks) eks.antall += 1;
      else forventetMap.set(slug, { slug, navn: getOmrade("kommune", slug)?.visningsnavn ?? f.sted.kommune ?? slug, antall: 1 });
    }
    const forventet = [...forventetMap.values()].sort((a, b) => b.antall - a.antall || a.navn.localeCompare(b.navn, "nb"));
    expect(forventet.length).toBeGreaterThan(0);

    const kommuneMatch = html.match(/<section[^>]*id="kommuner"[\s\S]*?<\/section>/);
    expect(kommuneMatch, "Fant ikke seksjonen #kommuner").not.toBeNull();
    const kommuneHtml = kommuneMatch![0];

    expect(kommuneHtml).toContain('href="/kommune"');

    const lenker = [...kommuneHtml.matchAll(/<a\b[^>]*href="(\/kommune\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({
      href: m[1],
      tekst: stripTags(m[2]),
    }));

    expect(lenker.map((l) => l.href)).toEqual(forventet.map((k) => `/kommune/${k.slug}`));
    for (let i = 0; i < forventet.length; i++) {
      expect(lenker[i].tekst).toContain(forventet[i].navn);
      expect(lenker[i].tekst).toContain(tall(forventet[i].antall));
    }
  });
});

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AnalysePage from "@/app/(site)/analyse/page";
import RapportArkiv from "@/app/(site)/rapport/page";
import RapportSide from "@/app/(site)/rapport/[ym]/page";
import { RAPPORT_FORSINKELSE_DAGER, sitatTekst } from "@/lib/rapport";
import { getDatasett } from "@/lib/server/data";
import { sluttDato } from "@/lib/server/omrader";
import { maaneder, rapport, sisteRapport } from "@/lib/server/rapport";
import { formatDato } from "@/lib/stats";

const DATASET_URL = "https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9";
const NLOD_URL = "https://data.norge.no/nlod/no/2.0";

describe("Rapport- og analysesider (SSR)", () => {
  const generertDato = formatDato(getDatasett().generert.slice(0, 10));
  const sisteTilsynDato = formatDato(sluttDato());

  it("viser sitat, metode, kilder, datoer og lenker på /rapport", () => {
    const siste = rapport(sisteRapport())!;
    const html = renderToStaticMarkup(<RapportArkiv />);

    expect(html).toContain(sitatTekst(siste, siste.url));
    expect(html).toContain("Kilder og forklaring av tallene");
    expect(html.toLowerCase()).toContain("oppfølgingstilsyn");
    expect(html).toContain("0 eller 1");
    expect(html).toContain("3");
    expect(html).toContain("12");
    expect(html).toContain(String(RAPPORT_FORSINKELSE_DAGER));
    expect(html).toContain(`href="${DATASET_URL}"`);
    expect(html).toContain(`href="${NLOD_URL}"`);
    expect(html).toContain(generertDato);
    expect(html).toContain(sisteTilsynDato);
    expect(html).toContain('href="/analyse"');
    expect(html).toContain('href="/om"');
    expect(html).toContain('href="/kommune"');
  });

  it("lenker fra #sesong på /analyse til /rapport", () => {
    const html = renderToStaticMarkup(<AnalysePage />);
    const sesongMatch = html.match(/<section[^>]*id="sesong"[\s\S]*?<\/section>/);

    expect(sesongMatch).not.toBeNull();
    expect(sesongMatch![0]).toContain('href="/rapport"');
  });

  it("viser 4-sifrede årstall på tilsynsrader og datakilder/datoer i #sitat på /rapport/[ym]", async () => {
    const alle = [...maaneder()].reverse();
    const ym =
      alle.find((m) => {
        const r = rapport(m);
        return r && r.sur.length > 0 && r.strek.length > 0;
      }) ?? sisteRapport();
    const r = rapport(ym)!;
    const html = renderToStaticMarkup(await RapportSide({ params: Promise.resolve({ ym }) }));

    const sitatMatch = html.match(/<section[^>]*id="sitat"[\s\S]*?<\/section>/);
    expect(sitatMatch).not.toBeNull();
    expect(sitatMatch![0]).toContain(`href="${DATASET_URL}"`);
    expect(sitatMatch![0]).toContain(`href="${NLOD_URL}"`);
    expect(sitatMatch![0]).toContain(generertDato);
    expect(sitatMatch![0]).toContain(sisteTilsynDato);

    const aar = ym.slice(0, 4);
    if (r.sur.length > 0) {
      const surMatch = html.match(/<section[^>]*id="sure-munner"[\s\S]*?<\/section>/);
      expect(surMatch).not.toBeNull();
      expect(surMatch![0]).toContain(`<small>${formatDato(r.sur[0].tilsyn.dato)}</small>`);
      expect(formatDato(r.sur[0].tilsyn.dato)).toContain(aar);
    }
    if (r.strek.length > 0) {
      const strekMatch = html.match(/<section[^>]*id="strekmunner"[\s\S]*?<\/section>/);
      expect(strekMatch).not.toBeNull();
      expect(strekMatch![0]).toContain(`<small>${formatDato(r.strek[0].tilsyn.dato)}</small>`);
      expect(formatDato(r.strek[0].tilsyn.dato)).toContain(aar);
    }
  });
});

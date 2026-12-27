import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import StederSide from "@/components/analyse/StederSide";
import { tall } from "@/lib/chart";
import { getDatasett } from "@/lib/server/data";
import { getOmrade, sluttDato, stedTupler } from "@/lib/server/omrader";
import { andel, formatDato, prosent } from "@/lib/stats";
import { sideUtsnitt } from "@/lib/stedliste";

function extractArticle(html: string): string {
  const match = html.match(/<article\b[^>]*>[\s\S]*<\/article>/);
  expect(match).not.toBeNull();
  return match![0];
}

function listItems(sectionHtml: string): string[] {
  return [...sectionHtml.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
}

describe("StederSide quotable summary, attribution, caveats, and per-venue dates", () => {
  const iDag = getDatasett().generert.slice(0, 10);
  const forventetSlutt = formatDato(sluttDato());
  const forventetHentet = formatDato(iDag);

  it("renders summary figures, dataset dates, postal-code caveat, Mattilsynet attribution, and per-venue dates for a municipality", () => {
    const oslo = getOmrade("kommune", "oslo");
    expect(oslo).not.toBeNull();

    const html = renderToStaticMarkup(<StederSide o={oslo!} side={1} />);
    const article = extractArticle(html);

    expect(article).toContain(`Alle ${tall(oslo!.steder.length)} stedene i Oslo med smilefjestilsyn fra 2016 til ${forventetSlutt}`);
    expect(article).toContain(`hentet ${forventetHentet}`);
    expect(article).toContain(
      `${prosent(andel(oslo!.ordinaer, "smil"))} av ${tall(oslo!.ordinaer.total)} ordinære tilsyn (${tall(oslo!.tilsyn)} tilsyn totalt) har endt med smil.`,
    );

    expect(article).toContain('href="https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9"');
    expect(article).toContain('href="https://data.norge.no/nlod/no/2.0"');
    expect(article).toContain("NLOD 2.0");
    expect(article).toContain("Smilefjeskartet er uavhengig og ikke tilknyttet Mattilsynet.");
    expect(article).toContain("Kommune er utledet fra postnummer.");
    expect(article).not.toContain("Kjede gjettes ut fra stedsnavnet");
    expect(article).toContain('href="/om"');

    const sectionMatch = article.match(/<section[^>]*id="steder"[\s\S]*?<\/section>/);
    expect(sectionMatch).not.toBeNull();
    const tupler = sideUtsnitt(stedTupler(oslo!), 1);
    const items = listItems(sectionMatch![0]);
    expect(items).toHaveLength(tupler.length);
    for (let i = 0; i < tupler.length; i++) {
      const sisteDato = tupler[i][6];
      expect(sisteDato).toBeDefined();
      expect(items[i]).toContain(formatDato(sisteDato!));
    }
  });

  it("renders chain-matching caveat instead of postal-code caveat along with dates, denominators, attribution, and per-venue dates for a chain", () => {
    const kjede = getOmrade("kjede", "burger-king");
    expect(kjede).not.toBeNull();

    const html = renderToStaticMarkup(<StederSide o={kjede!} side={1} />);
    const article = extractArticle(html);

    expect(article).toContain(`Alle ${tall(kjede!.steder.length)} stedene hos ${kjede!.navn} med smilefjestilsyn fra 2016 til ${forventetSlutt}`);
    expect(article).toContain(`hentet ${forventetHentet}`);
    expect(article).toContain(
      `${prosent(andel(kjede!.ordinaer, "smil"))} av ${tall(kjede!.ordinaer.total)} ordinære tilsyn (${tall(kjede!.tilsyn)} tilsyn totalt) har endt med smil.`,
    );

    expect(article).toContain('href="https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9"');
    expect(article).toContain('href="https://data.norge.no/nlod/no/2.0"');
    expect(article).toContain("NLOD 2.0");
    expect(article).toContain("Smilefjeskartet er uavhengig og ikke tilknyttet Mattilsynet.");
    expect(article).toContain("Kjede gjettes ut fra stedsnavnet og kan ta feil for enkeltsteder.");
    expect(article).not.toContain("Kommune er utledet fra postnummer.");
    expect(article).toContain('href="/om"');

    const sectionMatch = article.match(/<section[^>]*id="steder"[\s\S]*?<\/section>/);
    expect(sectionMatch).not.toBeNull();
    const tupler = sideUtsnitt(stedTupler(kjede!), 1);
    const items = listItems(sectionMatch![0]);
    expect(items).toHaveLength(tupler.length);
    for (let i = 0; i < tupler.length; i++) {
      const sisteDato = tupler[i][6];
      expect(sisteDato).toBeDefined();
      expect(items[i]).toContain(formatDato(sisteDato!));
    }
  });
});

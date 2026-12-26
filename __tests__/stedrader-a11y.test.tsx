import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AnalysePage from "@/app/(site)/analyse/page";
import SisteSide from "@/app/(site)/siste/page";
import OmradeSide from "@/components/analyse/OmradeSide";
import StedRader, { tilsynSrTekst } from "@/components/analyse/StedRader";
import { getOmrade } from "@/lib/server/omrader";

const SR_VERDICT_RE = /<span class="sr-only">(Smil|Strekmunn|Sur munn|Ukjent), (ordinært tilsyn|oppfølgingstilsyn) <\/span>/;

function listItems(sectionHtml: string): string[] {
  return [...sectionHtml.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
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

    // Rad med srTekst: sr-only-tekst i lenken, aria-hidden på svg, én <a>-tagg
    expect(items[0]).toContain('<span class="sr-only">Smil, ordinært tilsyn </span>');
    expect(items[0]).toContain('aria-hidden="true"');
    expect(items[0]).not.toContain('aria-label=');
    expect(items[0].match(/<a /g)).toHaveLength(1);
    expect(items[0]).toContain("<strong>Café Bølgen</strong>");
    expect(items[0]).toContain("<span>Strandgata 1</span>");
    expect(items[0]).toContain("<small>22. des. 2025</small>");

    // Rad uten srTekst: beholder aria-label på Smiley som før
    expect(items[1]).not.toContain("sr-only");
    expect(items[1]).toContain('role="img" aria-label="Sur munn"');
    expect(items[1].match(/<a /g)).toHaveLength(1);
  });

  it("inkluderer sr-only utfall og tilsynstype i Sist inspisert og Flest anmerkninger på /kommune/trondheim", () => {
    const trondheim = getOmrade("kommune", "trondheim");
    expect(trondheim).not.toBeNull();

    const html = renderToStaticMarkup(<OmradeSide o={trondheim!} />);

    const nyligMatch = html.match(/<section[^>]*id="nylig"[\s\S]*?<\/section>/);
    expect(nyligMatch).not.toBeNull();
    const nyligItems = listItems(nyligMatch![0]);
    expect(nyligItems.length).toBeGreaterThan(0);
    for (const item of nyligItems) {
      expect(item).toMatch(SR_VERDICT_RE);
      expect(item).toContain('aria-hidden="true"');
      expect(item).not.toContain("aria-label=");
      expect(item.match(/<a /g)).toHaveLength(1);
    }

    const gjengangereMatch = html.match(/<section[^>]*id="gjengangere"[\s\S]*?<\/section>/);
    expect(gjengangereMatch).not.toBeNull();
    const gjengangerItems = listItems(gjengangereMatch![0]);
    expect(gjengangerItems.length).toBeGreaterThan(0);
    for (const item of gjengangerItems) {
      expect(item).toMatch(SR_VERDICT_RE);
      expect(item).toContain('aria-hidden="true"');
      expect(item).not.toContain("aria-label=");
      expect(item.match(/<a /g)).toHaveLength(1);
    }
  });

  it("inkluderer sr-only utfall og tilsynstype i StedListe-kortene og siste 7 dager på /analyse", () => {
    const html = renderToStaticMarkup(<AnalysePage />);

    for (const heading of ["Comeback-kids", "Feilfrie veteraner", "Gjengangerne"]) {
      const cardMatch = html.match(new RegExp(`<div class="card p-5"><h3[^>]*>.*?${heading}<\\/h3>[\\s\\S]*?<\\/ul><\\/div><\\/div>`));
      expect(cardMatch, `Fant ikke kortet ${heading}`).not.toBeNull();
      const items = listItems(cardMatch![0]);
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        expect(item).toMatch(SR_VERDICT_RE);
        expect(item).toContain('aria-hidden="true"');
        expect(item).not.toContain("aria-label=");
        expect(item.match(/<a /g)).toHaveLength(1);
      }
    }

    expect(html).toContain("ordinært tilsyn");
  });

  it("inkluderer sr-only utfall og ordinært/oppfølging på /siste uten å endre synlig oppsett", () => {
    const html = renderToStaticMarkup(<SisteSide />);

    const dagForDagMatch = html.match(/<section[^>]*id="dag-for-dag"[\s\S]*?<\/section><\/article>/);
    expect(dagForDagMatch).not.toBeNull();
    const items = listItems(dagForDagMatch![0]);
    expect(items.length).toBeGreaterThan(0);

    for (const item of items) {
      expect(item).toMatch(SR_VERDICT_RE);
      expect(item).toContain('aria-hidden="true"');
      expect(item).not.toContain("aria-label=");
      expect(item.match(/<a /g)).toHaveLength(1);
    }

    // Bekrefter at både ordinært tilsyn (som tidligere manglet i HTML) og KPI-fliser er til stede
    expect(dagForDagMatch![0]).toContain("ordinært tilsyn");
    expect(html).toContain("inkl. oppfølging");
  });
});

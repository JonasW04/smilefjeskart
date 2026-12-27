import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AlleSteder from "@/components/analyse/AlleSteder";
import { FORSTE_RADER, filtrerSteder, stedRad, type StedTuppel } from "@/lib/stedliste";

const steder: StedTuppel[] = [
  ["cafe-bolgen", "Café Bølgen", "smil", "Strandgata 1", "3/3", false, "2025-10-20"],
  ["kebab-hjornet", "Kebabhjørnet", "sur", "Torget 2", "1/4", true, "2025-11-05"],
  ["nytt-sted", "Nytt sted", "ukjent", "Strandgata 9", "–", false],
];

describe("place list for large area pages", () => {
  it("matches every word against name and address, ignoring case and accents but keeping æøå", () => {
    expect(filtrerSteder(steder, "cafe").map((s) => s[0])).toEqual(["cafe-bolgen"]);
    expect(filtrerSteder(steder, "BØLGEN strand").map((s) => s[0])).toEqual(["cafe-bolgen"]);
    expect(filtrerSteder(steder, "strandgata").map((s) => s[0])).toEqual(["cafe-bolgen", "nytt-sted"]);
    expect(filtrerSteder(steder, "bolgen")).toEqual([]);
    expect(filtrerSteder(steder, "  ")).toBe(steder);
  });

  it("labels faces and inspection types for screen readers, including places without a grade", () => {
    expect(stedRad(steder[0])).toMatchObject({
      slug: "cafe-bolgen",
      kind: "smil",
      label: "Smil",
      srTekst: "Smil, ordinært tilsyn",
      under: "Strandgata 1",
      dato: "20. okt. 2025",
      datoIso: "2025-10-20",
      meta: "3/3",
    });
    expect(stedRad(steder[1])).toMatchObject({
      slug: "kebab-hjornet",
      kind: "sur",
      label: "Sur munn",
      srTekst: "Sur munn, oppfølgingstilsyn",
      under: "Torget 2",
      dato: "5. nov. 2025",
      datoIso: "2025-11-05",
      meta: "1/4",
    });
    expect(stedRad(steder[2])).toMatchObject({ label: "Ukjent", srTekst: "Ukjent, ordinært tilsyn", under: "Strandgata 9" });
    expect(stedRad(steder[2])).not.toHaveProperty("dato");
    expect(stedRad(["uten-adresse", "Uten adresse", "smil", "", "1/1", false, "2025-10-20"])).toMatchObject({
      under: "",
      dato: "20. okt. 2025",
      datoIso: "2025-10-20",
    });
  });

  it("server-renders only the first rows, as plain links, with address and date in separate elements", () => {
    const langAdresse = "Kong Christian Frederiks plass 123, inngang B, 2. etasje";
    const mange: StedTuppel[] = Array.from({ length: 500 }, (_, i) => [
      `sted-${i}`,
      `Sted ${i}`,
      "smil",
      i === 0 ? langAdresse : "Gate 1",
      "1/1",
      i % 2 === 1,
      "2025-10-20",
    ]);
    const html = renderToStaticMarkup(<AlleSteder forste={mange.slice(0, FORSTE_RADER)} totalt={mange.length} kilde="/kommune/x/steder.json" />);
    expect(html.match(/href="\/sted\//g)).toHaveLength(FORSTE_RADER);
    expect(html).toContain(`href="/sted/sted-${FORSTE_RADER - 1}"`);
    expect(html).not.toContain(`href="/sted/sted-${FORSTE_RADER}"`);
    expect(html).toContain(`<span>${langAdresse}</span> <time dateTime="2025-10-20">20. okt. 2025</time>`);
    expect(html).toContain('<span>Gate 1</span> <time dateTime="2025-10-20">20. okt. 2025</time>');
    expect(html).toContain("Smil, ordinært tilsyn");
    expect(html).toContain("Smil, oppfølgingstilsyn");
    expect(html).toContain(`Vis flere (${500 - FORSTE_RADER} igjen)`);
    expect(html).toContain("Søk blant 500 steder");
  });
});

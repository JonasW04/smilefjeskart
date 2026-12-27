import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Datasett, Sted, Tilsyn } from "@/lib/types";
import { tomFordeling } from "@/lib/stats";

const t = (dato: string, karakter: number, oppfolging = false, temaer: [number, number, number, number] = [karakter, 0, 0, 0]): Tilsyn => ({
  dato,
  karakter,
  oppfolging,
  temaer,
});

function sted(id: string, navn: string, kommune: string, tilsyn: Tilsyn[]): Sted {
  return {
    id,
    slug: id,
    navn,
    orgnr: null,
    adresse: "Hovedgata 1",
    postnr: "0150",
    poststed: kommune,
    kommunenr: kommune === "Oslo" ? "0301" : "4601",
    kommune,
    fylkenr: kommune === "Oslo" ? "03" : "46",
    fylke: kommune === "Oslo" ? "Oslo" : "Vestland",
    kategori: "restaurant",
    kjede: null,
    kjedeSlug: null,
    lng: 10.75,
    lat: 59.91,
    tilsyn,
  };
}

// Deterministisk datasett som dekker ordinært tilsyn, oppfølgingstilsyn, comeback (ordinært + oppfølging)
// og to ulike tilsyn for samme sted i samme 7-dagersvindu.
const mockSteder: Sted[] = [
  // Samme sted med to ulike tilsyn i siste 7 dager: først ordinær sur munn, så oppfølgings-comeback til smil.
  sted("dobbel-kro", "Dobbel Kro", "Oslo", [
    t("2025-12-10", 3, false, [3, 0, 0, 0]),
    t("2025-12-15", 0, true, [0, 0, 0, 0]),
  ]),
  // Ordinært comeback fra strekmunn til smil.
  sted("ordinaert-comeback", "Fjord Kafe", "Bergen", [
    t("2025-10-01", 2, false, [2, 0, 0, 0]),
    t("2025-12-14", 0, false, [0, 0, 0, 0]),
  ]),
  // Oppfølgingstilsyn som fortsatt gir strekmunn.
  sted("oppfolging-strek", "Brygga Grill", "Bergen", [
    t("2025-11-01", 3, false, [3, 0, 0, 0]),
    t("2025-12-13", 2, true, [0, 2, 0, 0]),
  ]),
  // Første tilsyn noensinne (ordinært smil).
  sted("ny-bakeri", "Sol Bakeri", "Oslo", [t("2025-12-12", 0, false, [0, 0, 0, 0])]),
];

const mockDatasett: Datasett = {
  generert: "2025-12-16T06:00:00Z",
  kilde: "test",
  antallTilsyn: mockSteder.reduce((sum, s) => sum + s.tilsyn.length, 0),
  steder: mockSteder,
};

vi.mock("@/lib/server/data", () => ({
  getDatasett: () => mockDatasett,
  getSteder: () => mockSteder,
  landFordeling: () => ({ ...tomFordeling(), total: 5, smil: 2, strek: 1, sur: 2 }),
}));

import AnalysePage from "@/app/(site)/analyse/page";
import SisteSide from "@/app/(site)/siste/page";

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

describe("Komplette tilgjengelige lenkenavn for ordinære rader, oppfølging, comebacks og to tilsyn på samme sted", () => {
  it("annonserer utfall og tilsynstype nøyaktig én gang på /siste og beholder synlig tekst og forrige resultat", () => {
    const html = renderToStaticMarkup(<SisteSide />);

    // Comebacks: «til smil» og «· oppfølging» er skjult for skjermlesere, mens «Fra …» og synlig tekst bevares
    const comebackMatch = html.match(/<section[^>]*id="comebacks"[\s\S]*?<\/section>/);
    expect(comebackMatch).not.toBeNull();
    const comebackItems = listItems(comebackMatch![0]);
    expect(comebackItems).toHaveLength(2);

    expect(accessibleLinkName(comebackItems[0])).toBe("Smil, oppfølgingstilsyn Dobbel Kro Oslo · Fra sur munn 15. des. 2025");
    expect(visibleLinkText(comebackItems[0])).toBe("Dobbel Kro Oslo · Fra sur munn til smil · oppfølging 15. des. 2025");

    expect(accessibleLinkName(comebackItems[1])).toBe("Smil, ordinært tilsyn Fjord Kafe Bergen · Fra strekmunn 14. des. 2025");
    expect(visibleLinkText(comebackItems[1])).toBe("Fjord Kafe Bergen · Fra strekmunn til smil 14. des. 2025");

    // Sur munn (samme sted som comeback-raden, tidligere ordinært tilsyn)
    const surMatch = html.match(/<section[^>]*id="sur"[\s\S]*?<\/section>/);
    expect(surMatch).not.toBeNull();
    const surItems = listItems(surMatch![0]);
    expect(surItems).toHaveLength(1);
    expect(accessibleLinkName(surItems[0])).toBe("Sur munn, ordinært tilsyn Dobbel Kro Oslo · Første tilsyn · Rutiner 10. des. 2025");

    // Strekmunn (oppfølgingstilsyn – ingen dobbel «oppfølging», beholder «Opp fra sur munn»)
    const strekMatch = html.match(/<section[^>]*id="strek"[\s\S]*?<\/section>/);
    expect(strekMatch).not.toBeNull();
    const strekItems = listItems(strekMatch![0]);
    expect(strekItems).toHaveLength(1);
    expect(accessibleLinkName(strekItems[0])).toBe("Strekmunn, oppfølgingstilsyn Brygga Grill Bergen · Opp fra sur munn · Lokaler 13. des. 2025");
    expect(visibleLinkText(strekItems[0])).toBe("Brygga Grill Bergen · Opp fra sur munn · Lokaler · oppfølging 13. des. 2025");

    // Dag for dag: inneholder begge tilsynene for Dobbel Kro med riktig utfall og tilsynstype
    const dagMatch = html.match(/<section[^>]*id="dag-for-dag"[\s\S]*?<\/section>(?=<section[^>]*id="kilde-og-metode")/);
    expect(dagMatch).not.toBeNull();
    const dagNames = listItems(dagMatch![0]).map(accessibleLinkName);
    expect(dagNames).toEqual([
      "Smil, oppfølgingstilsyn Dobbel Kro Oslo · Fra sur munn",
      "Smil, ordinært tilsyn Fjord Kafe Bergen · Fra strekmunn",
      "Strekmunn, oppfølgingstilsyn Brygga Grill Bergen · Opp fra sur munn · Lokaler",
      "Smil, ordinært tilsyn Sol Bakeri Oslo · Første tilsyn",
      "Sur munn, ordinært tilsyn Dobbel Kro Oslo · Første tilsyn · Rutiner",
    ]);
  });

  it("annonserer utfall og tilsynstype nøyaktig én gang i Siste 7 dager på /analyse uten dobbel oppfølging", () => {
    const html = renderToStaticMarkup(<AnalysePage />);

    const siste7Match = html.match(/<section[^>]*id="siste"[\s\S]*?<\/section>/);
    expect(siste7Match).not.toBeNull();

    const [daarligeUl, alleUl] = [...siste7Match![0].matchAll(/<ul[\s\S]*?<\/ul>/g)].map((m) => m[0]);
    expect(daarligeUl).toBeDefined();
    expect(alleUl).toBeDefined();

    // Dårlige siste 7 dager: én oppfølging (Brygga Grill) og én ordinær (Dobbel Kro)
    const daarligeItems = listItems(daarligeUl);
    expect(daarligeItems.map(accessibleLinkName)).toEqual([
      "Strekmunn, oppfølgingstilsyn Brygga Grill Bergen 13. des.",
      "Sur munn, ordinært tilsyn Dobbel Kro Oslo 10. des.",
    ]);
    expect(visibleLinkText(daarligeItems[0])).toBe("Brygga Grill Bergen · oppfølging 13. des.");

    // Alle siste 7 dager: begge tilsynene for Dobbel Kro + ordinære og oppfølgingsrader
    const alleItems = listItems(alleUl);
    expect(alleItems.map(accessibleLinkName)).toEqual([
      "Smil, oppfølgingstilsyn Dobbel Kro Oslo 15. des.",
      "Smil, ordinært tilsyn Fjord Kafe Bergen 14. des.",
      "Strekmunn, oppfølgingstilsyn Brygga Grill Bergen 13. des.",
      "Smil, ordinært tilsyn Sol Bakeri Oslo 12. des.",
      "Sur munn, ordinært tilsyn Dobbel Kro Oslo 10. des.",
    ]);
    expect(visibleLinkText(alleItems[0])).toBe("Dobbel Kro Oslo · oppfølging 15. des.");
  });
});

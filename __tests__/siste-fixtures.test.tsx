import Link from "next/link";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FERSK_DAGER } from "@/lib/siste";
import type { Datasett, Sted, Tilsyn } from "@/lib/types";

const t = (
  dato: string,
  karakter: number,
  oppfolging = false,
  temaer: [number, number, number, number] = [karakter, 0, 0, 0],
): Tilsyn => ({
  dato,
  karakter,
  oppfolging,
  temaer,
});

function sted(
  id: string,
  navn: string,
  kommune: "Oslo" | "Bergen" | "Trondheim",
  tilsyn: Tilsyn[],
): Sted {
  const meta = {
    Oslo: { kommunenr: "0301", fylkenr: "03", fylke: "Oslo" },
    Bergen: { kommunenr: "4601", fylkenr: "46", fylke: "Vestland" },
    Trondheim: { kommunenr: "5001", fylkenr: "50", fylke: "Trøndelag" },
  }[kommune];

  return {
    id,
    slug: id,
    navn,
    orgnr: null,
    adresse: "Hovedgata 1",
    postnr: "0150",
    poststed: kommune,
    kommunenr: meta.kommunenr,
    kommune,
    fylkenr: meta.fylkenr,
    fylke: meta.fylke,
    kategori: "restaurant",
    kjede: null,
    kjedeSlug: null,
    lng: 10.75,
    lat: 59.91,
    tilsyn,
  };
}

// Deterministisk datasett der rapportvinduet (14 dager), antall dager med tilsyn (5)
// og antall dager med oppfølgingstilsyn (2) alle er ulike.
const mockSteder: Sted[] = [
  sted("oslo-1", "Oslo Bistro", "Oslo", [
    t("2025-11-01", 2, false), // utenfor 14-dagersvinduet
    t("2025-12-15", 0, false),
  ]),
  sted("oslo-2", "Oslo Kafe", "Oslo", [
    t("2025-12-10", 3, false),
    t("2025-12-15", 0, true), // oppfølging dag 1
  ]),
  sted("bergen-1", "Bergen Mat", "Bergen", [t("2025-12-14", 0, false)]),
  sted("bergen-2", "Bergen Grill", "Bergen", [
    t("2025-11-20", 3, false), // utenfor 14-dagersvinduet
    t("2025-12-12", 2, true), // oppfølging dag 2
  ]),
  sted("bergen-3", "Bergen Bakeri", "Bergen", [t("2025-12-05", 0, false)]),
  sted("trondheim-1", "Trondheim Kro", "Trondheim", [t("2025-12-12", 2, false)]),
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
}));

import SisteSide from "@/app/(site)/siste/page";

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function collectElements(node: ReactNode, predicate: (el: ReactElement) => boolean, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, predicate, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  if (predicate(node)) out.push(node);
  const props = node.props as { children?: ReactNode };
  if (props.children !== undefined) collectElements(props.children, predicate, out);
  return out;
}

describe("/siste deterministisk fixture for Tilsyn-flis og kommune-chips", () => {
  it("viser entydig og komplett tekst i Tilsyn-flisen når vinduslengde, tilsynsdager og oppfølgingsdager er ulike", () => {
    // Bekreft at fixture-dimensjonene faktisk er tre ulike tall: 14, 5 og 2.
    expect(FERSK_DAGER).toBe(14);
    const vinduTilsyn = mockSteder.flatMap((s) => s.tilsyn).filter((x) => x.dato >= "2025-12-02");
    const tilsynsdager = new Set(vinduTilsyn.map((x) => x.dato)).size;
    const oppfolgingsdager = new Set(vinduTilsyn.filter((x) => x.oppfolging).map((x) => x.dato)).size;
    expect(tilsynsdager).toBe(5);
    expect(oppfolgingsdager).toBe(2);

    const html = renderToStaticMarkup(<SisteSide />);
    const dlMatch = html.match(/<dl\b[^>]*>[\s\S]*?<\/dl>/);
    expect(dlMatch).not.toBeNull();

    const forsteFlisMatch = dlMatch![0].match(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/);
    expect(forsteFlisMatch).not.toBeNull();

    const etikett = stripTags(forsteFlisMatch![1]);
    const ddTekst = stripTags(forsteFlisMatch![2]);
    const komplettFlisTekst = `${etikett} ${ddTekst}`;

    expect(etikett).toBe("Tilsyn");
    expect(ddTekst).toBe("7 5 ordinære · 2 oppfølgingstilsyn · 5 dager med tilsyn");
    expect(komplettFlisTekst).toBe("Tilsyn 7 5 ordinære · 2 oppfølgingstilsyn · 5 dager med tilsyn");
  });

  it("setter prefetch={false} på alle kommune-chip-lenker i #kommuner", () => {
    const tree = SisteSide();
    const kommuneSeksjoner = collectElements(
      tree,
      (el) => el.type === "section" && (el.props as { id?: string }).id === "kommuner",
    );
    expect(kommuneSeksjoner).toHaveLength(1);

    const chipLenker = collectElements(
      kommuneSeksjoner[0],
      (el) =>
        el.type === Link &&
        typeof (el.props as { href?: unknown }).href === "string" &&
        ((el.props as { href: string }).href).startsWith("/kommune/"),
    );

    expect(chipLenker.map((el) => (el.props as { href: string }).href)).toEqual([
      "/kommune/bergen",
      "/kommune/oslo",
      "/kommune/trondheim",
    ]);
    for (const el of chipLenker) {
      const props = el.props as { href: string; prefetch?: boolean };
      expect(props.prefetch, `Manglet prefetch={false} på ${props.href}`).toBe(false);
    }
  });
});

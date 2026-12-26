import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import OmSide from "@/app/(site)/om/page";
import { analyse } from "@/lib/server/analyse";
import { andel, formatDato, prosent } from "@/lib/stats";

const DATASET_URL = "https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9";
const NLOD_URL = "https://data.norge.no/nlod/no/2.0";

describe("/om (SSR)", () => {
  const a = analyse();
  const html = renderToStaticMarkup(<OmSide />);
  const hentetDato = formatDato(a.generert.slice(0, 10));
  const nyesteTilsynDato = formatDato(a.sluttDato);
  const forsteAar = String(a.aar[0]?.aar ?? 2016);

  it("viser alle 5 FAQ-svar åpent med h3 og p uten lukkede details-elementer", () => {
    expect(html).not.toContain("<details");
    expect(html).toContain('"@type":"FAQPage"');

    for (const sporsmal of [
      "Hva er smilefjesordningen?",
      "Hva betyr smil, strekmunn og sur munn?",
      "Hvorfor har nesten alle steder smil på kartet?",
      "Hvor kommer dataene fra?",
      "Er dette Mattilsynets nettside?",
    ]) {
      expect(html).toContain(`>${sporsmal}</h3>`);
    }

    expect(html).toContain("Det dårligste området bestemmer smilefjeset.");
    expect(html).toContain("Smilefjeskartet er et uavhengig prosjekt som bruker Mattilsynets åpne data.");
  });

  it("viser både hentedato og nyeste tilsynsdato, 0–3-karakterer og beregnede nøkkeltall", () => {
    expect(html).toContain(`Hentet ${hentetDato}`);
    expect(html).toContain(`nyeste tilsyn fra ${nyesteTilsynDato}`);

    expect(html).toContain("Smil · karakter 0–1");
    expect(html).toContain("Strekmunn · karakter 2");
    expect(html).toContain("Sur munn · karakter 3");

    expect(html).toContain(`${a.oppfolging.strek.medianDager} dager`);
    expect(html).toContain(`${a.oppfolging.sur.medianDager} dager`);
    expect(html).toContain(`${a.land.total.toLocaleString("nb-NO")} ordinære tilsyn`);
    expect(html).toContain(forsteAar);
    expect(html).toContain(prosent(andel(a.land, "smil")));
    expect(html).toContain(prosent(andel(a.land, "strek")));
    expect(html).toContain(prosent(andel(a.land, "sur"), 1));
  });

  it("inkluderer forbehold om datagrunnlaget, sjekkguide med lenker og engelsk oppsummering", () => {
    expect(html.toLowerCase()).toContain("forsinkelse");
    expect(html.toLowerCase()).toContain("eldre dato for siste tilsyn");
    expect(html.toLowerCase()).toContain("lagt ned");

    expect(html).toContain("Slik sjekker du et spisested før du bestiller bord");
    for (const href of ["/", "/siste", "/kommune", "/analyse", "/rapport", DATASET_URL, NLOD_URL]) {
      expect(html).toContain(`href="${href}"`);
    }

    expect(html).toContain("In English");
    expect(html).toContain("Mattilsynet");
    expect(html).toContain("Norway");
  });
});

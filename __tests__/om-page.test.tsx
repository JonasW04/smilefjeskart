import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import OmSide from "@/app/(site)/om/page";
import { slaaSammen } from "@/lib/analyse";
import { analyse } from "@/lib/server/analyse";
import { getSteder } from "@/lib/server/data";
import { andel, formatDato, prosent, tomFordeling } from "@/lib/stats";

const DATASET_URL = "https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9";
const NLOD_URL = "https://data.norge.no/nlod/no/2.0";

const FAQ_FORVENTET = [
  {
    q: "Hva er smilefjesordningen?",
    a: "Det dårligste området bestemmer smilefjeset.",
  },
  {
    q: "Hva betyr smil, strekmunn og sur munn?",
    a: "Smil betyr ingen eller bare små brudd på regelverket.",
  },
  {
    q: "Hvorfor har nesten alle steder smil på kartet?",
    a: "oppfølgingstilsyn i løpet av dager eller uker",
  },
  {
    q: "Hvor kommer dataene fra?",
    a: "Mattilsynets åpne datasett (NLOD 2.0).",
  },
  {
    q: "Er dette Mattilsynets nettside?",
    a: "Smilefjeskartet er et uavhengig prosjekt som bruker Mattilsynets åpne data.",
  },
];

describe("/om (SSR)", () => {
  const a = analyse();
  const html = renderToStaticMarkup(<OmSide />);
  const utenScript = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
  const hentetDato = formatDato(a.generert.slice(0, 10));
  const nyesteTilsynDato = formatDato(a.sluttDato);
  const forsteAar = String(a.aar[0]?.aar ?? 2016);
  const ordinaerFraForsteAar = a.aar.reduce((acc, rad) => slaaSammen(acc, rad.ordinaer), tomFordeling());
  const stederPaaKart = getSteder().filter((s) => s.lat !== null && s.lng !== null).length;

  it("viser alle 5 FAQ-svar åpent i synlige article-elementer uten lukkede details-elementer", () => {
    expect(utenScript).not.toContain("<details");
    expect(html).toContain('"@type":"FAQPage"');

    const faqStart = utenScript.indexOf('aria-label="Spørsmål og svar"');
    expect(faqStart).toBeGreaterThan(-1);
    const faqSeksjon = utenScript.slice(faqStart, utenScript.indexOf("</section>", faqStart));
    const artikler = faqSeksjon.match(/<article\b[\s\S]*?<\/article>/g) ?? [];
    expect(artikler).toHaveLength(FAQ_FORVENTET.length);

    FAQ_FORVENTET.forEach((faq, idx) => {
      expect(artikler[idx]).toContain(`>${faq.q}</h3>`);
      expect(artikler[idx]).toContain("<p");
      expect(artikler[idx]).toContain(faq.a);
    });
  });

  it("viser periode i samsvar med talt utvalg, medianetiketter med utvalgsstørrelser og 0–3-karakterer", () => {
    expect(utenScript).toContain(`Hentet ${hentetDato}`);
    expect(utenScript).toContain(`nyeste tilsyn fra ${nyesteTilsynDato}`);

    expect(utenScript).toContain("Smil · karakter 0–1");
    expect(utenScript).toContain("Strekmunn · karakter 2");
    expect(utenScript).toContain("Sur munn · karakter 3");

    expect(utenScript).toContain("Median tid til neste registrerte tilsyn");
    expect(utenScript).not.toContain("Median tid til oppfølgingstilsyn");
    expect(utenScript).toContain("senere registrert tilsyn");
    expect(utenScript).toContain("oppfølgings- og ordinære tilsyn");

    const strekN = a.oppfolging.strek.n.toLocaleString("nb-NO");
    const surN = a.oppfolging.sur.n.toLocaleString("nb-NO");
    expect(utenScript).toContain(`${a.oppfolging.strek.medianDager} dager etter strekmunn (n = ${strekN})`);
    expect(utenScript).toContain(`${a.oppfolging.sur.medianDager} dager etter sur munn (n = ${surN})`);

    expect(utenScript).toContain(
      `${ordinaerFraForsteAar.total.toLocaleString("nb-NO")} ordinære tilsyn (${forsteAar}–${nyesteTilsynDato})`,
    );
    expect(utenScript).toContain(prosent(andel(ordinaerFraForsteAar, "smil")));
    expect(utenScript).toContain(prosent(andel(ordinaerFraForsteAar, "strek")));
    expect(utenScript).toContain(prosent(andel(ordinaerFraForsteAar, "sur"), 1));
  });

  it("beskriver datasettdekning og kartantall, nyansert fjerning/navnebytte, sjekkguide og engelsk oppsummering", () => {
    expect(utenScript).toContain(
      `Datasettet dekker ${a.antallTilsyn.toLocaleString("nb-NO")} smilefjestilsyn hos ${a.antallSteder.toLocaleString("nb-NO")} serveringssteder`,
    );
    expect(utenScript).toContain(`${stederPaaKart.toLocaleString("nb-NO")} er plassert på kartet`);
    expect(utenScript).not.toContain("samlet på ett kart");

    expect(utenScript.toLowerCase()).toContain("forsinkelse");
    expect(utenScript.toLowerCase()).toContain("eldre dato for siste tilsyn");
    expect(utenScript).toContain("bytter navn");
    expect(utenScript).toContain("ny URL");
    expect(utenScript).toContain("forsvinner fra datasettet betyr ikke alene at stedet er lagt ned");

    expect(utenScript).toContain("Slik sjekker du et spisested før du bestiller bord");
    for (const href of ["/", "/siste", "/kommune", "/analyse", "/rapport", DATASET_URL, NLOD_URL]) {
      expect(utenScript).toContain(`href="${href}"`);
    }

    expect(utenScript).toContain("In English");
    expect(utenScript).toContain("dataset across Norway");
    expect(utenScript).toContain(
      `covering ${a.antallTilsyn.toLocaleString("en-US")} inspections at ${a.antallSteder.toLocaleString("en-US")} venues (${stederPaaKart.toLocaleString("en-US")} plotted on the map)`,
    );
  });
});

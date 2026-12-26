import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lokalMetadata, lokalSmuler, lokalUrl } from "@/components/analyse/LokalSide";
import { omradeH1, omradeMetadata, omradeTittel, stederOverskrift } from "@/components/analyse/OmradeSide";
import { lesSide, stederSideParams } from "@/components/analyse/StederSide";
import { STORE_KOMMUNER } from "@/components/kart/KartVenter";
import { tall } from "@/lib/chart";
import { erStille, STILLE_DAGER } from "@/lib/ferskhet";
import { antallOrd, omradeBrodsmulerLd, TITTEL_MAKS } from "@/lib/seo";
import { finnSted, getSteder } from "@/lib/server/data";
import { getLokalSide, lokaleSider } from "@/lib/server/lokal";
import { getOmrade, kommuner } from "@/lib/server/omrader";
import { andel, prosent } from "@/lib/stats";
import { antallSider, HELE_LISTA_MAKS, PER_SIDE, sideUtsnitt } from "@/lib/stedliste";
import { oppdaterTidligere, type Tidligere } from "@/lib/tidligere";
import type { Sted } from "@/lib/types";

const sted = (id: string, slug: string): Sted => ({ id, slug, tilsyn: [] }) as unknown as Sted;

describe("oppdaterTidligere", () => {
  it("husker steder som forsvinner, og beholder datoen de først forsvant", () => {
    const forrige = [sted("a", "kafe-a"), sted("b", "kafe-b")];
    const t1 = oppdaterTidligere({}, forrige, [sted("a", "kafe-a")], "2026-11-01");
    expect(t1["kafe-b"]).toMatchObject({ id: "b", fjernet: "2026-11-01" });
    const t2 = oppdaterTidligere(t1, [sted("a", "kafe-a")], [sted("a", "kafe-a")], "2026-11-02");
    expect(t2["kafe-b"].fjernet).toBe("2026-11-01");
  });

  it("husker den gamle slugen når et sted bytter navn, og glemmer en slug som er i bruk igjen", () => {
    const t1 = oppdaterTidligere({}, [sted("a", "gammelt-navn")], [sted("a", "nytt-navn")], "2026-11-01");
    expect(t1["gammelt-navn"].id).toBe("a");
    const t2 = oppdaterTidligere(t1, [sted("a", "nytt-navn")], [sted("a", "gammelt-navn")], "2026-11-02");
    expect(Object.keys(t2)).toEqual(["nytt-navn"]);
  });
});

describe("generated/tidligere.json", () => {
  const t = JSON.parse(fs.readFileSync(path.join(process.cwd(), "generated", "tidligere.json"), "utf8")) as Tidligere;

  it("har bare slugs som ikke er i bruk", () => {
    const iBruk = new Set(getSteder().map((s) => s.slug));
    expect(Object.keys(t).filter((slug) => iBruk.has(slug))).toEqual([]);
  });

  it("sender et omdøpt sted videre og viser et forsvunnet sted i stedet for 404", () => {
    const aktiveIder = new Map(getSteder().map((s) => [s.id, s.slug]));
    const [omdopt, o] = Object.entries(t).find(([, v]) => aktiveIder.has(v.id)) ?? [];
    const [borte, b] = Object.entries(t).find(([, v]) => !aktiveIder.has(v.id)) ?? [];
    expect(omdopt && borte).toBeTruthy();
    expect(finnSted(omdopt!)).toEqual({ type: "flyttet", slug: aktiveIder.get(o!.id) });
    expect(finnSted(borte!)).toMatchObject({ type: "fjernet", fjernet: b!.fjernet });
    expect(finnSted("finnes-ikke-i-det-hele-tatt")).toBeNull();
  });
});

describe("erStille", () => {
  it("regner data som stillestående etter mer enn en uke uten nye tilsyn", () => {
    expect(STILLE_DAGER).toBe(7);
    expect(erStille("2026-11-17", "2026-11-24")).toBe(false);
    expect(erStille("2026-11-17", "2026-11-25")).toBe(true);
  });
});

describe("hele stedslista side for side", () => {
  it("lager sider bare når områdesiden ikke lister alle stedene selv", () => {
    expect(antallSider(HELE_LISTA_MAKS)).toBe(0);
    expect(antallSider(HELE_LISTA_MAKS + 1)).toBe(1);
    expect(antallSider(PER_SIDE * 2 + 1)).toBe(3);
    expect(sideUtsnitt([1, 2, 3], 1)).toEqual([1, 2, 3]);
  });

  it("lenker til hvert sted i en stor kommune nøyaktig én gang", () => {
    const oslo = getOmrade("kommune", "oslo")!;
    const sider = stederSideParams([oslo]);
    expect(sider.length).toBe(Math.ceil(oslo.steder.length / PER_SIDE));
    expect(lesSide(oslo, String(sider.length))).toBe(sider.length);
    expect(lesSide(oslo, String(sider.length + 1))).toBeNull();
    expect(lesSide(oslo, "01")).toBeNull();
  });
});

describe("kommunesider", () => {
  it("leder tittel og overskrift med «Smilefjes i»", () => {
    const oslo = getOmrade("kommune", "oslo")!;
    expect(omradeTittel(oslo)).toMatch(/^Smilefjes i Oslo: [\d\s]+ spisesteder og siste tilsyn$/);
    expect(omradeH1(oslo)).toBe("Smilefjes i Oslo");
  });

  it("forsiden lenker til kommuner som finnes", () => {
    const slugs = new Set(kommuner().map((k) => k.slug));
    expect(STORE_KOMMUNER.filter(([slug]) => !slugs.has(slug))).toEqual([]);
  });

  it("holder alle kommunetitler innenfor 60 tegn og metabeskrivelser innenfor 155 tegn", () => {
    const alle = kommuner();
    expect(alle.length).toBeGreaterThan(300);
    const forLangeTitler: string[] = [];
    const forLangeBeskrivelser: string[] = [];

    for (const k of alle) {
      const meta = omradeMetadata(k);
      const title = String(meta.title ?? "");
      const description = String(meta.description ?? "");
      if (title.length > TITTEL_MAKS) forLangeTitler.push(`${k.slug} (${title.length}): ${title}`);
      if (description.length > 155) forLangeBeskrivelser.push(`${k.slug} (${description.length}): ${description}`);
    }

    expect(forLangeTitler).toEqual([]);
    expect(forLangeBeskrivelser).toEqual([]);
  });

  it("bruker bokmål entall og flertall riktig for antall serveringssteder", () => {
    const enkeltsteder = kommuner().filter((k) => k.steder.length === 1);
    const flersteder = kommuner().filter((k) => k.steder.length > 1);
    expect(enkeltsteder.length).toBeGreaterThan(0);
    expect(flersteder.length).toBeGreaterThan(0);

    for (const k of enkeltsteder) {
      const meta = omradeMetadata(k);
      const title = String(meta.title ?? "");
      const description = String(meta.description ?? "");
      expect(title).toContain("1 spisested");
      expect(title).not.toContain("1 spisesteder");
      expect(description).toContain("1 serveringssted");
      expect(description).not.toContain("1 serveringssteder");
    }

    const oslo = getOmrade("kommune", "oslo")!;
    const metaOslo = omradeMetadata(oslo);
    expect(String(metaOslo.title)).toContain("spisesteder");
    expect(String(metaOslo.description)).toContain("serveringssteder");

    expect(antallOrd(0, "sted", "steder")).toBe("0 steder");
    expect(antallOrd(1, "sted", "steder")).toBe("1 sted");
    expect(antallOrd(2, "sted", "steder")).toBe("2 steder");
    expect(stederOverskrift(1)).toBe("1 sted");
    expect(stederOverskrift(2)).toBe("Alle 2 steder");
  });

  it("skiller begge Herøy-kommunene med fylke i tittel, H1 og beskrivelse", () => {
    const nordland = getOmrade("kommune", "heroy-nordland")!;
    const more = getOmrade("kommune", "heroy-more-og-romsdal")!;
    expect(nordland).toBeTruthy();
    expect(more).toBeTruthy();

    const metaNordland = omradeMetadata(nordland);
    const metaMore = omradeMetadata(more);

    expect(omradeH1(nordland)).toBe("Smilefjes i Herøy (Nordland)");
    expect(omradeH1(more)).toBe("Smilefjes i Herøy (Møre og Romsdal)");
    expect(String(metaNordland.title)).toContain("Herøy (Nordland)");
    expect(String(metaMore.title)).toContain("Herøy (Møre og Romsdal)");
    expect(String(metaNordland.description)).toContain("Herøy (Nordland)");
    expect(String(metaMore.description)).toContain("Herøy (Møre og Romsdal)");
    expect(String(metaNordland.title).length).toBeLessThanOrEqual(TITTEL_MAKS);
    expect(String(metaMore.title).length).toBeLessThanOrEqual(TITTEL_MAKS);
    expect(String(metaNordland.description).length).toBeLessThanOrEqual(155);
    expect(String(metaMore.description).length).toBeLessThanOrEqual(155);
  });
});

describe("lokale kommunesider", () => {
  it("holder alle lokale sidetitler innenfor 60 tegn og metabeskrivelser innenfor 155 tegn", () => {
    const sider = lokaleSider();
    expect(sider.length).toBeGreaterThan(100);
    const forLangeTitler: string[] = [];
    const forLangeBeskrivelser: string[] = [];

    for (const s of sider) {
      const meta = lokalMetadata(s);
      const title = String(meta.title ?? "");
      const description = String(meta.description ?? "");
      const ogDescription = String(meta.openGraph?.description ?? "");
      const twitterDescription = String(meta.twitter?.description ?? "");
      if (title.length > TITTEL_MAKS) forLangeTitler.push(`${s.kommune.slug}/${s.slug} (${title.length}): ${title}`);
      if (description.length > 155) forLangeBeskrivelser.push(`${s.kommune.slug}/${s.slug} (${description.length}): ${description}`);
      if (ogDescription.length > 155) forLangeBeskrivelser.push(`${s.kommune.slug}/${s.slug} og (${ogDescription.length}): ${ogDescription}`);
      if (twitterDescription.length > 155)
        forLangeBeskrivelser.push(`${s.kommune.slug}/${s.slug} twitter (${twitterDescription.length}): ${twitterDescription}`);
    }

    expect(forLangeTitler).toEqual([]);
    expect(forLangeBeskrivelser).toEqual([]);
  });

  it("parer ordinært tilsynstall med ordinær smilandel når oppfølgingstilsyn gir ulik totalandel", () => {
    const osloSushi = getLokalSide("oslo", "sushi")!;
    expect(osloSushi).toBeTruthy();
    expect(osloSushi.tilsyn).toBeGreaterThan(osloSushi.ordinaer.total);

    const ekteMeta = lokalMetadata(osloSushi);
    const ekteBeskrivelse = String(ekteMeta.description ?? "");
    const ekteSmil = prosent(andel(osloSushi.ordinaer, "smil"));
    const ekteKommuneSmil = prosent(andel(osloSushi.kommune.ordinaer, "smil"));
    expect(ekteBeskrivelse).toContain(
      `(${tall(osloSushi.ordinaer.total)} ordinære tilsyn). ${ekteSmil} endte med smil, mot ${ekteKommuneSmil} i kommunen.`,
    );
    expect(ekteBeskrivelse).not.toContain(`(${tall(osloSushi.tilsyn)} tilsyn)`);
    expect(ekteBeskrivelse.length).toBeLessThanOrEqual(155);
    expect(ekteMeta.openGraph?.description).toBe(ekteBeskrivelse);
    expect(ekteMeta.twitter?.description).toBe(ekteBeskrivelse);

    // Syntetisk tilfelle med mange oppfølgingstilsyn der ordinær andel (50 %) skiller seg tydelig fra total (80 %).
    const medOppfolging = {
      ...osloSushi,
      tilsyn: 10,
      ordinaer: { smil: 2, strek: 2, sur: 0, total: 4 },
      kommune: {
        ...osloSushi.kommune,
        tilsyn: 150,
        ordinaer: { smil: 70, strek: 20, sur: 10, total: 100 },
      },
    };
    const meta = lokalMetadata(medOppfolging);
    const description = String(meta.description ?? "");
    expect(description).toContain("(4 ordinære tilsyn). 50 % endte med smil, mot 70 % i kommunen.");
    expect(description).not.toContain("10 tilsyn");
    expect(description).not.toContain("80 %");
    expect(description.length).toBeLessThanOrEqual(155);
    expect(meta.openGraph?.description).toBe(description);
    expect(meta.twitter?.description).toBe(description);
  });

  it("starter brødsmulene på /kommune, hopper over duplikatfylke for Oslo og samsvarer med JSON-LD", () => {
    const sider = lokaleSider();
    const osloSide = sider.find((s) => s.kommune.slug === "oslo")!;
    const annenSide = sider.find((s) => s.kommune.slug !== "oslo" && s.kommune.fylkeSlug)!;

    const osloSmuler = lokalSmuler(osloSide, { navn: "Oslo", slug: "oslo" });
    expect(osloSmuler).toEqual([
      { navn: "Kommuner", href: "/kommune" },
      { navn: "Oslo", href: "/kommune/oslo" },
      { navn: osloSide.navn },
    ]);
    expect(
      omradeBrodsmulerLd(osloSmuler, lokalUrl(osloSide)).itemListElement.map((e) => `${e.position} ${e.name} ${e.item}`),
    ).toEqual([
      "1 Kommuner https://smilefjeskartet.no/kommune",
      "2 Oslo https://smilefjeskartet.no/kommune/oslo",
      `3 ${osloSide.navn} ${lokalUrl(osloSide)}`,
    ]);

    const fylke = getOmrade("fylke", annenSide.kommune.fylkeSlug!)!;
    const annenSmuler = lokalSmuler(annenSide, fylke);
    expect(annenSmuler).toEqual([
      { navn: "Kommuner", href: "/kommune" },
      { navn: fylke.navn, href: `/fylke/${fylke.slug}` },
      { navn: annenSide.kommune.navn, href: `/kommune/${annenSide.kommune.slug}` },
      { navn: annenSide.navn },
    ]);
    expect(
      omradeBrodsmulerLd(annenSmuler, lokalUrl(annenSide)).itemListElement.map((e) => `${e.position} ${e.name} ${e.item}`),
    ).toEqual([
      "1 Kommuner https://smilefjeskartet.no/kommune",
      `2 ${fylke.navn} https://smilefjeskartet.no/fylke/${fylke.slug}`,
      `3 ${annenSide.kommune.navn} https://smilefjeskartet.no/kommune/${annenSide.kommune.slug}`,
      `4 ${annenSide.navn} ${lokalUrl(annenSide)}`,
    ]);
  });
});

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { omradeH1, omradeTittel } from "@/components/analyse/OmradeSide";
import { lesSide, stederSideParams } from "@/components/analyse/StederSide";
import { STORE_KOMMUNER } from "@/components/kart/KartVenter";
import { erStille, STILLE_DAGER } from "@/lib/ferskhet";
import { finnSted, getSteder } from "@/lib/server/data";
import { getOmrade, kommuner } from "@/lib/server/omrader";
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
});

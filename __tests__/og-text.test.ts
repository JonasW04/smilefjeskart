import { describe, expect, it } from "vitest";
import { OG_TEXT_PRESETS, OG_WRAP_STYLE, longestTokenLength, ogTitleFontSize, ogTitleStyle } from "@/lib/og-text";

describe("longestTokenLength", () => {
  it("finner lengste ord uten mellomrom", () => {
    expect(longestTokenLength("Egon Søndre")).toBe(6);
    expect(longestTokenLength("Max Hamburgerrestauranger")).toBe(21);
    expect(longestTokenLength("  Miriams.asian.lunchrom.cafe.take-away.AS  ")).toBe(40);
  });

  it("håndterer tom og blank tekst", () => {
    expect(longestTokenLength("")).toBe(0);
    expect(longestTokenLength("   \t\n  ")).toBe(0);
  });
});

describe("ogTitleFontSize", () => {
  it("bevarer stor typografi for korte og vanlige navn", () => {
    expect(ogTitleFontSize("Egon Søndre", "kort")).toBe(116);
    expect(ogTitleFontSize("Egon Søndre", "og")).toBe(70);
    expect(ogTitleFontSize("Ukjent sted", "og")).toBe(70);
    expect(ogTitleFontSize("Bølgen & Moi, Bærum", "kort")).toBe(116);
    expect(ogTitleFontSize("Bølgen & Moi, Bærum", "og")).toBe(70);
  });

  it("bevarer lengdetrinn for navn med flere vanlige ord", () => {
    expect(ogTitleFontSize("Fiskeriet Youngstorget", "kort")).toBe(92);
    expect(ogTitleFontSize("Fiskeriet Youngstorget", "og")).toBe(70);
    expect(ogTitleFontSize("Café Sør og Bar ved Youngstorget i Oslo", "kort")).toBe(72);
    expect(ogTitleFontSize("Café Sør og Bar ved Youngstorget i Oslo", "og")).toBe(54);
  });

  it("skalerer ned lange norske sammensatte ord så de får plass i beholderen", () => {
    const hardangerKort = ogTitleFontSize("Hardangerviddahallen", "kort");
    const ekebergKort = ogTitleFontSize("Ekebergrestauranten", "kort");
    expect(hardangerKort).toBeLessThan(92);
    expect(hardangerKort).toBeGreaterThanOrEqual(OG_TEXT_PRESETS.kort.minFontSize);
    expect(ekebergKort).toBeLessThan(92);
    expect(ekebergKort).toBeGreaterThanOrEqual(OG_TEXT_PRESETS.kort.minFontSize);

    const hardangerOg = ogTitleFontSize("Hardangerviddahallen", "og");
    const ekebergOg = ogTitleFontSize("Ekebergrestauranten", "og");
    expect(hardangerOg).toBeLessThan(70);
    expect(hardangerOg).toBeGreaterThanOrEqual(OG_TEXT_PRESETS.og.minFontSize);
    expect(ekebergOg).toBeLessThan(70);
    expect(ekebergOg).toBeGreaterThanOrEqual(OG_TEXT_PRESETS.og.minFontSize);
  });

  it("stopper ved lesbart gulv for ekstremt lange udelte ord med tegnsetting", () => {
    expect(ogTitleFontSize("Miriams.asian.lunchrom.cafe.take-away.AS", "kort")).toBe(OG_TEXT_PRESETS.kort.minFontSize);
    expect(ogTitleFontSize("Miriams.asian.lunchrom.cafe.take-away.AS", "og")).toBe(OG_TEXT_PRESETS.og.minFontSize);
    expect(ogTitleFontSize("Vinterhaven/Biblioteksbaren", "kort")).toBe(OG_TEXT_PRESETS.kort.minFontSize);
    expect(ogTitleFontSize("Vinterhaven/Biblioteksbaren", "og")).toBe(OG_TEXT_PRESETS.og.minFontSize);
  });

  it("håndterer norske tegn (æ, ø, å) uten å feile", () => {
    const kortSize = ogTitleFontSize("Stiftelsen Nøstetangensenteret, Café Blåbær", "kort");
    const ogSize = ogTitleFontSize("Stiftelsen Nøstetangensenteret, Café Blåbær", "og");
    expect(kortSize).toBeGreaterThanOrEqual(OG_TEXT_PRESETS.kort.minFontSize);
    expect(kortSize).toBeLessThanOrEqual(72);
    expect(ogSize).toBeGreaterThanOrEqual(OG_TEXT_PRESETS.og.minFontSize);
    expect(ogSize).toBeLessThanOrEqual(54);
  });

  it("håndterer tom og blank tekst trygt", () => {
    expect(ogTitleFontSize("", "kort")).toBe(116);
    expect(ogTitleFontSize("   ", "kort")).toBe(116);
    expect(ogTitleFontSize("", "og")).toBe(70);
    expect(ogTitleFontSize("   ", "og")).toBe(70);
  });
});

describe("ogTitleStyle", () => {
  it("returnerer Satori-sikre brytestiler sammen med beregnet skriftstørrelse", () => {
    expect(ogTitleStyle("Hardangerviddahallen", "kort")).toEqual({
      ...OG_WRAP_STYLE,
      width: "100%",
      maxWidth: "100%",
      overflowWrap: "break-word",
      wordBreak: "break-word",
      fontSize: ogTitleFontSize("Hardangerviddahallen", "kort"),
    });

    expect(ogTitleStyle("Miriams.asian.lunchrom.cafe.take-away.AS", "og")).toEqual({
      ...OG_WRAP_STYLE,
      fontSize: OG_TEXT_PRESETS.og.minFontSize,
    });
  });
});

import type { CSSProperties } from "react";

export type OgTextPreset = "kort" | "og";

interface OgPresetConfig {
  /** Tilgjengelig innholdsbredde for tittelbeholderen i piksler. */
  containerWidth: number;
  /** Minste lesbare skriftstørrelse før lange ord heller brytes over flere linjer. */
  minFontSize: number;
  /** Basisstørrelse ut fra total tegnlengde (bevarer typografi for korte og vanlige navn). */
  baseSize: (length: number) => number;
}

/**
 * Konservativ gjennomsnittlig tegnbredde (i em) for Bricolage Grotesque ExtraBold.
 * Tar høyde for brede norske tegn (Æ, Ø, Å) og store bokstaver.
 */
const CHAR_WIDTH_FACTOR = 0.62;

export const OG_TEXT_PRESETS: Record<OgTextPreset, OgPresetConfig> = {
  kort: {
    containerWidth: 828,
    minFontSize: 52,
    baseSize: (length) => (length > 34 ? 72 : length > 20 ? 92 : 116),
  },
  og: {
    containerWidth: 626,
    minFontSize: 42,
    baseSize: (length) => (length > 28 ? 54 : 70),
  },
};

/** Satori-sikre brytestiler som holder lange og udelte ord innenfor beholderen. */
export const OG_WRAP_STYLE = {
  width: "100%",
  maxWidth: "100%",
  overflowWrap: "break-word",
  wordBreak: "break-word",
} as const satisfies CSSProperties;

/** Lengden på det lengste sammenhengende ordet (uten mellomrom) i teksten. */
export function longestTokenLength(text: string): number {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  let max = 0;
  for (const token of tokens) {
    const len = [...token].length;
    if (len > max) max = len;
  }
  return max;
}

/**
 * Beregner skriftstørrelse for stedsnavn på delingskort ut fra både total lengde
 * og lengste sammenhengende ord, med et lesbart gulv.
 */
export function ogTitleFontSize(text: string, preset: OgTextPreset): number {
  const { containerWidth, minFontSize, baseSize } = OG_TEXT_PRESETS[preset];
  const trimmed = text.trim();
  const base = baseSize([...trimmed].length);
  const maxToken = longestTokenLength(trimmed);
  if (maxToken === 0) return base;

  const tokenCap = Math.floor(containerWidth / (maxToken * CHAR_WIDTH_FACTOR));
  return Math.max(minFontSize, Math.min(base, tokenCap));
}

/** Returnerer skriftstørrelse og Satori-sikre brytestiler for stedsnavn på delingskort. */
export function ogTitleStyle(text: string, preset: OgTextPreset): CSSProperties {
  return {
    ...OG_WRAP_STYLE,
    fontSize: ogTitleFontSize(text, preset),
  };
}

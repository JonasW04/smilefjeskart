/** Rene statistikkfunksjoner over steder og tilsyn. */
import { smileFromKarakter, type Smile } from "./smile";
import type { Sted, Tilsyn } from "./types";

export function sisteTilsyn(s: Sted): Tilsyn {
  return s.tilsyn[s.tilsyn.length - 1];
}

export function sisteSmil(s: Sted): Smile | null {
  return smileFromKarakter(sisteTilsyn(s).karakter);
}

export type Fordeling = Record<Smile, number> & { total: number };

export function tomFordeling(): Fordeling {
  return { smil: 0, strek: 0, sur: 0, total: 0 };
}

/** Fordeling av smilefjes for en liste karakterer (ukjente telles ikke). */
export function fordeling(karakterer: Iterable<number>): Fordeling {
  const f = tomFordeling();
  for (const k of karakterer) {
    const s = smileFromKarakter(k);
    if (!s) continue;
    f[s]++;
    f.total++;
  }
  return f;
}

export function andel(f: Fordeling, s: Smile): number {
  return f.total === 0 ? 0 : f[s] / f.total;
}

export function dagerMellom(isoA: string, isoB: string): number {
  return Math.round((Date.parse(isoB) - Date.parse(isoA)) / 86_400_000);
}

export function erGammeltTilsyn(dato: string, iDag: string): boolean {
  return dagerMellom(dato, iDag) > 730;
}

export type StedStats = {
  antall: number;
  forste: string;
  siste: string;
  fordeling: Fordeling;
  antallOppfolging: number;
  /** Lengste rekke med smil på rad (ordinære og oppfølgingstilsyn). */
  lengsteSmilRekke: number;
};

export function stedStats(s: Sted): StedStats {
  let rekke = 0;
  let lengste = 0;
  for (const t of s.tilsyn) {
    if (smileFromKarakter(t.karakter) === "smil") lengste = Math.max(lengste, ++rekke);
    else rekke = 0;
  }
  return {
    antall: s.tilsyn.length,
    forste: s.tilsyn[0].dato,
    siste: sisteTilsyn(s).dato,
    fordeling: fordeling(s.tilsyn.map((t) => t.karakter)),
    antallOppfolging: s.tilsyn.filter((t) => t.oppfolging).length,
    lengsteSmilRekke: lengste,
  };
}

const MND = ["jan.", "feb.", "mars", "apr.", "mai", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "des."];

/** "2026-01-14" → "14. jan. 2026" */
export function formatDato(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d}. ${MND[m - 1]} ${y}`;
}

/** Menneskelig tid siden: "i dag", "for 3 dager siden", "for 2 år siden". */
export function tidSiden(iso: string, naa: Date = new Date()): string {
  const dager = Math.floor((naa.getTime() - Date.parse(iso)) / 86_400_000);
  if (dager <= 0) return "i dag";
  if (dager === 1) return "i går";
  if (dager < 31) return `for ${dager} dager siden`;
  const mnd = Math.floor(dager / 30.44);
  if (mnd < 12) return mnd === 1 ? "for en måned siden" : `for ${mnd} måneder siden`;
  const aar = Math.floor(dager / 365.25);
  return aar === 1 ? "for ett år siden" : `for ${aar} år siden`;
}

export function prosent(x: number, desimaler = 0): string {
  return `${(x * 100).toLocaleString("nb-NO", { maximumFractionDigits: desimaler, minimumFractionDigits: desimaler })} %`;
}

/**
 * Karakterer fra ordinære tilsyn (ikke oppfølging). Nesten alle steder ender med smil
 * etter oppfølging, så det er de ordinære tilsynene som sier noe om hvordan stedet drives.
 */
export function ordinaereKarakterer(s: Sted): number[] {
  return s.tilsyn.filter((t) => !t.oppfolging).map((t) => t.karakter);
}

export function ordinaerFordeling(steder: Iterable<Sted>): Fordeling {
  const f = tomFordeling();
  for (const s of steder) {
    const g = fordeling(ordinaereKarakterer(s));
    f.smil += g.smil;
    f.strek += g.strek;
    f.sur += g.sur;
    f.total += g.total;
  }
  return f;
}

export type RenRekke = {
  /** Dato for første tilsyn i rekka. */
  fra: string;
  /** Antall ordinære tilsyn i rekka. */
  ordinaere: number;
  /** "2019", eller "mars 2024" når forrige tilsyn uten smil var samme år. */
  siden: string;
};

const MND_LANG = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];

/**
 * Smil på hvert eneste tilsyn de siste årene: den sammenhengende rekka bakover fra siste tilsyn der alt
 * har gitt smil. Et tilsyn uten karakter bryter rekka, så "100 % smil" aldri hviler på et hull.
 * Gir null med færre enn `minOrdinaere` ordinære tilsyn i rekka, eller når siste tilsyn er mer enn
 * `maksDager` eldre enn `iDag` (stedet kan ha stengt, og rekka er ikke lenger fersk).
 */
export function renRekke(s: Sted, iDag: string, { minOrdinaere = 3, maksDager = 730 } = {}): RenRekke | null {
  if (dagerMellom(sisteTilsyn(s).dato, iDag) > maksDager) return null;
  let i = s.tilsyn.length;
  let ordinaere = 0;
  while (i > 0 && smileFromKarakter(s.tilsyn[i - 1].karakter) === "smil") {
    i--;
    if (!s.tilsyn[i].oppfolging) ordinaere++;
  }
  if (ordinaere < minOrdinaere) return null;
  const fra = s.tilsyn[i].dato;
  const brudd = i > 0 ? s.tilsyn[i - 1].dato : null;
  const aar = fra.slice(0, 4);
  const siden = brudd && brudd.slice(0, 4) === aar ? `${MND_LANG[Number(fra.slice(5, 7)) - 1]} ${aar}` : aar;
  return { fra, ordinaere, siden };
}

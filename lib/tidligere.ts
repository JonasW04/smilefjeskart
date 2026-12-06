/**
 * Steder som har forsvunnet fra Mattilsynets data: nedlagt, byttet navn eller flyttet. Stedsidene deres er
 * kjent for Google og får fortsatt søk, så de skal ikke bli 404. Har tilsynsobjektet bare fått ny slug
 * (nytt navn eller poststed), sendes den gamle adressen videre dit. Ellers vises siste kjente historikk.
 * Lagret i generated/tidligere.json, nøkkel = den gamle slugen. Ren modul, brukes av datajobben og serveren.
 */
import type { Sted } from "./types";

export type TidligereSted = {
  /** Tilsynsobjektets id, så en ny slug for samme sted kan finnes. */
  id: string;
  /** Første dag stedet manglet i dataene (yyyy-mm-dd). */
  fjernet: string;
  sted: Sted;
};

export type Tidligere = Record<string, TidligereSted>;

/**
 * Legger til steder som fantes i `forrige` men ikke i `naa`, og fjerner oppføringer hvis slug er i bruk igjen.
 * En oppføring som alt finnes, beholder datoen den først forsvant.
 */
export function oppdaterTidligere(tidligere: Tidligere, forrige: readonly Sted[], naa: readonly Sted[], dato: string): Tidligere {
  const iBruk = new Set(naa.map((s) => s.slug));
  const ut: Tidligere = {};
  for (const [slug, t] of Object.entries(tidligere)) if (!iBruk.has(slug)) ut[slug] = t;
  for (const s of forrige) if (!iBruk.has(s.slug) && !ut[s.slug]) ut[s.slug] = { id: s.id, fjernet: dato, sted: s };
  return Object.fromEntries(Object.entries(ut).sort(([a], [b]) => a.localeCompare(b)));
}

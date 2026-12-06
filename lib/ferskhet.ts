/**
 * Om Mattilsynets data har stoppet opp. Mattilsynet publiserer tilsyn med noen dagers forsinkelse, men det er
 * tilsyn nesten hver hverdag, så en uke uten et eneste nytt tilsyn betyr at publiseringen har stanset. Det skjedde
 * 17. november 2026, da både CSV-en og Mattilsynets egen smilefjesside sto stille i over to uker uten at noe feilet.
 */
import { dagerMellom } from "./stats";

/** Så mange dager uten nye tilsyn før dataene regnes som stillestående. */
export const STILLE_DAGER = 7;

/** Dager fra nyeste tilsyn i dataene (`nyeste`) til datoen dataene ble hentet (`hentet`), begge yyyy-mm-dd. */
export function dagerUtenNye(nyeste: string, hentet: string): number {
  return dagerMellom(nyeste, hentet);
}

export function erStille(nyeste: string, hentet: string): boolean {
  return dagerUtenNye(nyeste, hentet) > STILLE_DAGER;
}

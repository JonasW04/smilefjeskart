/**
 * Feiler når nyeste tilsyn i generated/steder.json er mer enn STILLE_DAGER eldre enn dagen i dag. Kjøres sist i
 * den daglige datajobben, så en stanset publisering hos Mattilsynet gir en rød kjøring (og e-post fra GitHub)
 * i stedet for grønne kjøringer uten nye tilsyn. Dataene er alt publisert når denne kjører.
 */
import fs from "node:fs";
import path from "node:path";
import { sisteDato } from "../lib/analyse";
import { dagerUtenNye, erStille, STILLE_DAGER } from "../lib/ferskhet";
import type { Datasett } from "../lib/types";

const datasett = JSON.parse(fs.readFileSync(path.join(process.cwd(), "generated", "steder.json"), "utf8")) as Datasett;
const nyeste = sisteDato(datasett.steder);
const iDag = new Date().toISOString().slice(0, 10);
const dager = dagerUtenNye(nyeste, iDag);

if (erStille(nyeste, iDag)) {
  console.error(
    `::error::Ingen nye tilsyn på ${dager} dager (nyeste er fra ${nyeste}, grensen er ${STILLE_DAGER}). ` +
      "Sjekk om Mattilsynet har flyttet eller stanset tilsyn.csv, og om smilefjes.mattilsynet.no viser nyere tilsyn.",
  );
  process.exit(1);
}
console.log(`Nyeste tilsyn er fra ${nyeste} (${dager} dager siden).`);

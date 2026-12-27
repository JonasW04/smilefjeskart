import type { LokaltTilsyn } from "@/lib/lokal";
import { SMILE_LABEL, smileFromKarakter } from "@/lib/smile";
import { kindFromKarakter } from "@/lib/smiley";
import { formatDato } from "@/lib/stats";
import StedRader, { tilsynSrTekst } from "./StedRader";

/** Tilsyn med sted og dato. `visKommune` når stedene ligger i flere kommuner (fylke, kjede). */
export function TilsynListe({ liste, visKommune = false }: { liste: LokaltTilsyn[]; visKommune?: boolean }) {
  return (
    <StedRader
      rader={liste.map(({ sted, tilsyn }, i) => {
        const smile = smileFromKarakter(tilsyn.karakter);
        return {
          key: `${sted.id}-${tilsyn.dato}-${i}`,
          slug: sted.slug,
          navn: sted.navn,
          kind: kindFromKarakter(tilsyn.karakter),
          label: smile ? SMILE_LABEL[smile] : "Ukjent",
          srTekst: tilsynSrTekst(tilsyn.karakter, tilsyn.oppfolging),
          under: visKommune ? (sted.kommune ?? sted.poststed) : sted.adresse || sted.poststed,
          meta: formatDato(tilsyn.dato),
        };
      })}
    />
  );
}

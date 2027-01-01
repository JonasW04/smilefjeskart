"use client";

import { useEffect, useState } from "react";
import { kopier } from "./del/deling";

/** Tekst eller kode i en boks med kopier-knapp. Teksten kan også markeres og kopieres for hånd. */
export default function KopierKode({ tekst, etikett = "Kopier", kode = true }: { tekst: string; etikett?: string; kode?: boolean }) {
  const [tilstand, setTilstand] = useState<{ status: "klar" | "kopiert" | "feil"; forsok: number }>({ status: "klar", forsok: 0 });

  useEffect(() => {
    if (tilstand.status === "klar") return;
    const t = setTimeout(() => setTilstand((prev) => ({ ...prev, status: "klar" })), 2000);
    return () => clearTimeout(t);
  }, [tilstand]);

  return (
    <div className="space-y-2">
      {kode ? (
        <pre className="select-all overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-paper p-3 text-xs">
          <code>{tekst}</code>
        </pre>
      ) : (
        <p className="select-all rounded-xl bg-paper p-3 text-sm">{tekst}</p>
      )}
      <button
        type="button"
        className="btn text-sm"
        onClick={async () => {
          const ok = await kopier(tekst);
          setTilstand((prev) => ({ status: ok ? "kopiert" : "feil", forsok: prev.forsok + 1 }));
        }}
      >
        <span aria-live="polite">
          {tilstand.status === "kopiert"
            ? "✅ Kopiert!"
            : tilstand.status === "feil"
              ? "😬 Marker og kopier selv"
              : `📋 ${etikett}`}
        </span>
      </button>
    </div>
  );
}

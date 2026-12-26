import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { SMILE_LABEL, smileFromKarakter } from "../lib/smile";
import { dagerMellom, formatDato, sisteTilsyn } from "../lib/stats";
import type { Tidligere } from "../lib/tidligere";
import type { Datasett, Sted } from "../lib/types";

const MOBIL = { width: 375, height: 740 };

type TestSteder = {
  aktiv: Sted;
  oppfolging: Sted;
  gammel: Sted;
  fjernet: { slug: string; navn: string; fjernet: string };
};

let cache: TestSteder | null = null;

/**
 * Velger teststeder dynamisk fra lokalt bygde datafiler slik at testen tåler daglige
 * dataoppdateringer uten hardkodede slugs.
 */
function hentTestSteder(): TestSteder {
  if (cache) return cache;

  const datasett = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "generated", "steder.json"), "utf8"),
  ) as Datasett;
  const tidligere = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "generated", "tidligere.json"), "utf8"),
  ) as Tidligere;

  const iDag = datasett.generert.slice(0, 10);
  const aktivEtterId = new Set(datasett.steder.map((s) => s.id));
  const medKoordinater = (s: Sted) => s.lat !== null && s.lng !== null && s.tilsyn.length > 0;

  const aktiv =
    datasett.steder.find((s) => {
      if (!medKoordinater(s)) return false;
      const siste = sisteTilsyn(s);
      return smileFromKarakter(siste.karakter) !== null && !siste.oppfolging && dagerMellom(siste.dato, iDag) <= 730;
    }) ?? datasett.steder.find(medKoordinater);

  const oppfolging = datasett.steder.find((s) => medKoordinater(s) && sisteTilsyn(s).oppfolging);

  const gammel = datasett.steder.find(
    (s) => medKoordinater(s) && dagerMellom(sisteTilsyn(s).dato, iDag) > 730,
  );

  let fjernet: TestSteder["fjernet"] | null = null;
  for (const [slug, info] of Object.entries(tidligere)) {
    if (!aktivEtterId.has(info.id)) {
      fjernet = { slug, navn: info.sted.navn, fjernet: info.fjernet };
      break;
    }
  }

  if (!aktiv || !oppfolging || !gammel || !fjernet) {
    throw new Error("Fant ikke alle nødvendige teststeder i generated/steder.json og generated/tidligere.json");
  }

  cache = { aktiv, oppfolging, gammel, fjernet };
  return cache;
}

function samleKritiskeFeil(page: Page): () => string[] {
  const feil: string[] = [];
  page.on("pageerror", (err) => {
    feil.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const tekst = msg.text();
    const url = msg.location().url;
    // Lokal produksjonsserver mangler Vercel Web Analytics-skriptet, som gir forventet 404-støy.
    if (url.includes("/_vercel/insights/script.js") || tekst.includes("/_vercel/insights/script.js") || tekst.includes("insights")) {
      return;
    }
    feil.push(`console.error: ${tekst} (${url})`);
  });
  return () => feil;
}

test.describe("Mobil: stedsside til kart og StedPanel", () => {
  test("aktivt sted åpner kartet med StedPanel, synlig luft under søket og Tilbake til stedssiden", async ({ page }) => {
    await page.setViewportSize(MOBIL);
    const hentFeil = samleKritiskeFeil(page);
    const { aktiv } = hentTestSteder();
    const siste = sisteTilsyn(aktiv);
    const smil = smileFromKarakter(siste.karakter);
    const forventetResultat = smil ? SMILE_LABEL[smil] : "Ukjent";
    const forventetDato = formatDato(siste.dato);

    await page.goto(`/sted/${encodeURIComponent(aktiv.slug)}`);

    const hero = page.locator("article section").first();
    await expect(hero.getByRole("heading", { level: 1 })).toContainText(aktiv.navn);
    await expect(hero).toContainText(forventetResultat);
    await expect(hero).toContainText(forventetDato);

    const visPaKartet = hero.getByRole("link", { name: /Vis på kartet/ });
    await expect(visPaKartet).toBeVisible();
    await expect(visPaKartet).toHaveAttribute("href", `/?sted=${encodeURIComponent(aktiv.slug)}`);

    await visPaKartet.click();

    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    await expect.poll(() => new URL(page.url()).searchParams.get("sted")).toBe(aktiv.slug);

    const panel = page.locator(`aside[aria-label="Om ${aktiv.navn}"]`);
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText(aktiv.navn);
    await expect(panel.getByRole("link", { name: "Se hele historikken →" })).toHaveAttribute(
      "href",
      `/sted/${aktiv.slug}`,
    );

    // Det skal være synlig luft mellom søke-/filterlinjen øverst og StedPanel nederst.
    const sokBoks = await page.getByRole("combobox").first().boundingBox();
    const filterBoks = await page.getByRole("button", { name: /Filter og forklaring/ }).boundingBox();
    const panelBoks = await panel.boundingBox();
    expect(sokBoks).not.toBeNull();
    expect(filterBoks).not.toBeNull();
    expect(panelBoks).not.toBeNull();
    if (sokBoks && filterBoks && panelBoks) {
      const toppBunn = Math.max(sokBoks.y + sokBoks.height, filterBoks.y + filterBoks.height);
      expect(panelBoks.y).toBeGreaterThan(toppBunn);
    }

    // Ett trykk på nettleserens Tilbake-knapp skal føre tilbake til stedssiden.
    await page.goBack();
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/sted/${aktiv.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(aktiv.navn);

    expect(hentFeil()).toEqual([]);
  });

  test("oppfølgingstilsyn vises både på stedssiden og i StedPanel etter «Vis på kartet»", async ({ page }) => {
    await page.setViewportSize(MOBIL);
    const { oppfolging } = hentTestSteder();

    await page.goto(`/sted/${encodeURIComponent(oppfolging.slug)}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(oppfolging.navn);
    await expect(page.getByText(/oppfølgingstilsyn/i).first()).toBeVisible();

    await page.getByRole("link", { name: /Vis på kartet/ }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("sted")).toBe(oppfolging.slug);

    const panel = page.locator(`aside[aria-label="Om ${oppfolging.navn}"]`);
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel).toContainText("oppfølgingstilsyn");
  });

  test("fjernet sted viser statusbanner og skjuler «Vis på kartet»", async ({ page }) => {
    await page.setViewportSize(MOBIL);
    const { fjernet } = hentTestSteder();

    await page.goto(`/sted/${encodeURIComponent(fjernet.slug)}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(fjernet.navn);

    const status = page.getByRole("status").filter({ hasText: "ikke lenger med i Mattilsynets smilefjesregister" });
    await expect(status).toBeVisible();
    await expect(page.getByRole("link", { name: /Vis på kartet/ })).toHaveCount(0);
  });

  test("tregt svar fra /api/sted/[slug] viser lasteskjelett før StedPanel rendres", async ({ page }) => {
    await page.setViewportSize(MOBIL);
    const { aktiv } = hentTestSteder();

    let slippSvar!: () => void;
    const venterPaSvar = new Promise<void>((resolve) => {
      slippSvar = resolve;
    });

    await page.route(`**/api/sted/${encodeURIComponent(aktiv.slug)}`, async (route) => {
      await venterPaSvar;
      await route.continue();
    });

    await page.goto(`/?sted=${encodeURIComponent(aktiv.slug)}`);

    const skjelett = page.locator('aside [aria-busy="true"]');
    await expect(skjelett).toBeVisible({ timeout: 15_000 });

    slippSvar();

    const panel = page.locator(`aside[aria-label="Om ${aktiv.navn}"]`);
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(skjelett).toHaveCount(0);
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText(aktiv.navn);
  });

  test("fokus lander på Lukk-knappen i StedPanel, og Escape lukker panelet og fjerner ?sted=", async ({ page }) => {
    await page.setViewportSize(MOBIL);
    const { aktiv } = hentTestSteder();

    await page.goto(`/?sted=${encodeURIComponent(aktiv.slug)}`);

    const panel = page.locator(`aside[aria-label="Om ${aktiv.navn}"]`);
    await expect(panel).toBeVisible({ timeout: 15_000 });

    const lukk = panel.getByRole("button", { name: "Lukk" });
    await expect(lukk).toBeFocused();

    await page.keyboard.press("Escape");

    await expect(panel).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.has("sted")).toBe(false);
  });

  test("HTTP 500 fra /api/sted/[slug] på mobil viser feilmelding, «Prøv igjen» og lenke til stedssiden", async ({ page }) => {
    await page.setViewportSize(MOBIL);
    const { aktiv } = hentTestSteder();

    let tillat = false;
    await page.route(`**/api/sted/${encodeURIComponent(aktiv.slug)}`, (route) =>
      tillat
        ? route.continue()
        : route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ feil: "Serverfeil" }),
          }),
    );

    await page.goto(`/?sted=${encodeURIComponent(aktiv.slug)}`);

    const panel = page.locator("aside");
    await expect(panel.getByRole("alert")).toBeVisible({ timeout: 15_000 });
    await expect(panel.getByRole("alert")).toContainText("Oi, klarte ikke å hente stedet akkurat nå.");
    const provIgjen = panel.getByRole("button", { name: "Prøv igjen" });
    await expect(provIgjen).toBeVisible();
    await expect(panel.getByRole("link", { name: "Åpne stedssiden →" })).toHaveAttribute(
      "href",
      `/sted/${encodeURIComponent(aktiv.slug)}`,
    );

    tillat = true;
    await provIgjen.click();

    await expect(page.locator(`aside[aria-label="Om ${aktiv.navn}"]`)).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("Kjente mobilfeil (regression guards klare til aktivering)", () => {
  // Kjent feil: På korte mobilskjermer (375x560 og 375x500) bruker KartApp.flyTil fast bunn-padding
  // på 45 % av vindushøyden og top: 0, mens StedPanel kan ta opptil 62 % av høyden nedenfra og
  // søke-/filterlinjen ligger øverst. Dermed blir den valgte markøren liggende bak søket eller panelet.
  test.fixme("valgt markør holder seg fri fra søkelinjen og StedPanel på korte mobilskjermer (375x560 og 375x500)", async ({ page }) => {
    const { aktiv } = hentTestSteder();

    for (const viewport of [
      { width: 375, height: 560 },
      { width: 375, height: 500 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(`/?sted=${encodeURIComponent(aktiv.slug)}`);

      const panel = page.locator(`aside[aria-label="Om ${aktiv.navn}"]`);
      await expect(panel).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(1200); // Vent på easeTo-animasjonen i KartApp.flyTil.

      const sokBoks = (await page.getByRole("combobox").first().boundingBox())!;
      const filterBoks = (await page.getByRole("button", { name: /Filter og forklaring/ }).boundingBox())!;
      const panelBoks = (await panel.boundingBox())!;
      const kartBoks = (await page.locator("canvas.maplibregl-canvas").boundingBox())!;

      const toppBunn = Math.max(sokBoks.y + sokBoks.height, filterBoks.y + filterBoks.height);
      const tilgjengeligHoyde = panelBoks.y - toppBunn;
      // På 375x560 og 375x500 må det være nok fri kartflate mellom søk/filter og StedPanel
      // til at valgt markør med valgt-ring (52 px) og luft rundt (minst 80 px) ikke overlapper.
      expect(tilgjengeligHoyde).toBeGreaterThanOrEqual(80);
      expect(panelBoks.y).toBeLessThan(kartBoks.y + kartBoks.height);
    }
  });

  // Kjent feil: Stedssiden viser advarselen «Det er over to år siden forrige tilsyn – ting kan ha endret seg siden.»
  // når siste tilsyn er eldre enn 730 dager, men StedPanel viser ingen tilsvarende advarsel på kartet.
  test.fixme("gammelt tilsyn (> 2 år) viser samme foreldelsesadvarsel i StedPanel som på stedssiden", async ({ page }) => {
    await page.setViewportSize(MOBIL);
    const { gammel } = hentTestSteder();

    await page.goto(`/sted/${encodeURIComponent(gammel.slug)}`);
    await expect(page.getByText(/over to år siden forrige tilsyn/i)).toBeVisible();

    await page.getByRole("link", { name: /Vis på kartet/ }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("sted")).toBe(gammel.slug);

    const panel = page.locator(`aside[aria-label="Om ${gammel.navn}"]`);
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel).toContainText(/over to år siden/i);
  });

  // Kjent feil: Når bakgrunnskartet (tiles.openfreemap.org) henger eller feiler før style.load,
  // ligger KartVenter med z-30 over et ferdiglastet StedPanel med z-20 og skjuler stedet for brukeren.
  test.fixme("KartVenter (z-30) dekker ikke et lastet StedPanel (z-20) når bakgrunnskartet henger eller avbrytes", async ({ page }) => {
    await page.setViewportSize(MOBIL);
    const { aktiv } = hentTestSteder();

    await page.route("**/tiles.openfreemap.org/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      await route.abort();
    });

    await page.goto(`/?sted=${encodeURIComponent(aktiv.slug)}`);

    const panel = page.locator(`aside[aria-label="Om ${aktiv.navn}"]`);
    await expect(panel).toBeVisible({ timeout: 15_000 });

    const erSynligOverst = await panel.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const treff = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(40, rect.height / 2));
      return treff !== null && el.contains(treff);
    });
    expect(erSynligOverst).toBe(true);
  });
});

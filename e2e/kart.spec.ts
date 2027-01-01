import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

test.describe("Produksjonskart og MapLibre-arbeider", () => {
  test("laster ekte MapLibre-worker og delte moduler uten 404", async ({ page }) => {
    const urls404: string[] = [];
    const consoleErrors: string[] = [];
    const requestedUrls: string[] = [];

    page.on("response", (res) => {
      if (res.status() === 404) {
        urls404.push(res.url());
      }
    });

    page.on("request", (req) => {
      requestedUrls.push(req.url());
    });

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto("/");

    // Vent på at kartklyngene tegnes på kartet
    const klynge = page.locator(".kart-klynge").first();
    await expect(klynge).toBeVisible({ timeout: 15_000 });

    // Sjekk at MapLibre-workeren og den delte modulen ble etterspurt og ikke ga 404
    const harWorker = requestedUrls.some((u) => u.includes("/maplibre/maplibre-gl-worker.mjs"));
    const harShared = requestedUrls.some((u) => u.includes("/maplibre/maplibre-gl-shared.mjs"));

    expect(harWorker).toBe(true);
    expect(harShared).toBe(true);

    const maplibre404 = urls404.filter((u) => u.includes("/maplibre/"));
    expect(maplibre404).toEqual([]);

    // Ingen kritiske konsollfeil fra arbeideren
    const workerFeil = consoleErrors.filter(
      (e) =>
        (e.toLowerCase().includes("maplibre") || e.toLowerCase().includes("worker") || e.includes("Unable to parse")) &&
        !e.includes("insights")
    );
    expect(workerFeil).toEqual([]);
  });

  test("klynger følger kartposisjonen under dragging", async ({ page }) => {
    await page.goto("/");

    const klynge = page.locator(".kart-klynge").first();
    await expect(klynge).toBeVisible({ timeout: 15_000 });

    const canvas = page.locator("canvas.maplibregl-canvas");
    await expect(canvas).toBeVisible();

    const forsteBoks = await klynge.boundingBox();
    expect(forsteBoks).not.toBeNull();
    if (!forsteBoks) return;

    const canvasBoks = await canvas.boundingBox();
    expect(canvasBoks).not.toBeNull();
    if (!canvasBoks) return;

    const startX = canvasBoks.x + canvasBoks.width / 2;
    const startY = canvasBoks.y + canvasBoks.height / 2;
    const dx = 120;
    const dy = 80;

    // Dra kartet med musen
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + dx, startY + dy, { steps: 10 });
    await page.mouse.up();

    // Gi kartet et lite øyeblikk til å fullføre bevegelsen
    await page.waitForTimeout(200);

    const nyBoks = await klynge.boundingBox();
    expect(nyBoks).not.toBeNull();
    if (!nyBoks) return;

    // Klyngen skal ha flyttet seg i samme retning som kartet ble dratt
    const faktiskDx = nyBoks.x - forsteBoks.x;
    const faktiskDy = nyBoks.y - forsteBoks.y;

    expect(faktiskDx).toBeGreaterThan(50);
    expect(faktiskDy).toBeGreaterThan(30);

    // Klyngen er fortsatt synlig og klikkbar
    await expect(klynge).toBeVisible();
  });
});

test.describe("StedPanel feilhåndtering", () => {
  test("viser «Prøv igjen» og stedslenke ved HTTP 500 og laster stedet på nytt forsøk", async ({ page, request }) => {
    const html = await (await request.get("/kommune/oslo")).text();
    const match = html.match(/href="\/sted\/([^"]+)"/);
    expect(match).not.toBeNull();
    const slug = match![1];

    let tillat = false;
    await page.route("**/api/sted/*", (route) =>
      tillat
        ? route.continue()
        : route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ feil: "Serverfeil" }) }),
    );

    await page.goto(`/?sted=${encodeURIComponent(slug)}`);

    const panel = page.locator("aside");
    await expect(panel.getByRole("alert")).toBeVisible({ timeout: 15_000 });
    const provIgjen = panel.getByRole("button", { name: "Prøv igjen" });
    await expect(provIgjen).toBeVisible();
    const lenke = panel.getByRole("link", { name: "Åpne stedssiden →" });
    await expect(lenke).toHaveAttribute("href", `/sted/${encodeURIComponent(slug)}`);

    tillat = true;
    await provIgjen.click();

    await expect(panel.getByRole("heading", { level: 2 })).toBeVisible({ timeout: 15_000 });
    await expect(provIgjen).toHaveCount(0);
  });

  test("viser nøytral ikke-funnet-melding uten «Prøv igjen» ved HTTP 404 og lenker til stedssiden", async ({ page }) => {
    const slug = "finnes-ikke-test-slug";
    await page.goto(`/?sted=${encodeURIComponent(slug)}`);

    const panel = page.locator("aside");
    const status = panel.getByRole("status");
    await expect(status).toBeVisible({ timeout: 15_000 });
    await expect(status).toContainText("Vi fant ikke stedet på kartet med denne lenken.");
    await expect(status).toContainText("Stedet kan ha fått en ny nettadresse.");
    await expect(panel.getByRole("button", { name: "Prøv igjen" })).toHaveCount(0);
    const lenke = panel.getByRole("link", { name: "Åpne stedssiden →" });
    await expect(lenke).toBeVisible();
    await expect(lenke).toHaveAttribute("href", `/sted/${encodeURIComponent(slug)}`);
  });

  test("gammel slug viser nøytral ikke-funnet-melding og stedslenken videresender til aktivt sted", async ({ page }) => {
    const tidligere = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "generated", "tidligere.json"), "utf8"),
    ) as Record<string, { id: string }>;
    const datasett = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "generated", "steder.json"), "utf8"),
    ) as { steder: Array<{ id: string; slug: string; navn: string }> };
    const aktivEtterId = new Map(datasett.steder.map((s) => [s.id, s]));

    let flyttet: { gammelSlug: string; nySlug: string; navn: string } | null = null;
    for (const [gammelSlug, info] of Object.entries(tidligere)) {
      const aktiv = aktivEtterId.get(info.id);
      if (aktiv && aktiv.slug !== gammelSlug) {
        flyttet = { gammelSlug, nySlug: aktiv.slug, navn: aktiv.navn };
        break;
      }
    }
    expect(flyttet).not.toBeNull();
    if (!flyttet) return;

    await page.goto(`/?sted=${encodeURIComponent(flyttet.gammelSlug)}`);

    const panel = page.locator("aside");
    const status = panel.getByRole("status");
    await expect(status).toBeVisible({ timeout: 15_000 });
    await expect(status).toContainText("Vi fant ikke stedet på kartet med denne lenken.");
    await expect(status).toContainText("Stedet kan ha fått en ny nettadresse.");
    await expect(panel.getByRole("button", { name: "Prøv igjen" })).toHaveCount(0);

    const lenke = panel.getByRole("link", { name: "Åpne stedssiden →" });
    await expect(lenke).toHaveAttribute("href", `/sted/${encodeURIComponent(flyttet.gammelSlug)}`);
    await lenke.click();

    await expect(page).toHaveURL(new RegExp(`/sted/${flyttet.nySlug}$`), { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(flyttet.navn);
    await expect(page.getByText(/ikke lenger med i Mattilsynets smilefjesregister/i)).toHaveCount(0);
  });

  test("holder stedspanelet og søkefeltet synlig og brukbart på mobil mens kartfliser henger", async ({ page, request }) => {
    await page.setViewportSize({ width: 375, height: 740 });

    const html = await (await request.get("/kommune/oslo")).text();
    const match = html.match(/href="\/sted\/([^"]+)"/);
    expect(match).not.toBeNull();
    const slug = match![1];

    let slippKart = () => {};
    const kartVent = new Promise<void>((resolve) => {
      slippKart = resolve;
    });

    await page.route("**/*tiles.openfreemap.org/**", async (route) => {
      await kartVent;
      await route.abort();
    });

    try {
      await page.goto(`/?sted=${encodeURIComponent(slug)}`);

      // Stedspanelet og søkefeltet skal vises raskt uten å vente på 15-sekunders tidsfristen.
      const panel = page.locator("aside");
      await expect(panel.getByRole("heading", { level: 2 })).toBeVisible({ timeout: 5_000 });

      const lasterStatus = page.getByRole("status").filter({ hasText: "Laster kart…" });
      await expect(lasterStatus).toBeVisible();
      await expect(page.getByText("Teller smilefjes…")).toHaveCount(0);

      // Søkefeltet skal være synlig og interaktivt (ikke blokkert av z-30-overlegg).
      const sok = page.getByRole("combobox", { name: /Søk etter spisested/i });
      await expect(sok).toBeVisible();
      await expect(sok).toBeEnabled({ timeout: 5_000 });
      await sok.click();
      await sok.fill("Oslo");
      await expect(page.getByRole("listbox", { name: "Søkeresultater" })).toBeVisible();
      await sok.press("Escape");

      // Stedspanelet kan lukkes direkte; da vises vanlig venteskjerm mens kartet fortsatt laster.
      await panel.getByRole("button", { name: "Lukk" }).click();
      await expect(panel).toHaveCount(0);
      await expect(page.getByText("Teller smilefjes…")).toBeVisible();
    } finally {
      slippKart();
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });
});

test.describe("StedPanel gammelt tilsyn", () => {
  test("viser advarsel når gammel er true og skjuler den når gammel er false på mobil", async ({ page }) => {
    const datasett = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "generated", "steder.json"), "utf8"),
    ) as { generert: string; steder: Array<{ slug: string; tilsyn: Array<{ dato: string }> }> };
    const iDag = datasett.generert.slice(0, 10);
    const erGammel = (dato: string) => Math.round((Date.parse(iDag) - Date.parse(dato)) / 86_400_000) > 730;

    const gammeltSted = datasett.steder.find((s) => s.tilsyn.length > 0 && erGammel(s.tilsyn[s.tilsyn.length - 1].dato));
    const fersktSted = datasett.steder.find((s) => s.tilsyn.length > 0 && !erGammel(s.tilsyn[s.tilsyn.length - 1].dato));
    expect(gammeltSted).toBeDefined();
    expect(fersktSted).toBeDefined();
    if (!gammeltSted || !fersktSted) return;

    const advarselTekst = "⏳ Det er over to år siden forrige tilsyn – ting kan ha endret seg siden.";
    await page.setViewportSize({ width: 375, height: 740 });

    await page.goto(`/?sted=${encodeURIComponent(gammeltSted.slug)}`);
    const panel = page.locator("aside");
    await expect(panel.getByRole("heading", { level: 2 })).toBeVisible({ timeout: 15_000 });
    const advarsel = panel.getByRole("status").filter({ hasText: advarselTekst });
    await expect(advarsel).toBeVisible();

    await page.goto(`/?sted=${encodeURIComponent(fersktSted.slug)}`);
    await expect(panel.getByRole("heading", { level: 2 })).toBeVisible({ timeout: 15_000 });
    await expect(panel.getByText(advarselTekst)).toHaveCount(0);
  });
});

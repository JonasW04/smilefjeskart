import { test, expect, type Page } from "@playwright/test";
import { KART, type KartData } from "../lib/types";

const nettsted = "https://smilefjeskartet.no";

// Kjøres som Clarity-taggen. Ser hva som er maskert i det skriptet starter, ikke etterpå.
const clarityTag = `
  window.testKø = window.clarity.q;
  window.testMaskering = {
    omrader: Object.fromEntries(["header", "main", "article h1", "footer"].map((velger) => [
      velger,
      [...document.querySelectorAll(velger)].map((el) =>
        el.closest("[data-clarity-mask], [data-clarity-unmask]")?.getAttribute("data-clarity-mask") ?? null),
    ])),
    umaskert: document.querySelectorAll("[data-clarity-unmask]").length,
    utenfor: [...document.body.querySelectorAll("*")].filter((el) => !el.closest('[data-clarity-mask="true"]')).length,
  };
`;

// La pågående route.fetch/fulfill fullføre før Playwright frigjør svarene.
// Next.js kan fortsatt forhåndslaste lenker etter siste synlige endring.
test.afterEach(async ({ page }) => {
  await page.waitForLoadState("networkidle");
});

async function klargjor(page: Page, baseURL: string) {
  const svar = await page.request.get(new URL("/data/kart.json", baseURL).href);
  const kart: KartData = await svar.json();
  const sted = kart.steder.find((rad) => Number.isFinite(rad[KART.LAT]) && Number.isFinite(rad[KART.LNG]));
  if (!sted) throw new Error("Fant ingen steder med koordinater");
  const sti = "/sted/" + sted[KART.SLUG];
  const kall: string[] = [];
  // Bruk lokal produksjonsbygg med riktig vertsnavn. Ingen forespørsler går til Microsoft.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === nettsted) {
      // Her tester vi dokumentbyttet. Unngå at kartfliser lastes etter at testen er ferdig.
      if (route.request().isNavigationRequest() && url.pathname === "/" && url.searchParams.has("sted")) {
        return route.fulfill({ contentType: "text/html", body: "<h1>Kart</h1>" });
      }
      if (route.request().headers()["next-router-prefetch"]) return route.abort();
      const lokal = new URL(baseURL);
      lokal.pathname = url.pathname;
      lokal.search = url.search;
      const response = await route.fetch({ url: lokal.href });
      return route.fulfill({ response });
    }
    if (url.hostname.endsWith(".clarity.ms")) {
      kall.push(url.href);
      return route.fulfill({ contentType: "application/javascript", body: clarityTag });
    }
    return route.abort();
  });
  return { url: nettsted + sti, kall };
}

async function startOpptak(page: Page) {
  await page.getByText("Vil du hjelpe oss å forbedre stedsiden?").click();
  const tag = page.waitForResponse("https://www.clarity.ms/tag/zyt5bbohc6");
  await page.getByRole("button", { name: "Ja, start maskert opptak" }).click();
  await tag;
}

test("Clarity krever aktivt valg og starter ikke på nytt etter stopp", async ({ page, baseURL }) => {
  const { url, kall } = await klargjor(page, baseURL!);
  await page.goto(url);
  const valg = page.getByText("Vil du hjelpe oss å forbedre stedsiden?");
  await valg.click();
  await page.getByRole("button", { name: "Nei takk" }).click();
  await expect(valg).toHaveCount(0);
  expect(kall).toEqual([]);

  await page.reload();
  await startOpptak(page);
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "testKø"))).toEqual([
    ["consentv2", { ad_Storage: "denied", analytics_Storage: "denied" }],
  ]);
  await page.getByRole("button", { name: /Stopp opptak/ }).click();
  await expect(valg).toBeVisible();
  expect(kall).toHaveLength(1);
});

test("samtykketeksten sier at sidetittel og nettadresse ikke maskeres", async ({ page, baseURL }) => {
  const { url, kall } = await klargjor(page, baseURL!);
  await page.goto(url);
  const invitasjon = page.locator("details").filter({ hasText: "Vil du hjelpe oss å forbedre stedsiden?" });
  await invitasjon.locator("summary").click();
  // Opplysningen må være synlig sammen med valget, før noe er sendt.
  await expect(invitasjon.getByRole("button", { name: "Ja, start maskert opptak" })).toBeVisible();
  const tekst = invitasjon.locator("p");
  await expect(tekst).toBeVisible();
  await expect(tekst).toContainText("Maskeringen skjuler teksten i sideinnholdet.");
  await expect(tekst).toContainText("Den gjelder ikke sidetittelen og nettadressen.");
  await expect(tekst).toContainText("kan sendes til Microsoft");
  await expect(tekst).not.toContainText("Tekst skjules");
  expect(kall).toEqual([]);
});

test("hele siden er maskert når Clarity-skriptet starter", async ({ page, baseURL }) => {
  const { url, kall } = await klargjor(page, baseURL!);
  await page.goto(url);
  await startOpptak(page);
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "testMaskering"))).toEqual({
    omrader: { header: ["true"], main: ["true"], "article h1": ["true"], footer: ["true"] },
    umaskert: 0,
    utenfor: 0,
  });
  expect(kall).toHaveLength(1);
});

test("Clarity starter ikke hvis maskeringen mangler", async ({ page, baseURL }) => {
  const { url, kall } = await klargjor(page, baseURL!);
  await page.goto(url);
  await page.getByText("Vil du hjelpe oss å forbedre stedsiden?").click();
  await page.evaluate(() => document.body.removeAttribute("data-clarity-mask"));
  await page.getByRole("button", { name: "Ja, start maskert opptak" }).click();
  expect(await page.evaluate(() => window.clarity === undefined)).toBe(true);
  await expect(page.locator('script[src*="clarity.ms"]')).toHaveCount(0);
  expect(kall).toEqual([]);
});

test("ingen invitasjon eller opptak på lenker med parametere", async ({ page, baseURL }) => {
  const { url, kall } = await klargjor(page, baseURL!);
  await page.goto(url + "?token=eksempel");
  await expect(page.locator("article h1")).toBeVisible();
  await expect(page.getByText("Vil du hjelpe oss å forbedre stedsiden?")).toHaveCount(0);
  expect(kall).toEqual([]);
});

test("et aktivt opptak følger ikke med til varslingssiden", async ({ page, baseURL }) => {
  const { url, kall } = await klargjor(page, baseURL!);
  await page.goto(url);
  await startOpptak(page);
  await page.locator("footer").getByRole("link", { name: "Varsling", exact: true }).click();
  await expect(page).toHaveURL(nettsted + "/varsling");
  await expect(page.locator("h1")).toBeVisible();
  expect(await page.evaluate(() => window.clarity === undefined)).toBe(true);
  expect(kall).toHaveLength(1);
});

for (const valg of ["uten svar", "avslag", "ukjent sted"]) {
  test(`varsling får et nytt dokument uten Clarity etter ${valg}`, async ({ page, baseURL }) => {
    const { url, kall } = await klargjor(page, baseURL!);
    await page.goto(valg === "ukjent sted" ? nettsted + "/sted/finnes-ikke-for-test-404" : url);
    const invitasjon = page.getByText("Vil du hjelpe oss å forbedre stedsiden?");
    if (valg === "ukjent sted") {
      await expect(page.locator("h1")).toContainText("fant ikke stedet");
      await expect(invitasjon).toHaveCount(0);
    } else {
      await expect(invitasjon).toBeVisible();
    }
    if (valg === "avslag") {
      await invitasjon.click();
      await page.getByRole("button", { name: "Nei takk" }).click();
      await expect(invitasjon).toHaveCount(0);
    }
    const nyttDokument = page.waitForResponse(
      (svar) => svar.request().isNavigationRequest() && svar.url() === nettsted + "/varsling",
      { timeout: 8000 },
    );
    await page.locator("footer").getByRole("link", { name: "Varsling", exact: true }).click();
    const csp = await (await nyttDokument).headerValue("content-security-policy");
    expect(csp).toContain("script-src");
    expect(csp).not.toContain("clarity.ms");
    expect(kall).toEqual([]);
  });
}

test("kartlenken forlater stedsdokumentet før eventuell retur", async ({ page, baseURL }) => {
  const { url, kall } = await klargjor(page, baseURL!);
  await page.goto(url);
  await expect(page.getByText("Vil du hjelpe oss å forbedre stedsiden?")).toBeVisible();
  const kart = page.getByRole("link", { name: /Vis på kartet/ }).first();
  const sti = await kart.getAttribute("href");
  expect(sti).toMatch(/^\/\?sted=/);
  const nyttDokument = page.waitForResponse(
    (svar) => svar.request().isNavigationRequest() && svar.url() === nettsted + sti,
    { timeout: 8000 },
  );
  await kart.click();
  expect((await nyttDokument).ok()).toBe(true);
  await expect(page.getByRole("heading", { name: "Kart", exact: true })).toBeVisible();
  expect(kall).toEqual([]);
});

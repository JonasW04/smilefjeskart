import { test, expect, type Page } from "@playwright/test";

const nettsted = "https://smilefjeskartet.no";

// Stans nye forespørsler før vi venter på pågående route.fetch/fulfill.
// Ellers kan Playwright frigjøre svar mens Next.js fortsatt forhåndslaster.
test.afterEach(async ({ page }) => {
  await page.goto("about:blank");
  await page.unrouteAll({ behavior: "wait" });
});

async function klargjor(page: Page, baseURL: string) {
  const svar = await page.request.get(new URL("/kommune/oslo", baseURL).href);
  const sti = (await svar.text()).match(/href="(\/sted\/[a-z0-9-]+)"/)?.[1];
  if (!sti) throw new Error("Fant ingen stedside");
  const kall: string[] = [];
  // Bruk lokal produksjonsbygg med riktig vertsnavn. Ingen forespørsler går til Microsoft.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === nettsted) {
      // Her tester vi dokumentbyttet. Unngå at kartfliser lastes etter at testen er ferdig.
      if (route.request().isNavigationRequest() && url.pathname === "/" && url.searchParams.has("sted")) {
        return route.fulfill({ contentType: "text/html", body: "<h1>Kart</h1>" });
      }
      const lokal = new URL(baseURL);
      lokal.pathname = url.pathname;
      lokal.search = url.search;
      const response = await route.fetch({ url: lokal.href });
      return route.fulfill({ response });
    }
    if (url.hostname.endsWith(".clarity.ms")) {
      kall.push(url.href);
      return route.fulfill({ contentType: "application/javascript", body: "window.testKø = window.clarity.q;" });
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

for (const valg of ["uten svar", "avslag"]) {
  test(`varsling får et nytt dokument uten Clarity etter ${valg}`, async ({ page, baseURL }) => {
    const { url, kall } = await klargjor(page, baseURL!);
    await page.goto(url);
    const invitasjon = page.getByText("Vil du hjelpe oss å forbedre stedsiden?");
    await expect(invitasjon).toBeVisible();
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

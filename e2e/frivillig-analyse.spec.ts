import { test, expect, type Page } from "@playwright/test";

const nettsted = "https://smilefjeskartet.no";

async function klargjor(page: Page, baseURL: string) {
  const svar = await page.request.get(new URL("/kommune/oslo", baseURL).href);
  const sti = (await svar.text()).match(/href="(\/sted\/[a-z0-9-]+)"/)?.[1];
  if (!sti) throw new Error("Fant ingen stedside");
  const kall: string[] = [];
  // Bruk lokal produksjonsbygg med riktig vertsnavn. Ingen forespørsler går til Microsoft.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === nettsted) {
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

test("Clarity krever aktivt valg og starter ikke på nytt etter stopp", async ({ page, baseURL }) => {
  const { url, kall } = await klargjor(page, baseURL!);
  await page.goto(url);
  const valg = page.getByText("Vil du hjelpe oss å forbedre stedsiden?");
  await valg.click();
  await page.getByRole("button", { name: "Nei takk" }).click();
  await expect(valg).toHaveCount(0);
  expect(kall).toEqual([]);

  await page.reload();
  await valg.click();
  const tag = page.waitForResponse("https://www.clarity.ms/tag/zyt5bbohc6");
  await page.getByRole("button", { name: "Ja, start maskert opptak" }).click();
  await tag;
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
  await page.getByText("Vil du hjelpe oss å forbedre stedsiden?").click();
  const tag = page.waitForResponse("https://www.clarity.ms/tag/zyt5bbohc6");
  await page.getByRole("button", { name: "Ja, start maskert opptak" }).click();
  await tag;
  await page.locator("footer").getByRole("link", { name: "Varsling", exact: true }).click();
  await expect(page).toHaveURL(nettsted + "/varsling");
  await expect(page.locator("h1")).toBeVisible();
  expect(await page.evaluate(() => window.clarity === undefined)).toBe(true);
  expect(kall).toHaveLength(1);
});

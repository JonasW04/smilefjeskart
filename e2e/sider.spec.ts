import { test, expect } from "@playwright/test";

test.describe("Sidevekt (#42)", () => {
  test("store kommunesider server-rendrer en kort liste og ett felles smilefjes-sprite", async ({ request }) => {
    const html = await (await request.get("/kommune/oslo")).text();
    // Før #42 var Oslo-siden 1,29 MB med 1 394 <svg>-er. Nå ~180 kB.
    expect(html.length).toBeLessThan(300_000);
    expect(html.match(/<svg/g)?.length ?? 0).toBeLessThan(150);
    expect(html.match(/<symbol id="smiley-/g)).toHaveLength(4);
    // Lenkene til de første stedene er fortsatt i HTML-en.
    expect(html.match(/href="\/sted\//g)?.length ?? 0).toBeGreaterThanOrEqual(48);
  });

  test("/analyse bruker spritet i stedet for innebygde fjes", async ({ request }) => {
    const html = await (await request.get("/analyse")).text();
    // 941 kB før de nye kategoriene (italiensk, Midtøsten, sjømat, restaurant) ga fire rader til, 953 kB etter.
    expect(html.length).toBeLessThan(975_000);
    expect(html.match(/<symbol id="smiley-/g)).toHaveLength(4);
    // Et innebygd fjes har alltid kinn-ellipsen; i spritet finnes den bare i «smil».
    expect(html.match(/<ellipse cx="15.5"/g)).toHaveLength(1);
  });

  test("Alle steder: søk og «vis flere» henter resten av stedene ved behov", async ({ page }) => {
    await page.goto("/kommune/oslo");
    const liste = page.locator("#steder ul a");
    await expect(liste).toHaveCount(48);
    const vent = page.waitForResponse((r) => r.url().endsWith("/kommune/oslo/steder.json") && r.ok());
    await page.getByRole("button", { name: /Vis flere/ }).click();
    await vent;
    await expect(liste).toHaveCount(48 + 150);

    await page.getByRole("searchbox", { name: /Søk blant/ }).fill("zzzz-finnes-ikke");
    await expect(page.getByText(/Ingen steder her matcher/)).toBeVisible();
    await page.getByRole("searchbox", { name: /Søk blant/ }).fill("pizza");
    await expect(liste.first()).toBeVisible();
    await expect(page.getByText(/\d+ treff/)).toBeVisible();
  });

  test("Alle steder: søker i radene som finnes og lar deg prøve igjen hvis hentingen feiler", async ({ page }) => {
    let tillat = false;
    await page.route("**/kommune/oslo/steder.json", (route) => (tillat ? route.continue() : route.abort()));
    await page.goto("/kommune/oslo");
    const liste = page.locator("#steder ul a");
    const forsteNavn = (await liste.first().locator("strong").textContent())!;
    await page.getByRole("searchbox", { name: /Søk blant/ }).fill(forsteNavn);
    await expect(page.getByText("Klarte ikke å hente alle stedene.")).toBeVisible();
    // Treffet blant de server-rendrede radene vises fortsatt.
    await expect(liste.first()).toContainText(forsteNavn);
    tillat = true;
    await page.getByRole("button", { name: "Prøv igjen" }).click();
    await expect(page.getByText(/\d+ treff/)).toBeVisible();
  });
});

test.describe("Mobil og forside (#44)", () => {
  test("headeren er én rad på mobil, og menyen kan rulles", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.goto("/om");
    const header = await page.locator("header").first().boundingBox();
    expect(header!.height).toBeLessThan(70);
    const meny = page.getByRole("navigation", { name: "Hovedmeny" }).locator("ul");
    const { scrollWidth, clientWidth, scrollLeft } = await meny.evaluate((ul) => ({
      scrollWidth: ul.scrollWidth,
      clientWidth: ul.clientWidth,
      scrollLeft: ul.scrollLeft,
    }));
    expect(scrollWidth).toBeGreaterThan(clientWidth);
    // «Om» er sist i menyen; den aktive lenken rulles fram.
    expect(scrollLeft).toBeGreaterThan(0);
    await expect(page.getByRole("link", { name: /Om/, exact: false }).and(page.locator('[aria-current="page"]'))).toBeInViewport();
  });

  test("med mus kan menyen rulles via et synlig rullefelt på mellomstore skjermer", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    await page.goto("/analyse");
    const meny = page.getByRole("navigation", { name: "Hovedmeny" }).locator("ul");
    const { overflow, scrollbar } = await meny.evaluate((ul) => ({
      overflow: ul.scrollWidth > ul.clientWidth,
      scrollbar: getComputedStyle(ul).scrollbarWidth,
    }));
    expect(overflow).toBe(true);
    expect(scrollbar).toBe("thin");
  });

  test("forsiden har innhold og lenker i HTML-en før kartet er lastet", async ({ request }) => {
    const html = await (await request.get("/")).text();
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    for (const href of ["/siste", "/kommune", "/varsling"]) expect(main).toContain(`href="${href}"`);
    expect(main).toContain("Teller smilefjes");
  });

  test("/om viser åpne FAQ-svar, sjekkguide, forbehold og engelsk oppsummering i HTML-en", async ({ request }) => {
    const html = await (await request.get("/om")).text();
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    const utenScript = main.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
    expect(utenScript).not.toContain("<details");
    expect(utenScript).toContain("Slik sjekker du et spisested før du bestiller bord");
    expect(utenScript).toContain("Median tid til neste registrerte tilsyn");
    expect(utenScript).toContain("In English");
    for (const href of ["/", "/siste", "/kommune", "/analyse", "/rapport"]) expect(utenScript).toContain(`href="${href}"`);

    const faqStart = utenScript.indexOf('aria-label="Spørsmål og svar"');
    expect(faqStart).toBeGreaterThan(-1);
    const faqSeksjon = utenScript.slice(faqStart, utenScript.indexOf("</section>", faqStart));
    const artikler = faqSeksjon.match(/<article\b[\s\S]*?<\/article>/g) ?? [];
    expect(artikler).toHaveLength(5);
    expect(artikler[0]).toContain("Det dårligste området bestemmer smilefjeset.");
    expect(artikler[1]).toContain("Smil betyr ingen eller bare små brudd på regelverket.");
    expect(artikler[2]).toContain("oppfølgingstilsyn i løpet av dager eller uker");
    expect(artikler[3]).toContain("Mattilsynets åpne datasett (NLOD 2.0).");
    expect(artikler[4]).toContain("Smilefjeskartet er et uavhengig prosjekt som bruker Mattilsynets åpne data.");
  });

  test("mørkt kart logger ikke at «circle-11» mangler", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    const advarsler: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "warning" || msg.type() === "error") advarsler.push(msg.text());
    });
    await page.goto("/");
    await expect(page.locator(".kart-klynge").first()).toBeVisible({ timeout: 15_000 });
    // By-prikkene tegnes ved lav zoom, som er startvisningen.
    await page.waitForTimeout(1500);
    expect(advarsler.filter((t) => t.includes("could not be loaded"))).toEqual([]);
  });
});

test.describe("Deling og kopiering", () => {
  test("DelKnapp på stedsside deler kanonisk domene uten spørringsparametre på PC og mobil", async ({ page, context, browser }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/kommune/oslo");
    const stedHref = (await page.locator("#steder ul a").first().getAttribute("href"))!;
    expect(stedHref).toMatch(/^\/sted\//);
    const kanoniskUrl = `https://smilefjeskartet.no${stedHref}`;

    await page.goto(`${stedHref}?utm_source=test&foo=bar`);
    await page.getByRole("button", { name: /Del resultat/ }).click();
    await expect(page.getByRole("button", { name: /Kopiert!/ })).toBeVisible();
    const kopiert = await page.evaluate(() => navigator.clipboard.readText());
    expect(kopiert).toBe(kanoniskUrl);

    const mobilContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const mobilSide = await mobilContext.newPage();
    await mobilSide.addInitScript(() => {
      const w = window as unknown as { __shareCalls: ShareData[] };
      w.__shareCalls = [];
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data: ShareData) => {
          w.__shareCalls.push(data);
        },
      });
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: () => true,
      });
    });

    await mobilSide.goto(`${stedHref}?utm_source=test&foo=bar`);
    await mobilSide.getByRole("button", { name: /Del resultat/ }).click();
    const shareCalls = await mobilSide.evaluate(() => (window as unknown as { __shareCalls: ShareData[] }).__shareCalls);
    expect(shareCalls).toHaveLength(1);
    expect(shareCalls[0].url).toBe(kanoniskUrl);
    await mobilContext.close();
  });

  test("KopierKode faller tilbake til execCommand og viser feilmelding når begge kopieringsveiene feiler", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __execCommandCalls: string[]; __execCommandResult: boolean };
      w.__execCommandCalls = [];
      w.__execCommandResult = true;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async () => {
            throw new DOMException("Blocked", "NotAllowedError");
          },
        },
      });
      document.execCommand = (cmd: string) => {
        w.__execCommandCalls.push(cmd);
        return w.__execCommandResult;
      };
    });

    await page.goto("/kommune/oslo");
    const seksjon = page.locator("#bygg-inn");
    const knapp = seksjon.getByRole("button");
    await knapp.scrollIntoViewIfNeeded();

    await knapp.click();
    await expect(knapp).toContainText("Kopiert!");
    const calls = await page.evaluate(() => (window as unknown as { __execCommandCalls: string[] }).__execCommandCalls);
    expect(calls).toEqual(["copy"]);

    await page.evaluate(() => {
      (window as unknown as { __execCommandResult: boolean }).__execCommandResult = false;
    });
    await knapp.click();
    await expect(knapp).toContainText("Marker og kopier selv");
    await expect(knapp).not.toContainText("Kopiert!");
  });
});

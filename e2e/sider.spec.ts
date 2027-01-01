import { test, expect } from "@playwright/test";
import { STORE_KOMMUNER } from "../components/kart/KartVenter";
import { getDatasett } from "../lib/server/data";
import { getLokalSide } from "../lib/server/lokal";
import { sluttDato } from "../lib/server/omrader";
import { SMILE_LABEL, smileFromKarakter } from "../lib/smile";
import { fordeling, formatDato, ordinaereKarakterer, sisteTilsyn } from "../lib/stats";
import type { Sted } from "../lib/types";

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

    const sjekkTilgjengeligNavn = async (locator: typeof liste, indeks: number) => {
      const lenke = locator.nth(indeks);
      const srTekst = (await lenke.locator(".sr-only").textContent())?.trim() ?? "";
      expect(srTekst).toMatch(/^(Smil|Strekmunn|Sur munn|Ukjent), (ordinært tilsyn|oppfølgingstilsyn)$/);
      await expect(lenke.locator("svg")).toHaveAttribute("aria-hidden", "true");
      await expect(lenke.locator("svg")).not.toHaveAttribute("aria-label", /.+/);
      const tilgjengelig = await lenke.evaluate((el) => {
        const klone = el.cloneNode(true) as HTMLElement;
        klone.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
        return (klone.textContent ?? "").replace(/\s+/g, " ").trim();
      });
      expect(tilgjengelig.startsWith(srTekst)).toBe(true);
      expect(tilgjengelig.match(/(ordinært tilsyn|oppfølgingstilsyn|\boppfølging\b)/gi)).toHaveLength(1);
    };

    await sjekkTilgjengeligNavn(liste, 0);
    await sjekkTilgjengeligNavn(liste, 47);

    const vent = page.waitForResponse((r) => r.url().endsWith("/kommune/oslo/steder.json") && r.ok());
    await page.getByRole("button", { name: /Vis flere/ }).click();
    await vent;
    await expect(liste).toHaveCount(48 + 150);

    // Også rader lastet via «Vis flere» har utfall og tilsynstype nøyaktig én gang.
    await sjekkTilgjengeligNavn(liste, 48);
    await sjekkTilgjengeligNavn(liste, 48 + 149);

    await page.getByRole("searchbox", { name: /Søk blant/ }).fill("zzzz-finnes-ikke");
    await expect(page.getByText(/Ingen steder her matcher/)).toBeVisible();
    await page.getByRole("searchbox", { name: /Søk blant/ }).fill("pizza");
    await expect(liste.first()).toBeVisible();
    await expect(page.getByText(/\d+ treff/)).toBeVisible();
    await sjekkTilgjengeligNavn(liste, 0);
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

  test("Lokal sorterbar stedsliste: ordinære og oppfølgingsrader har riktig tilgjengelig navn før og etter sortering", async ({ page }) => {
    const forventet = (s: Sted, modus: "dato" | "andel") => {
      const siste = sisteTilsyn(s);
      const smile = smileFromKarakter(siste.karakter);
      const utfall = smile ? SMILE_LABEL[smile] : "Ukjent";
      const type = siste.oppfolging ? "oppfølgingstilsyn" : "ordinært tilsyn";
      const srTekst = `${utfall}, ${type}`;
      const under = s.adresse || s.poststed;
      const f = fordeling(ordinaereKarakterer(s));
      const meta = modus === "dato" ? formatDato(siste.dato) : f.total ? `${f.smil}/${f.total}` : "–";
      const navn = [srTekst, s.navn, under, meta].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      return { navn, utfall, type, srTekst };
    };

    const sjekkEnkeltUtfallOgType = (tilgjengeligNavn: string, stedsnavn: string, utfall: string) => {
      const utenSted = tilgjengeligNavn.replace(stedsnavn, " ");
      expect(utenSted.match(/(ordinært tilsyn|oppfølgingstilsyn|\boppfølging\b)/gi)).toHaveLength(1);
      const utfallRe = new RegExp(`\\b${utfall.replace(/ /g, "\\s+")}\\b`, "gi");
      expect(utenSted.match(utfallRe)).toHaveLength(1);
    };

    for (const [kommune, slug] of [
      ["oslo", "pizza"],
      ["oslo", "grunerlokka"],
    ] as const) {
      const side = getLokalSide(kommune, slug);
      expect(side).not.toBeNull();

      const ordinaer = side!.steder.find((s) => !sisteTilsyn(s).oppfolging && ordinaereKarakterer(s).length > 0);
      const oppfolging = side!.steder.find((s) => sisteTilsyn(s).oppfolging && ordinaereKarakterer(s).length > 0);
      expect(ordinaer).toBeDefined();
      expect(oppfolging).toBeDefined();

      await page.goto(`/kommune/${kommune}/${slug}#steder`);
      const steder = page.locator("#steder");

      for (const s of [ordinaer!, oppfolging!]) {
        const lenke = steder.locator(`ul a[href="/sted/${s.slug}"]`);
        const f = forventet(s, "dato");
        await expect(lenke).toHaveAccessibleName(f.navn);
        await expect(lenke.locator("svg")).toHaveAttribute("aria-hidden", "true");
        await expect(lenke.locator("svg")).not.toHaveAttribute("aria-label", /.+/);
        sjekkEnkeltUtfallOgType(f.navn, s.navn, f.utfall);
      }

      // Sorter etter lavest andel smil (bytter meta fra dato til ordinær poengsum smil/total)
      await steder.locator("label", { hasText: "Lavest andel smil" }).click();
      for (const s of [ordinaer!, oppfolging!]) {
        const lenke = steder.locator(`ul a[href="/sted/${s.slug}"]`);
        const f = forventet(s, "andel");
        await expect(lenke).toHaveAccessibleName(f.navn);
        sjekkEnkeltUtfallOgType(f.navn, s.navn, f.utfall);
      }

      // Sorter etter navn (bytter meta tilbake til siste tilsynsdato)
      await steder.locator("label", { hasText: "Navn" }).click();
      for (const s of [ordinaer!, oppfolging!]) {
        const lenke = steder.locator(`ul a[href="/sted/${s.slug}"]`);
        const f = forventet(s, "dato");
        await expect(lenke).toHaveAccessibleName(f.navn);
        sjekkEnkeltUtfallOgType(f.navn, s.navn, f.utfall);
      }
    }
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

  test("Kart, Ferskt og Varsling er synlige uten rulling på smale mobiler, og bunntekst-lenker er høye nok", async ({ page, request }) => {
    const osloHtml = await (await request.get("/kommune/oslo")).text();
    const stedMatch = osloHtml.match(/href="(\/sted\/[^"]+)"/);
    expect(stedMatch).not.toBeNull();
    const stedUrl = stedMatch![1];

    for (const viewport of [
      { width: 375, height: 667 },
      { width: 360, height: 640 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(stedUrl);

      const header = await page.locator("header").first().boundingBox();
      expect(header!.height).toBeLessThan(70);

      const nav = page.getByRole("navigation", { name: "Hovedmeny" });
      const meny = nav.locator("ul");
      const scrollLeft = await meny.evaluate((ul) => ul.scrollLeft);
      expect(scrollLeft).toBe(0);

      const menyBox = (await meny.boundingBox())!;
      const hoyreKnapp = nav.getByRole("button", { name: "Rull menyen til høyre" });
      await expect(hoyreKnapp).toBeVisible();
      await expect(nav.getByRole("button", { name: "Rull menyen til venstre" })).toBeHidden();
      const hoyreBox = (await hoyreKnapp.boundingBox())!;

      for (const navn of ["Kart", "Ferskt", "Varsling"]) {
        const lenke = meny.getByRole("link", { name: navn });
        await expect(lenke).toBeInViewport();
        const boks = (await lenke.boundingBox())!;
        expect(boks.x).toBeGreaterThanOrEqual(menyBox.x - 1);
        expect(boks.x + boks.width).toBeLessThanOrEqual(hoyreBox.x + 2);
      }

      // «Rapport» skal kunne nås via høyre rulleknapp og ligge helt klar av begge overleggene.
      await hoyreKnapp.click();
      const rapportLenke = meny.getByRole("link", { name: "Rapport", exact: true });
      const venstreKnapp = nav.getByRole("button", { name: "Rull menyen til venstre" });
      await expect(venstreKnapp).toBeVisible();
      await expect(async () => {
        const rapportBox = (await rapportLenke.boundingBox())!;
        const venstreOverlegg = (await venstreKnapp.locator("..").boundingBox())!;
        const hoyreOverlegg = (await hoyreKnapp.locator("..").boundingBox())!;
        expect(rapportBox.x).toBeGreaterThanOrEqual(venstreOverlegg.x + venstreOverlegg.width);
        expect(rapportBox.x + rapportBox.width).toBeLessThanOrEqual(hoyreOverlegg.x);
      }).toPass();

      const footerLenker = page.locator("footer > div > ul a");
      await expect(footerLenker).toHaveCount(9);
      const hoyder = await footerLenker.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      for (const hoyde of hoyder) {
        expect(hoyde).toBeGreaterThanOrEqual(44);
      }

      const byLenker = page.locator('footer nav[aria-label="Største byer"] a');
      await expect(byLenker).toHaveCount(25);
      await expect(page.locator('footer nav[aria-label="Største byer"]').getByRole("link", { name: "Alle kommuner →" })).toBeVisible();
      const byHoyder = await byLenker.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      for (const hoyde of byHoyder) {
        expect(hoyde).toBeGreaterThanOrEqual(36);
      }
    }
  });

  for (const side of ["venstre", "høyre"]) {
    test(`museklikk like innenfor ${side} rulleknapp åpner Rapport på 360px`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 640 });
      await page.goto("/om");
      const nav = page.getByRole("navigation", { name: "Hovedmeny" });
      const rapport = nav.getByRole("link", { name: "Rapport", exact: true });
      await expect(nav.getByRole("button", { name: "Rull menyen til venstre" })).toBeVisible();

      // Legg lenkekanten 30 px fra menykanten, mellom pilen (28 px) og fokusgrensen (48 px).
      const venstre = side === "venstre";
      await rapport.evaluate(async (lenke, fraVenstre) => {
        await document.fonts.ready;
        const meny = lenke.closest("ul")!;
        const menyBoks = meny.getBoundingClientRect();
        const lenkeBoks = lenke.getBoundingClientRect();
        meny.scrollLeft += fraVenstre
          ? lenkeBoks.left - menyBoks.left - 30
          : lenkeBoks.right - menyBoks.right + 30;
      }, venstre);

      const knapp = nav.getByRole("button", { name: `Rull menyen til ${side}` });
      await expect(knapp).toBeVisible();
      const pil = (await knapp.boundingBox())!;
      const meny = (await nav.locator("ul").boundingBox())!;
      const lenke = (await rapport.boundingBox())!;
      const avstand = venstre ? lenke.x - meny.x : meny.x + meny.width - lenke.x - lenke.width;
      expect(Math.abs(avstand - 30)).toBeLessThan(1);

      const x = venstre ? meny.x + 34 : meny.x + meny.width - 34;
      const y = lenke.y + lenke.height / 2;
      if (venstre) expect(x).toBeGreaterThan(pil.x + pil.width);
      else expect(x).toBeLessThan(pil.x);
      const trefferLenke = await rapport.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), { x, y });
      expect(trefferLenke).toBe(true);
      await page.mouse.click(x, y);
      await expect(page).toHaveURL("/rapport");
    });
  }

  test("tastaturfokus holder seg synlig og utildekket ved Tab og Shift+Tab på 375px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/varsling");

    const nav = page.getByRole("navigation", { name: "Hovedmeny" });
    const meny = nav.locator("ul");
    const venstreKnapp = nav.getByRole("button", { name: "Rull menyen til venstre" });
    const hoyreKnapp = nav.getByRole("button", { name: "Rull menyen til høyre" });
    const logoLenke = nav.getByRole("link", { name: "Smilefjeskartet – til kartet" });

    // :focus-visible bruker outline: 3px + outline-offset: 2px = 5px utenfor lenkeboksen.
    const FOKUSRING = 5;
    const navLenker = ["Kart", "Ferskt", "Varsling", "Kommuner", "Rapport", "Analyse", "Quiz", "Spåkula", "Om"];

    const sjekkSynligFokus = async (lenkeNavn: string) => {
      const lenke = meny.getByRole("link", { name: lenkeNavn, exact: true });
      await expect(lenke).toBeFocused();
      await expect(lenke).toBeInViewport();

      const menyBox = (await meny.boundingBox())!;
      const lenkeBox = (await lenke.boundingBox())!;
      expect(lenkeBox.x - FOKUSRING).toBeGreaterThanOrEqual(menyBox.x - 1);
      expect(lenkeBox.x + lenkeBox.width + FOKUSRING).toBeLessThanOrEqual(menyBox.x + menyBox.width + 1);

      if (await venstreKnapp.isVisible()) {
        const venstreOverlegg = (await venstreKnapp.locator("..").boundingBox())!;
        expect(lenkeBox.x - FOKUSRING).toBeGreaterThanOrEqual(venstreOverlegg.x + venstreOverlegg.width - 1);
      }
      if (await hoyreKnapp.isVisible()) {
        const hoyreOverlegg = (await hoyreKnapp.locator("..").boundingBox())!;
        expect(lenkeBox.x + lenkeBox.width + FOKUSRING).toBeLessThanOrEqual(hoyreOverlegg.x + 1);
      }
    };

    await logoLenke.focus();
    for (const navn of navLenker) {
      await page.keyboard.press("Tab");
      await sjekkSynligFokus(navn);
    }
    for (const navn of [...navLenker].reverse().slice(1)) {
      await page.keyboard.press("Shift+Tab");
      await sjekkSynligFokus(navn);
    }

    // Hvis en rulleknapp har fokus når rullingen når enden og knappen forsvinner, skal fokus bli i menyen.
    await hoyreKnapp.focus();
    await expect(hoyreKnapp).toBeFocused();
    await meny.evaluate((ul) => {
      ul.scrollLeft = ul.scrollWidth;
    });
    await expect(hoyreKnapp).toBeHidden();
    await expect(meny.getByRole("link", { name: "Om", exact: true })).toBeFocused();
  });

  test("rulleindikatorene oppdateres etter venstre og høyre rulleposisjon på mobil", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/kommune/bergen");

    const nav = page.getByRole("navigation", { name: "Hovedmeny" });
    const meny = nav.locator("ul");
    const venstreKnapp = nav.getByRole("button", { name: "Rull menyen til venstre" });
    const hoyreKnapp = nav.getByRole("button", { name: "Rull menyen til høyre" });

    // «Kommuner» er sentrert i menyen, så det er lenker utenfor både venstre og høyre kant.
    await expect(venstreKnapp).toBeVisible();
    await expect(hoyreKnapp).toBeVisible();

    // Rull helt til venstre kant.
    await meny.evaluate((ul) => {
      ul.scrollLeft = 0;
    });
    await expect(venstreKnapp).toBeHidden();
    await expect(hoyreKnapp).toBeVisible();

    // Rull helt til høyre kant.
    await meny.evaluate((ul) => {
      ul.scrollLeft = ul.scrollWidth;
    });
    await expect(hoyreKnapp).toBeHidden();
    await expect(venstreKnapp).toBeVisible();
  });

  test("forsiden har siterbar oversikt, tall, dato, kildehenvisning, engelsk sammendrag og lenker i SSR-HTML", async ({ request }) => {
    const res = await request.get("/");
    expect(res.status()).toBe(200);
    const html = await res.text();
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    const utenScriptOgNoscript = main
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "")
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/g, "");
    const synligTekst = utenScriptOgNoscript.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

    const datasett = getDatasett();
    const antallPaaKartet = datasett.steder.filter((s) => s.lat !== null && s.lng !== null).length;
    const sisteDatoIso = sluttDato();
    const sisteDatoTekst = formatDato(sisteDatoIso);
    const norm = (s: string) => s.replace(/\s+/g, " ");
    const antallTilsyn = norm(datasett.antallTilsyn.toLocaleString("nb-NO"));
    const antallSteder = norm(datasett.steder.length.toLocaleString("nb-NO"));
    const antallKart = norm(antallPaaKartet.toLocaleString("nb-NO"));

    expect(utenScriptOgNoscript.match(/<h1\b/g)).toHaveLength(1);
    expect(synligTekst).toContain("Teller smilefjes");
    expect(synligTekst).toContain("Mattilsynets smilefjestilsyn siden 2016");
    expect(synligTekst).toContain(
      `Smilefjeskartet samler ${antallTilsyn} smilefjestilsyn fra Mattilsynet hos ${antallSteder} restauranter, kafeer og andre serveringssteder i datasettet (hvorav ${antallKart} vises på kartet), oppdatert hver morgen.`,
    );
    expect(synligTekst).not.toContain("på ett kart");
    expect(synligTekst.split(sisteDatoTekst)).toHaveLength(2);
    expect(synligTekst).toContain("før du bestiller bord");
    expect(synligTekst).toContain("ordinære tilsyn og oppfølgingstilsyn");
    expect(synligTekst).toContain("Vi er ikke tilknyttet Mattilsynet");
    expect(synligTekst).toContain("Mattilsynet");
    expect(synligTekst).toContain("NLOD 2.0");
    expect(utenScriptOgNoscript).toContain('lang="en"');
    expect(synligTekst).toContain(
      "independent interactive map of hygiene inspection results from Mattilsynet (the Norwegian Food Safety Authority) in Norway since 2016",
    );
    expect(utenScriptOgNoscript).toContain('href="https://data.norge.no/datasets/288aa74c-e3d3-492e-9ede-e71503b3bfd9"');
    expect(utenScriptOgNoscript).toContain('href="https://data.norge.no/nlod/no/2.0"');

    for (const href of ["/om", "/siste", "/analyse", "/rapport", "/kommune", "/varsling"]) {
      expect(utenScriptOgNoscript).toContain(`href="${href}"`);
    }
    for (const [slug] of STORE_KOMMUNER) {
      expect(utenScriptOgNoscript).toContain(`href="/kommune/${slug}"`);
    }
  });

  test.describe("uten JavaScript på mobil", () => {
    test.use({ javaScriptEnabled: false, viewport: { width: 375, height: 667 } });

    test("viser noscript-melding, skjuler telleren, ruller til NLOD og lar brukeren åpne /kommune", async ({ page }) => {
      await page.goto("/");
      const noscriptOverskrift = page.locator("noscript p").first();
      await expect(noscriptOverskrift).toHaveText("Kartet trenger JavaScript 🙈");
      await expect(noscriptOverskrift).toBeVisible();
      await expect(page.getByText("Teller smilefjes…")).toBeHidden();

      const nlodLenke = page.getByRole("link", { name: "NLOD 2.0" });
      await nlodLenke.scrollIntoViewIfNeeded();
      await expect(nlodLenke).toBeInViewport();

      await page.getByRole("link", { name: /Finn kommunen din/ }).click();
      await expect(page).toHaveURL(/\/kommune$/);
    });
  });

  test("forsiden hydrerer uten advarsler og fjerner venteskjermen når kartet er klart", async ({ page }) => {
    const konsollFeil: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "warning" || msg.type() === "error") {
        const tekst = msg.text();
        const url = msg.location().url;
        if (!tekst.includes("insights") && !url.includes("/_vercel/insights/")) konsollFeil.push(tekst);
      }
    });
    page.on("pageerror", (err) => konsollFeil.push(err.message));

    await page.goto("/");
    await expect(page.locator(".kart-klynge").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('section[aria-label="Om Smilefjeskartet"]')).toHaveCount(0);
    expect(konsollFeil).toEqual([]);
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

  test("paginerte stedsider viser hele datoen uten horisontal overløp på 320px, 390px og desktop", async ({ page }) => {
    for (const url of ["/kommune/oslo/steder/1", "/kjede/burger-king/steder/1"]) {
      for (const viewport of [
        { width: 320, height: 700 },
        { width: 390, height: 844 },
        { width: 1280, height: 900 },
      ]) {
        await page.setViewportSize(viewport);
        await page.goto(url);

        const sjekk = await page.evaluate(() => {
          const docOverflow = document.documentElement.scrollWidth > window.innerWidth;
          const tider = [...document.querySelectorAll("#steder ul li a time")];
          const kuttet = tider.filter((el) => {
            const rect = el.getBoundingClientRect();
            const lenkeRect = el.closest("a")!.getBoundingClientRect();
            return el.scrollWidth > el.clientWidth + 1 || rect.right > lenkeRect.right + 1 || rect.right > window.innerWidth + 1;
          });
          return {
            docOverflow,
            antall: tider.length,
            kuttetAntall: kuttet.length,
            eksempel: kuttet[0]?.textContent ?? null,
          };
        });

        expect(sjekk.antall, `Forventet <time>-datoer på ${url}`).toBeGreaterThan(0);
        expect(sjekk.docOverflow, `Horisontal overløp på ${url} ved ${viewport.width}px`).toBe(false);
        expect(sjekk.kuttetAntall, `Avkuttet dato (${sjekk.eksempel}) på ${url} ved ${viewport.width}px`).toBe(0);
      }
    }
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

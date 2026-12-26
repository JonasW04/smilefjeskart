import { test, expect, type Page } from "@playwright/test";

const DAGENS_DELINGSTEKST =
  /^[😀😐😠]{5} \d\/5 på dagens Smilefjes-quiz \(\d{1,2}\. [a-zæøå]{3,4}\.? \d{4}\)! https:\/\/smilefjeskartet\.no\/quiz$/u;
const DAGENS_SAMMENDRAG = /^[😀😐😠]{5} \d\/5 på dagens Smilefjes-quiz \(\d{1,2}\. [a-zæøå]{3,4}\.? \d{4}\)!$/u;

async function spillDagensQuiz(page: Page) {
  for (let i = 1; i <= 5; i++) {
    await expect(page.getByText(`Sted ${i} av 5`)).toBeVisible();
    await page.getByRole("button", { name: "Smil", exact: true }).click();
    await expect(page.getByRole("link", { name: /^Alle tilsyn hos/ })).toBeVisible();
    await page.getByRole("button", { name: i < 5 ? "Neste sted →" : "Se resultatet →" }).click();
  }
}

test.describe("Gjett smilefjeset", () => {
  test("dagens quiz kan spilles, deles og huskes etter ny lasting", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const feil: string[] = [];
    page.on("pageerror", (e) => feil.push(e.message));

    await page.goto("/quiz");
    await expect(page.getByRole("heading", { level: 1, name: "Gjett smilefjeset" })).toBeVisible();

    await spillDagensQuiz(page);

    const poeng = page.getByRole("heading", { level: 2, name: /^\d\/5$/ });
    await expect(poeng).toBeVisible();
    await expect(poeng).toBeFocused();
    const resultat = await poeng.textContent();

    await page.getByRole("button", { name: /Kopier resultatet/ }).click();
    await expect(page.getByRole("button", { name: /Kopiert!/ })).toBeVisible();
    const delt = await page.evaluate(() => navigator.clipboard.readText());
    expect(delt).toMatch(DAGENS_DELINGSTEKST);
    expect(delt).toContain(resultat!);

    await page.reload();
    await expect(page.getByRole("heading", { level: 2, name: resultat! })).toBeVisible();
    await expect(page.getByText("Neste quiz")).toBeVisible();
    expect(feil).toEqual([]);
  });

  test("skjuler nativ delingsknapp på PC selv når navigator.share finnes", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async () => {},
      });
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: () => true,
      });
    });

    await page.goto("/quiz");
    await spillDagensQuiz(page);

    await expect(page.getByRole("button", { name: /Kopier resultatet/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Del resultatet/ })).toHaveCount(0);
  });

  test("faller tilbake til execCommand og deretter tekstfelt når utklippstavla er blokkert", async ({ page }) => {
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

    await page.goto("/quiz");
    await spillDagensQuiz(page);

    await page.getByRole("button", { name: /Kopier resultatet/ }).click();
    await expect(page.getByRole("button", { name: /Kopiert!/ })).toBeVisible();
    const calls = await page.evaluate(() => (window as unknown as { __execCommandCalls: string[] }).__execCommandCalls);
    expect(calls).toEqual(["copy"]);

    // Når begge kopieringsveiene feiler, vises et skrivebeskyttet tekstfelt med full delingstekst.
    await page.evaluate(() => {
      (window as unknown as { __execCommandResult: boolean }).__execCommandResult = false;
    });
    await page.getByRole("button", { name: /Kopiert!/ }).click();
    await expect(page.getByText("Fikk ikke kopiert. Merk teksten under og kopier den selv.")).toBeVisible();
    const felt = page.locator("textarea[readonly]");
    await expect(felt).toBeVisible();
    await expect(felt).toHaveValue(DAGENS_DELINGSTEKST);
  });

  test("deler med tittel, sammendrag og ren lenke på mobil, og ignorerer AbortError", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();

    await page.addInitScript(() => {
      const w = window as unknown as { __shareCalls: ShareData[]; __abortNextShare: boolean };
      w.__shareCalls = [];
      w.__abortNextShare = false;
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data: ShareData) => {
          w.__shareCalls.push(data);
          if (w.__abortNextShare) throw new DOMException("Aborted", "AbortError");
        },
      });
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: () => true,
      });
    });

    await page.goto("/quiz?utm_source=test");
    await spillDagensQuiz(page);

    const delKnapp = page.getByRole("button", { name: /Del resultatet/ });
    await expect(delKnapp).toBeVisible();
    await delKnapp.click();

    const calls = await page.evaluate(() => (window as unknown as { __shareCalls: ShareData[] }).__shareCalls);
    expect(calls).toHaveLength(1);
    expect(calls[0].title).toBe("Gjett smilefjeset");
    expect(calls[0].url).toBe("https://smilefjeskartet.no/quiz");
    expect(calls[0].text).toMatch(DAGENS_SAMMENDRAG);
    expect(calls[0].text).not.toContain("smilefjeskartet.no");
    expect(calls[0].url).not.toContain("utm_source");

    // Avbrutt deling skal la statusen være urørt.
    await page.evaluate(() => {
      (window as unknown as { __abortNextShare: boolean }).__abortNextShare = true;
    });
    await delKnapp.click();
    await expect(page.getByText("Lim det inn i gruppechatten 👀")).toHaveCount(0);
    await expect(page.getByText("Fikk ikke kopiert.")).toHaveCount(0);

    await context.close();
  });

  test("øvingsrunde for en kommune", async ({ page }) => {
    await page.goto("/quiz");
    await page.getByRole("button", { name: "Øvingsrunde" }).click();
    await page.getByLabel("Fylke").selectOption("Vestland");
    await page.getByLabel("Kommune").selectOption({ label: "Bergen" });
    await page.getByRole("button", { name: /Start runde/ }).click();
    await expect(page.getByText("Øvingsrunde: Bergen")).toBeVisible();
    await expect(page.getByText("Sted 1 av 5")).toBeVisible();
    const tittel = page.locator("section:has-text('Sted 1 av 5') h2");
    await expect(tittel).toBeFocused();
    await expect(page.getByText(/Bergen$/).first()).toBeVisible();

    // Runden overlever bytte til dagens quiz og tilbake.
    const navn = await tittel.textContent();
    await page.getByRole("button", { name: "Dagens quiz" }).click();
    await page.getByRole("button", { name: "Øvingsrunde" }).click();
    await expect(tittel.filter({ visible: true })).toHaveText(navn!);
  });
});

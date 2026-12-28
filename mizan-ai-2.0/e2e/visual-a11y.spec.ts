import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const ROUTES = ["/", "/foods", "/sign-in", "/sign-up"];
const LOCALES: ("ar" | "en")[] = ["ar", "en"];

for (const locale of LOCALES) {
  for (const route of ROUTES) {
    test(`Visual & WCAG 2.2 AA check [${locale.toUpperCase()}] ${route}`, async ({ page }, testInfo) => {
      await page.addInitScript((loc) => {
        sessionStorage.setItem("mizan_splash_seen", "1");
        localStorage.setItem("mizan_locale", loc);
      }, locale);

      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");

      // Layout overflow check
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);

      // Broken images check
      const brokenImgs = await page.evaluate(() =>
        Array.from(document.images).filter((img) => !img.complete || img.naturalWidth === 0).length
      );
      expect(brokenImgs).toBe(0);

      // Axe WCAG 2.2 AA audit
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);

      await page.screenshot({
        path: `test-results/visual-${testInfo.project.name}-${locale}-${route.replace(/\W+/g, "_") || "home"}.png`,
        fullPage: true,
      });
    });
  }
}

test("AI Chat atmospheric background, reduced-motion, micro-interactions & zero console errors", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.addInitScript(() => {
    sessionStorage.setItem("mizan_splash_seen", "1");
    localStorage.setItem("mizan_locale", "ar");
  });

  // 1. Default motion: atmospheric background & animated orbs active, zero horizontal overflow
  await page.goto("/", { waitUntil: "networkidle" });
  const atmosphere = page.locator(".mizan-chat-atmosphere");
  await expect(atmosphere).toBeVisible();
  const activeAnim = await page.locator(".mizan-ambient-orb-primary").evaluate((el) =>
    getComputedStyle(el).animationName
  );
  expect(activeAnim).toBe("mizan-orb-drift-a");

  // 2. Composer focus/input micro-interaction & thinking indicator -> smooth message transition (mocked delay to inspect thinking dots cleanly)
  await page.route("**/api/chat", async (route) => {
    await new Promise((r) => setTimeout(r, 450));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        conversationId: "00000000-0000-4000-8000-000000000099",
        userMessage: { id: "u-1", role: "user", content: "كم سعرة في التفاح؟" },
        assistantMessage: {
          id: "a-1",
          role: "assistant",
          content: "التفاح الأخضر يحتوي على 58 سعرة لكل 100 غرام.",
        },
        guestRemaining: 2,
      }),
    });
  });

  const composer = page.getByRole("textbox");
  const sendBtn = page.getByRole("button", { name: /إرسال الرسالة|Send message/ });
  await expect(sendBtn).toBeDisabled();
  await composer.fill("كم سعرة في التفاح؟");
  await expect(sendBtn).toBeEnabled();
  await sendBtn.click();

  // Thinking dots appear while waiting
  await expect(page.locator(".mizan-thinking-dot")).toHaveCount(3);
  // Response replaces thinking smoothly
  await expect(page.getByText("التفاح الأخضر يحتوي على 58 سعرة لكل 100 غرام.")).toBeVisible();
  await expect(page.locator(".mizan-thinking-dot")).toHaveCount(0);

  // 3. Emulate prefers-reduced-motion: reduce -> animations strictly disabled
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedAnim = await page.locator(".mizan-ambient-orb-primary").evaluate((el) =>
    getComputedStyle(el).animationName
  );
  expect(reducedAnim).toBe("none");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("Authenticated Sports Profile & Activity WCAG 2.2 AA [AR & EN]", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const email = `a11y_sports_${testInfo.project.name}_${Date.now()}_${Math.floor(Math.random() * 10_000)}@example.com`;
  await page.addInitScript(() => {
    sessionStorage.setItem("mizan_splash_seen", "1");
  });

  await page.goto("/sign-up", { waitUntil: "networkidle" });
  await page.getByLabel(/Name|الاسم/).fill("A11y Athlete");
  await page.getByLabel(/Email|البريد/).fill(email);
  await page.getByLabel(/Password|كلمة المرور/).fill("MizanQaPass2026!");
  await page.getByRole("button", { name: /Create Account|إنشاء الحساب/ }).click();
  await page.waitForURL("**/");

  for (const locale of LOCALES) {
    await page.evaluate((loc) => localStorage.setItem("mizan_locale", loc), locale);
    for (const route of ["/profile", "/activity"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);

      await page.screenshot({
        path: `test-results/visual-${testInfo.project.name}-${locale}-${route.replace(/\W+/g, "_")}.png`,
        fullPage: true,
      });
    }
  }
});

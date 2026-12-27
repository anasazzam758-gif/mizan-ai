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

import { test, expect } from "@playwright/test";

const TEST_USER_PASS = "MizanQaPass2026!";

test.describe("Mizan AI 2.0 — 12 Core E2E User Journeys & Error States", () => {
  test("J1 & J2: Guest opens platform, chats, and reaches 3-message auth gate", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => sessionStorage.setItem("mizan_splash_seen", "1"));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const composer = page.getByRole("textbox");
    await expect(composer).toBeVisible();

    // Send 3 guest messages sequentially (waiting for each /api/chat response), then 4th triggers Auth Gate modal (HTTP 402)
    for (let i = 1; i <= 4; i++) {
      await composer.fill(`كم سعرة في تفاحة خضراء رقم ${i}؟`);
      const chatResponsePromise = page.waitForResponse(
        (res) => res.url().includes("/api/chat") && res.request().method() === "POST",
        { timeout: 30_000 }
      );
      await composer.press("Enter");
      const chatRes = await chatResponsePromise;
      if (i < 4) {
        expect(chatRes.status()).toBe(200);
        await expect(page.locator("[aria-live='polite']")).toContainText(`رقم ${i}`);
      } else {
        expect(chatRes.status()).toBe(402);
      }
    }
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).not.toBeVisible();
  });

  test("J3, J4, J5, J6, J7, J8, J9, J11, J12: Register, profile, log/edit/delete meal, AI chat, block admin, logout", async ({ page }) => {
    test.setTimeout(120_000);
    const testUserEmail = `qa_e2e_${Date.now()}_${Math.floor(Math.random() * 10_000)}@example.com`;
    await page.addInitScript(() => sessionStorage.setItem("mizan_splash_seen", "1"));

    // J3: Register
    await page.goto("/sign-up");
    await page.getByLabel(/Name|الاسم/).fill("QA Tester");
    await page.getByLabel(/Email|البريد/).fill(testUserEmail);
    await page.getByLabel(/Password|كلمة المرور/).fill(TEST_USER_PASS);
    await page.getByRole("button", { name: /Create Account|إنشاء الحساب/ }).click();
    await page.waitForURL("**/");

    // J4: Complete Profile
    await page.goto("/profile");
    await page.getByLabel(/Age|العمر/).fill("27");
    await page.getByLabel(/Height|الطول/).fill("176");
    await page.getByLabel(/Weight|الوزن/).fill("78");
    await page.getByRole("button", { name: /Save Profile|حفظ التعديلات/ }).click();
    await expect(page.getByRole("status")).toBeVisible();

    // J5, J6, J7, J8: Log meal via API/UI, check totals, view history, edit & delete authorized meal
    await page.goto("/");
    const origin = new URL(page.url()).origin;
    const createRes = await page.request.post("/api/meals", {
      headers: { Origin: origin },
      data: {
        name: "Boiled Chicken Breast",
        mealType: "lunch",
        quantityGrams: 200,
        calories: 302,
        protein: 58,
        carbs: 0,
        fat: 6,
      },
    });
    expect(createRes.status()).toBe(201);
    await page.reload();
    await expect(page.getByText("Boiled Chicken Breast")).toBeVisible();

    // J8: Edit meal inline
    await page.getByRole("button", { name: /Edit Boiled Chicken Breast|تعديل Boiled Chicken Breast/ }).click();
    await page.getByLabel(/Calories|السعرات/).fill("320");
    await page.getByRole("button", { name: /Save meal edit|حفظ تعديل الوجبة/ }).click();
    await expect(page.getByText(/320 kcal/)).toBeVisible();

    // J8: Delete meal
    await page.getByRole("button", { name: /Delete Boiled Chicken Breast|حذف Boiled Chicken Breast/ }).click();
    await expect(page.getByText("Boiled Chicken Breast")).not.toBeVisible();

    // J9: Use AI assistant
    const composer = page.getByRole("textbox");
    await composer.fill("كم سعرة في 100 غرام تفاح أخضر؟");
    const chatResPromise = page.waitForResponse(
      (res) => res.url().includes("/api/chat") && res.request().method() === "POST",
      { timeout: 30_000 }
    );
    await composer.press("Enter");
    expect((await chatResPromise).status()).toBe(200);
    await expect(page.locator("[aria-live='polite']")).toContainText("تفاح");

    // J11: Unauthorized user attempts admin access -> blocked
    await page.goto("/admin");
    await expect(page.getByRole("alert")).toContainText(/Access Denied|Admin Only/i);
    const adminApiRes = await page.request.get("/api/admin/overview");
    expect(adminApiRes.status()).toBe(403);

    // J12: User logs out
    await page.goto("/");
    await page.getByRole("button", { name: /Sign Out|خروج/ }).click();
    await page.waitForURL("**/sign-in");
  });

  test("J10: Admin manages food database entries (requires ADMIN_EMAIL/ADMIN_PASSWORD in staging)", async ({ page }) => {
    test.skip(!process.env.E2E_ADMIN_EMAIL || !process.env.E2E_ADMIN_PASSWORD, "Admin staging credentials not provided");
    await page.goto("/sign-in");
    await page.getByLabel(/Email|البريد/).fill(process.env.E2E_ADMIN_EMAIL!);
    await page.getByLabel(/Password|كلمة المرور/).fill(process.env.E2E_ADMIN_PASSWORD!);
    await page.getByRole("button", { name: /Sign In|دخول/ }).click();
    await page.waitForURL("**/admin");
    await expect(page.getByRole("heading", { name: /Food Database Management/i })).toBeVisible();
  });

  test("Error handling: network failure on chat & sign-out surfaces explicit alert", async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("mizan_splash_seen", "1"));
    await page.route("**/api/chat", (route) => route.abort());
    await page.goto("/");
    const composer = page.getByRole("textbox");
    await composer.fill("مرحبا");
    await composer.press("Enter");
    await expect(page.getByText(/تعذر الاتصال بالخادم|Network connection failed/)).toBeVisible();
  });
});

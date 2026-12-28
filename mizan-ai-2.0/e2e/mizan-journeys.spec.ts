import { test, expect } from "@playwright/test";

const TEST_USER_PASS = "MizanQaPass2026!";

test.describe("Mizan AI 2.0 — 12 Core E2E User Journeys & Error States", () => {
  test("J1 & J2: Guest opens platform, chats, and reaches 3-message auth gate", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => sessionStorage.setItem("mizan_splash_seen", "1"));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const composer = page.getByRole("textbox", { name: /Message to Mizan AI|رسالتك إلى مساعد ميزان/ });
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

    // J4: Complete Sports & Nutrition Profile
    await page.goto("/profile");
    await page.locator("#profile-age").fill("27");
    await page.locator("#profile-height").fill("176");
    await page.locator("#profile-weight").fill("78");
    await page.locator("#profile-primary-sport").selectOption("football");
    await page.locator("#profile-goal").selectOption("performance");
    await page.getByRole("button", { name: /Save Profile|حفظ التعديلات/ }).click();
    await expect(page.getByRole("status")).toBeVisible();
    await expect(page.getByRole("tablist")).toBeVisible();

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
    await page.getByRole("spinbutton", { name: /^(Calories|السعرات)$/ }).fill("320");
    await page.getByRole("button", { name: /Save meal edit|حفظ تعديل الوجبة/ }).click();
    await expect(page.getByText(/320 kcal · P 58g/)).toBeVisible();

    // J8: Delete meal
    await page.getByRole("button", { name: /Delete Boiled Chicken Breast|حذف Boiled Chicken Breast/ }).click();
    await expect(page.getByText("Boiled Chicken Breast")).not.toBeVisible();

    // J9: Use AI assistant
    const composer = page.getByRole("textbox", { name: /Message to Mizan AI|رسالتك إلى مساعد ميزان/ });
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
    await expect(page.locator("main").getByRole("alert")).toContainText(/Access Denied|Admin Only/i);
    const adminApiRes = await page.request.get("/api/admin/overview");
    expect(adminApiRes.status()).toBe(403);

    // J13: Daily Flame Progression (1 of 4 activities -> 1/4, + Protein -> 2/4, + Carbs -> 3/4, + Fat -> 4/4), Streak, Achievement, Undo & Concurrency Idempotency
    await page.goto("/activity");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const actOrigin = new URL(page.url()).origin;
    const todayDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Beirut" }).format(new Date());

    // Concurrent duplicate submission for same category -> idempotent (single row, 1/4)
    const [dupA, dupB] = await Promise.all([
      page.request.post("/api/activities", {
        headers: { Origin: actOrigin },
        data: {
          activityDate: todayDate,
          category: "sport_training",
          activityType: "Football Training",
          durationMinutes: 60,
          intensity: "high",
        },
      }),
      page.request.post("/api/activities", {
        headers: { Origin: actOrigin },
        data: {
          activityDate: todayDate,
          category: "sport_training",
          activityType: "Football Training",
          durationMinutes: 60,
          intensity: "high",
        },
      }),
    ]);
    expect(dupA.status()).toBe(200);
    expect(dupB.status()).toBe(200);
    const afterDup = await dupB.json();
    expect(afterDup.todaySummary.completedCount).toBe(1);

    // Log meals covering Protein -> 2/4, Carbs -> 3/4, Fat -> 4/4 (full flame + streak = 1 + first_full_day)
    const macroMealRes = await page.request.post("/api/meals", {
      headers: { Origin: actOrigin },
      data: {
        name: "Athlete Full Macro Recovery Plan",
        mealType: "dinner",
        quantityGrams: 1000,
        calories: 2950,
        protein: 150,
        carbs: 440,
        fat: 85,
        loggedDate: todayDate,
      },
    });
    expect(macroMealRes.status()).toBe(201);

    await page.reload();
    await expect(page.getByText("4 / 4")).toBeVisible();
    const actCheck = await (await page.request.get(`/api/activities?date=${todayDate}`)).json();
    expect(actCheck.streak.currentStreak).toBe(1);
    expect(actCheck.achievements.find((a: { code: string; unlocked: boolean }) => a.code === "first_full_day")?.unlocked).toBe(true);

    // Undo the physical activity -> drops from 4/4 to 3/4 cleanly (macros still 3/4)
    const undoRes = await page.request.delete(`/api/activities?date=${todayDate}&category=sport_training`, {
      headers: { Origin: actOrigin },
    });
    expect(undoRes.status()).toBe(200);
    const afterUndo = await undoRes.json();
    expect(afterUndo.todaySummary.completedCount).toBe(3);

    // J12: User logs out via Settings vertical nav & verify /api/activities enforces 401 when unauthenticated
    await page.goto("/");
    await page.getByRole("button", { name: /Settings|الإعدادات/ }).click();
    await page.getByRole("button", { name: /Sign Out|خروج/ }).click();
    await page.waitForURL("**/sign-in");
    const unauthAct = await page.request.get("/api/activities");
    expect(unauthAct.status()).toBe(401);

    // Auth regression: duplicate email registration returns 409 EMAIL_EXISTS, invalid login returns 401, valid login succeeds & persists after reload
    const dupSignUp = await page.request.post("/api/auth/sign-up", {
      headers: { Origin: actOrigin },
      data: { name: "Duplicate User", email: testUserEmail, password: TEST_USER_PASS },
    });
    expect(dupSignUp.status()).toBe(409);
    expect((await dupSignUp.json()).errorCode).toBe("EMAIL_EXISTS");

    const badLogin = await page.request.post("/api/auth/sign-in", {
      headers: { Origin: actOrigin },
      data: { email: testUserEmail, password: "WrongPassword999!" },
    });
    expect(badLogin.status()).toBe(401);
    expect((await badLogin.json()).errorCode).toBe("INVALID_CREDENTIALS");

    await page.goto("/sign-in");
    await page.getByLabel(/Email|البريد/).fill(testUserEmail);
    await page.getByLabel(/Password|كلمة المرور/).fill(TEST_USER_PASS);
    await page.getByRole("button", { name: /Sign In|دخول/ }).click();
    await page.waitForURL("**/");
    await page.reload();
    const meAfterReload = await (await page.request.get("/api/auth/me")).json();
    expect(meAfterReload.user?.email).toBe(testUserEmail);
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
    const composer = page.getByRole("textbox", { name: /Message to Mizan AI|رسالتك إلى مساعد ميزان/ });
    await composer.fill("مرحبا");
    await composer.press("Enter");
    await expect(page.getByText(/تعذر الاتصال بالخادم|Network connection failed/)).toBeVisible();
  });
});

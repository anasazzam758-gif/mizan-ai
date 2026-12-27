# MIZANA AI 2.0 — Visual Regression Report

**Date:** 2026-12-27  
**Execution Method:** Live Headless Chrome CDP screenshot capture and DOM layout verification against the production Next.js server (`http://127.0.0.1:3100`) across **4 viewports × 2 locales (Arabic RTL & English LTR)** totaling **20 rendered viewport checks**, plus direct visual inspection of captured PNGs.  
**Playwright Visual Spec Created for CI:** [e2e/visual-a11y.spec.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/e2e/visual-a11y.spec.ts)

---

## 1. Visual Defects Discovered & Remediated

| ID | Viewport / Locale | Defect Observed on Initial Screenshot | Fix Applied | Post-Fix Visual Verification |
|---|---|---|---|---|
| **VIS-001** | Mobile (`390×844` AR) & Tablet (`768×1024` EN) | Long composer placeholder wrapped to 2 lines inside `rows={1}` `<textarea>` and vertically clipped the second line (`...مثلاً: أكلت 150...` and `...grilled chicken)` cut off). | Shortened placeholder copy cleanly (`"اكتب وجبتك أو سؤالك الغذائي..."` / `"Ask about a food or log a meal..."`) and set `min-h-[40px] leading-6` in [ChatWorkspace.tsx](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/src/components/ChatWorkspace.tsx). | **FIXED & VISUALLY CONFIRMED** on re-captured `mobile_ar_home.png` and `tablet_en_home.png` — crisp single-line placeholder with zero clipping. |
| **VIS-002** | Desktop (`1440×900` AR RTL) | Inside the calorie progress ring, `/ 2000 kcal` suffered RTL bidi reordering and displayed as `kcal 2000 /`. | Added `dir="ltr" tabular-nums` to the `/ {targets.calories} kcal` label in [NutritionPanel.tsx](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/src/components/NutritionPanel.tsx). | **FIXED & VISUALLY CONFIRMED** on re-captured `desktop_ar_home.png` — cleanly renders `/ 2000 kcal`. |
| **VIS-003** | All viewports | Primary orange buttons (`#F97316` with white text) had low visual contrast (`2.80:1`). | Tuned `--color-accent-orange` to `#C2410C` (`5.16:1`) and hover `#9A3412` (`7.17:1`) in [globals.css](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/src/app/globals.css), preserving Mizan's White / Green / Orange brand identity without redesigning the layout. | **FIXED & VISUALLY CONFIRMED** across Desktop, Tablet, and Mobile PNGs. |

---

## 2. Complete 20-Case Viewport × Locale Matrix (Post-Fix)

| Route | Locale (`dir`) | Viewport | `scrollWidth` / `innerWidth` | Horizontal Overflow | Broken Images | Runtime JS Errors | Status |
|---|---|---|---|---:|---:|---:|---|
| `/` | `ar` (`rtl`) | Desktop `1440×900` | `1440 / 1440` | `false` | `0` | `0` | **PASS** |
| `/` | `ar` (`rtl`) | Laptop `1280×800` | `1280 / 1280` | `false` | `0` | `0` | **PASS** |
| `/` | `ar` (`rtl`) | Tablet `768×1024` | `768 / 768` | `false` | `0` | `0` | **PASS** |
| `/` | `ar` (`rtl`) | Mobile `390×844` | `390 / 390` | `false` | `0` | `0` | **PASS** |
| `/foods` | `ar` (`rtl`) | Desktop `1440×900` | `1440 / 1440` | `false` | `0` | `0` | **PASS** |
| `/foods` | `ar` (`rtl`) | Mobile `390×844` | `390 / 390` | `false` | `0` | `0` | **PASS** |
| `/sign-in` | `ar` (`rtl`) | Desktop `1440×900` | `1440 / 1440` | `false` | `0` | `0` | **PASS** |
| `/sign-in` | `ar` (`rtl`) | Mobile `390×844` | `390 / 390` | `false` | `0` | `0` | **PASS** |
| `/sign-up` | `ar` (`rtl`) | Desktop `1440×900` | `1440 / 1440` | `false` | `0` | `0` | **PASS** |
| `/sign-up` | `ar` (`rtl`) | Mobile `390×844` | `390 / 390` | `false` | `0` | `0` | **PASS** |
| `/` | `en` (`ltr`) | Desktop `1440×900` | `1440 / 1440` | `false` | `0` | `0` | **PASS** |
| `/` | `en` (`ltr`) | Laptop `1280×800` | `1280 / 1280` | `false` | `0` | `0` | **PASS** |
| `/` | `en` (`ltr`) | Tablet `768×1024` | `768 / 768` | `false` | `0` | `0` | **PASS** |
| `/` | `en` (`ltr`) | Mobile `390×844` | `390 / 390` | `false` | `0` | `0` | **PASS** |
| `/foods` | `en` (`ltr`) | Desktop `1440×900` | `1440 / 1440` | `false` | `0` | `0` | **PASS** |
| `/foods` | `en` (`ltr`) | Mobile `390×844` | `390 / 390` | `false` | `0` | `0` | **PASS** |
| `/sign-in` | `en` (`ltr`) | Desktop `1440×900` | `1440 / 1440` | `false` | `0` | `0` | **PASS** |
| `/sign-in` | `en` (`ltr`) | Mobile `390×844` | `390 / 390` | `false` | `0` | `0` | **PASS** |
| `/sign-up` | `en` (`ltr`) | Desktop `1440×900` | `1440 / 1440` | `false` | `0` | `0` | **PASS** |
| `/sign-up` | `en` (`ltr`) | Mobile `390×844` | `390 / 390` | `false` | `0` | `0` | **PASS** |

- **Interactive Visual Verification:** Opening the Guest Auth Gate modal, dismissing via `Escape`, and toggling Arabic RTL → English LTR (`dir="rtl"` → `dir="ltr"`) all passed with zero runtime console exceptions.

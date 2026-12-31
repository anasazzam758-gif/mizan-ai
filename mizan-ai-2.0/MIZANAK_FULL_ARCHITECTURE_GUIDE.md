# الدليل المعماري الكامل لمشروع ميزانك (`Mizanak AI 2.0`)
### Full Architecture Feedback • File & Function Inventory • Tech Lead Playbook

> **آخر تحديث وتحقق مباشر من الكود:** 31 ديسمبر 2026 (`main` — commit `9a699b2` · Production `https://mizan-ai-2-0.vercel.app`)  
> **إجمالي ملفات الكود في `src/`:** 93 ملفاً · **TypeScript Strict Mode:** مفعّل (`strict: true`) · **استخدامات `any`:** `0` · **الاختبارات التلقائية:** 312/312 PASS (15 ملف Vitest)

---

## 1. التقييم الصريح للمعمارية (Full Architecture Feedback)
مقارنةً بالقواعد الخمس التي أرسلتَها للانتقال من *"مشروع شكله حلو"* إلى *"مشروع هندسي صلب بمستوى الشركات"*:

| المعيار الهندسي | الحالة الفعلية في ميزانك | التقييم الصريح والملاحظات |
|---|---|---|
| **1. قراءة الـ Stack Trace والـ Console وتتبع الأخطاء** | **مطبّق بقوة** | كل API route يلتقط الأخطاء ويسجّلها عبر `recordAppError` في `error-tracker.ts` (مع `requestId`، المسار، كود الخطأ، المستخدم، وحالة HTTP) وتظهر فوراً للأدمن، كما تُترجم للمستخدم برسائل واضحة عبر `localizeApiError`. |
| **2. فصل الشغل (Modularity & Clean Architecture)** | **جيد جداً (8.5/10) مع فرص تحسين محددة** | المشروع مفصول فعلياً إلى 4 طبقات نظيفة: **UI (`src/components` + `src/app/**/page.tsx`) ← API (`src/app/api/*`) ← Domain Engines (`src/lib/*`) ← Database (`src/db/*`)**. أغلب الـ logic الحساس معزول في Functions مستقلة، **لكن بصراحة هندسية:** هناك **7 ملفات كبيرة (>900 سطر)** تجمّع عدة Functions/مكونات معاً (مفصّلة في القسم 6 أدناه) ويمكن تقسيمها مستقبلاً لملفات أصغر إذا أردت أن يكون كل ملف <350 سطراً. |
| **3. TypeScript بصرامة (Strict Mode + Zero `any`)** | **ممتاز (10/10)** | `tsconfig.json` مفعّل فيه `"strict": true`، وبعد فحص كل ملفات `src/` (93 ملفاً) يوجد **صفر (`0`)** استخدام لـ `: any` أو `as any` في كامل الكود! كما تُفحص كل المدخلات وقت التشغيل بـ **Zod**. |
| **4. Testing (Happy Path + Unhappy Path)** | **قوي جداً (9.5/10)** | يوجد **312 اختباراً تلقائياً** في 15 ملف Vitest تغطي Happy Path وUnhappy Path (تعديل وجبات مستخدم آخر IDOR، كذب العميل بالسعرات، كلمات عشوائية، سباق الضيف TOCTOU، صور مزيفة، قاعدة PostgreSQL معزولة PGlite، إشعارات، وحقن الأوامر) بالإضافة لـ Playwright E2E. |
| **5. دورك كـ Tech Lead (Code Review)** | **مجهّز لك بالكامل** | هذا الدليل يعطيك خريطة كل ملف وكل Function وقائمة مراجعة عملية (القسم 7) لتراجع بها أي تعديل قبل اعتماده. |

---

## 2. كيف تعمل المعمارية؟ (System Architecture & Request Flow)

يعتمد **ميزانك** على نمط **Layered Modular Monolith** فوق **Next.js 15 App Router** و**Neon PostgreSQL + Drizzle ORM**:

```mermaid
flowchart TD
    User["📱 الهاتف / المتصفح (UI Layer)"] --> Pages["src/app/*/page.tsx + src/components/*"]
    Pages -->|"fetch() + JSON + Optimistic UI"| API["src/app/api/**/route.ts (API Layer)"]
    
    subgraph Security["🛡️ طبقة الأمان (src/lib/security & src/lib/auth)"]
        CSRF["verifySameOrigin (CSRF)"]
        Auth["getCurrentUser / Guest Session"]
        RL["checkRateLimitDistributed"]
        Guard["evaluateUserMessage (Prompt Guard)"]
    end

    API --> Security
    Security --> Domain

    subgraph Domain["🧠 طبقة المنطق والمحركات (src/lib/*)"]
        Router["intent-router.ts (تصنيف النية + المرض + الوصفات + الاسم)"]
        Orch["orchestrator.ts (منسّق د. ميزانك)"]
        Gemini["gemini-provider.ts (الاتصال بـ Gemini API)"]
        FoodEng["food-engine.ts (البحث + التصحيح الإملائي)"]
        IngEng["ingredient-engine.ts (حساب الوصفات والمكونات الحتمي)"]
        Calc["calculator.ts (السعرات والماكروز والحرق)"]
        ActEng["activity-engine.ts (الشعلة 5 ركائز + الإنجازات)"]
        NotifEng["notification-engine.ts + web-push.ts (الإشعارات الذكية)"]
    end

    Orch --> Router
    Orch --> FoodEng
    Orch --> IngEng
    Orch --> Calc
    Orch --> Gemini
    
    Domain --> DB[("🗄️ Neon PostgreSQL via Drizzle ORM (src/db/schema.ts)")]
    API --> Mon["📊 src/lib/monitoring (error-tracker + user-reports + admin-alerts)"]
```

### لماذا صمّمنا المشروع بهذه الطريقة؟ (قرارات معمارية ولماذا سمّيناها هيك)

1. **لماذا فصلنا `src/lib/` عن `src/app/api/` عن `src/components/`؟**
   - لأن ملف الـ API (`route.ts`) مهمته فقط: **استقبال الطلب ← فحص الأمان والـ Zod ← استدعاء Function واحدة من `src/lib/` ← إرجاع JSON**.
   - هذا يعني لو أردت تعديل معادلة حساب السعرات، تعدّل `calculateDailyTargets` في ملف واحد فقط (`src/lib/nutrition/calculator.ts`)، فيتحدث تلقائياً في البروفايل والشات والـ Dashboard والاختبارات معاً!
2. **لماذا السيرفر يحسب السعرات وليس الذكاء الاصطناعي (`Deterministic Server Math`)؟**
   - نماذج الذكاء الاصطناعي ممتازة في فهم اللهجة والوصفات، لكنها تخطئ أحياناً في الجمع والضرب أو "تهلوس" أرقاماً.
   - لذلك في ميزانك: Gemini يستخرج **اسم الأكلة والمكونات والكميات**، ثم محرك السيرفر (`food-engine.ts` + `ingredient-engine.ts` + `calculator.ts`) **يفرض الحساب الرياضي الدقيق** من قاعدة البيانات (`foods`) قبل عرض الكرت للمستخدم!
3. **لماذا أسماء الجداول تبدأ بـ `mizan_*` بينما جدول الأطعمة اسمه `foods`؟**
   - جدول `foods` (572 صنفاً) هو **جدول قديم (Legacy) موجود مسبقاً** في Neon قبل ميزانك 2.0.
   - سمّينا كل الجداول الجديدة `mizan_users`, `mizan_profiles`, `mizan_meals`, `mizan_conversations`, `mizan_messages`, `mizan_daily_activities`... لكي نحمي جدول `foods` القديم ولا يحذفه أو يغيّره Drizzle أبداً (مع `tablesFilter` صريح في `drizzle.config.ts`).
4. **لماذا فصلنا `intent-router.ts` عن `orchestrator.ts` عن `gemini-provider.ts`؟**
   - `gemini-provider.ts`: مسؤول فقط عن **الشبكة** (استدعاء Google Gemini API، مهلة الانتظار Timeout، وإعادة المحاولة عند الضغط Retry with backoff).
   - `intent-router.ts`: مسؤول فقط عن **الفهم الأولي الحتمي قبل الذكاء الاصطناعي** (هل الرسالة كلام عشوائي؟ خطأ إملائي؟ مريض؟ وصفة منزلية؟ حالة طبية؟ ما اسم المستخدم؟). يعمل خلال أقل من 1 مللي ثانية بدون استهلاك رصيد Gemini!
   - `orchestrator.ts`: هو **قائد الأوركسترا** (يدمج الأمان + البروفايل + قاعدة الأطعمة + `intent-router` + `gemini-provider` + التحقق بـ Zod).
5. **لماذا يوجد `notification-engine.ts` منفصل عن `notification-store.ts` وعن `web-push.ts`؟**
   - `notification-engine.ts`: **منطق نقي (Pure Logic)** بدون قاعدة بيانات — سهل جداً اختباره بمئات السيناريوهات في مللي ثوانٍ!
   - `notification-store.ts`: قراءة وكتابة جداول الإشعارات في Neon PostgreSQL.
   - `web-push.ts`: تشفير وإرسال RFC 8291/8292 Web Push + VAPID لهواتف Android/iOS.

---

## 3. الخريطة الكاملة لكل ملف وكل Function في المشروع

### أ) طبقة قاعدة البيانات (`src/db/`)
| الملف | السطور | المسؤولية والـ Exports الأساسية |
|---|---|---|
| `src/db/index.ts` | 47 | إنشاء اتصال Neon Serverless (`sql`) وربط Drizzle ORM (`db`). |
| `src/db/schema.ts` | 226 | تعريف جداول Drizzle بالكامل: `users`, `sessions`, `userProfiles`, `guestSessions`, `conversations`, `messages`, `meals`, `rateLimits`, `dailyActivities`, `dailyActivitySummaries`, `userAchievements`. |

---

### ب) طبقة المصادقة والأمان (`src/lib/auth/` و `src/lib/security/`)
| الملف | السطور | الـ Functions المسؤولة (Exports) ودور كل واحدة |
|---|---|---|
| `src/lib/auth/session.ts` | 203 | إدارة الجلسات والصلاحيات (RBAC): `hasMinRole`, `isModeratorOrAbove`, `isAdminRole`, `isSuperAdmin`, `hashToken`, `createSession`, `destroySession`, `invalidateAllUserSessions`, `getCurrentUser`. |
| `src/lib/auth/password.ts` | 40 | تشفير كلمات المرور الآمن: `hashPassword`, `verifyPassword`, `verifyPasswordConstantTime` (حماية ضد Timing Attacks), `validatePasswordStrength`. |
| `src/lib/auth/guest.ts` | 78 | إدارة وضع الزائر (حد 3 رسائل مجانية): `getOrCreateGuestSession`, `claimGuestSessionForUser` (دمج محادثة الزائر تلقائياً عند التسجيل). |
| `src/lib/security/prompt-guard.ts` | 106 | جدار الحماية للذكاء الاصطناعي: `evaluateUserMessage` (منع Prompt Injection والمواضيع خارج التغذية), `sanitizeUntrustedData` (منع تزوير وسوم XML), `detectMedicalRisk` (رصد المخاطر الطبية الحرجة). |
| `src/lib/security/csrf.ts` | 34 | `verifySameOrigin` — حماية كل عمليات التعديل (POST/PUT/PATCH/DELETE) ضد هجمات CSRF. |
| `src/lib/security/rate-limit.ts` | 133 | `checkRateLimitDistributed` (تحديد معدل الطلبات موزعاً عبر Neon PostgreSQL مع Fallback ذاكرة), `checkRateLimit`, `getClientIp`. |
| `src/lib/security/env.ts` | 95 | `getEnvClean` (تنظيف متغيرات البيئة من علامات الاقتباس/المسافات), `getAppOrigin` (حل رابط التطبيق بدقة على Vercel والهاتف). |
| `src/lib/security/logger.ts` | 36 | `redactObject` (حجب أي أسرار أو بيانات طبية حساسة تلقائياً قبل الطباعة), `logEvent` (تسجيل JSON منظم). |

---

### ج) طبقة الذكاء الاصطناعي (`src/lib/ai/`)
| الملف | السطور | الـ Functions المسؤولة (Exports) ودور كل واحدة |
|---|---|---|
| `src/lib/ai/gemini-provider.ts` | 131 | `callGemini` — التواصل المباشر مع Gemini API مع دعم الصور (Vision)، مهلة انتهاء (Timeout)، و`maxOutputTokens: 2200`، وإعادة محاولة ذكية (Exponential Backoff + Jitter). |
| `src/lib/ai/intent-router.ts` | 860 | المصنّف الحتمي قبل الذكاء الاصطناعي: `classifyMessageIntent` (يوزّع على 5 نوايا)، `suggestDishFromTypoLexicon` (تصحيح الأخطاء الإملائية مثل مقبول ← مقلوبة)، `isGibberishOrUnrecognizable` (رفض الحروف العشوائية بدون هلوسة)، `detectHealthConditions` (رصد 9 حالات طبية)، `evaluateMealPlanReadiness` (استبيان خطة الوجبات والميزانية)، `evaluateRecipeAndPairingContext` (الوصفات المنزلية والمتوفر بالبيت والميزانية اليومية والممنوع/المسموح)، `detectUserWellnessAndMood` (أيام المرض/فقدان الشهية/الإحباط/الطبقات المناسبة)، `extractPreferredFirstName` (التعرف على الاسم الأول من الحساب أو الشات وتنقيته أمنياً). |
| `src/lib/ai/orchestrator.ts` | 1,663 | منسّق **د. ميزانك**: `runNutritionOrchestrator` (الـ pipeline الكامل: حماية ← بحث أطعمة ← تصنيف نية ← بناء برومبت د. ميزانك ← استدعاء Gemini ← فحص Zod ← فرض الحساب الحتمي من السيرفر)، بالإضافة لـ `detectReplyLanguage`, `isImmediateCalculateRequest`, `isMealCompleteConfirmation`, `isUserUncertainAnswer`. |

---

### د) طبقة التغذية والرياضة (`src/lib/nutrition/`)
| الملف | السطور | الـ Functions المسؤولة (Exports) ودور كل واحدة |
|---|---|---|
| `src/lib/nutrition/calculator.ts` | 585 | الرياضيات الغذائية العلمية: `calculateDailyTargets` (Mifflin-St Jeor + هدف + رياضة), `scaleNutrients` (تحويل القيم حسب الغرامات), `estimateActivityBurn` (حرق السعرات عبر MET), `calculateGoalComparison` (مقارنة الاحتياج الطبيعي مقابل الهدف مع الفروقات `+/-` وخطة الحركة), `evaluateDailyMacroCalorieBalance` (المستشار الذكي: لو قفّلت السعرات وبقي بروتين/كارب يوصي بمدة مشي/ركض دقيقة). |
| `src/lib/nutrition/food-engine.ts` | 818 | محرك البحث الذكي في الـ 572 صنفاً: `normalizeArabicText`, `normalizeEnglishText`, `damerauLevenshtein`, `computeTokenSimilarity`, `matchFoodsInCatalog`, `searchFoodsWithResolution` (يميز بين التطابق الدقيق والغامض والمقترح الإملائي), `getFoodById`, `listFoodsWithMeta`, `extractFoodKeywords`, `invalidateFoodCatalogCache`. |
| `src/lib/nutrition/ingredient-engine.ts` | 1,783 | محرك تحليل الأكلات المركّبة وغير الموجودة بالقاعدة: `FOOD_KNOWLEDGE_GRAPH` (أسئلة توضيحية ذكية حسب نوع الطبق)، `getAdaptiveFoodGuidance`، `classifyFoodQuery`، `normalizeIngredientGrams` (تحويل الوحدات المنزلية كالمعلقة والكوب والحبة لغرامات)، `calculateRecipeNutrition` (حساب دقيق للسعرات والماكروز ونطاق عدم اليقين من المكونات). |
| `src/lib/nutrition/sports-engine.ts` | 682 | `SPORTS_CATALOG` (15 رياضة)، `normalizeSportId`, `getSportDefinition`, `getDefaultActivityGoalsForSport`, `buildPersonalizedFoodRecommendations` (توصيات غذائية مخصّصة حسب الرياضة وشدة التدريب). |
| `src/lib/nutrition/usual-meals.ts` | 307 | أكلات المستخدم المعتادة («حفظ كأكلتي المعتادة»): `listUserUsualMeals`, `saveUserUsualMeal`, `touchUserUsualMeal`, `deleteUserUsualMeal`, `findMatchingUsualMeal` (يتعرف عليها تلقائياً إذا كتبها المستخدم مرة أخرى). |

---

### هـ) طبقة النشاط اليومي والشعلة الـ 5 ركائز (`src/lib/activity/`)
| الملف | السطور | الـ Functions المسؤولة (Exports) ودور كل واحدة |
|---|---|---|
| `src/lib/activity/activity-engine.ts` | 741 | منطق الشعلة والإنجازات الشهري: `ACTIVITY_CATEGORIES` (أنواع الحركة الـ 4)، `evaluateDailyFlameRings` (حساب الركائز الـ 5 × 20% = 100%: السعرات + البروتين + الكارب + الدهون + الحركة)، `getFlameMotivation` (رسائل التحفيز)، `computeMonthlyCommitment` و`getMonthlyCommitmentTier` (نسبة الالتزام الشهرية ومستوياتها)، `computeStreakStats` (السلاسل)، `buildChallengesProgress`, `evaluateEligibleAchievements`, `getLocalDateString`, `shiftDateString`. |
| `src/lib/activity/flame-summary.ts` | 125 | `recomputeDailyFlameSummary`, `syncDailyFlameSummarySafe` — مزامنة ملخص الشعلة اليومي في قاعدة البيانات تلقائياً كلما سجّل أو عدّل أو حذف المستخدم وجبة أو نشاطاً. |

---

### و) طبقة الإشعارات الذكية والـ Web Push (`src/lib/notifications/`)
| الملف | السطور | الـ Functions المسؤولة (Exports) ودور كل واحدة |
|---|---|---|
| `src/lib/notifications/notification-engine.ts` | 1,194 | محرك القرار الذكي (12 قاعدة): `evaluateTimingAndAntiSpam` (ساعات الهدوء + منع التكرار + تبريد تلقائي للإشعارات المتجاهَلة)، `analyzeWeeklyBehavior`، `evaluateSmartNotifications` (إنجاز اليوم، التمرين، الفطور، البروتين، التوازن المرن، التحفيز المسائي بالاسم `evening_encouragement`، ملخص أسبوعي/شهري)، `getProactiveChatCheckIn` (الترحيب الاستباقي حسب وقت اليوم صباحاً/مساءً). |
| `src/lib/notifications/notification-store.ts` | 1,010 | عمليات Neon DB والإرسال: `ensureNotificationTables`, `getUserNotificationPreferences`, `upsertUserNotificationPreferences`, `listUserNotifications`, `markNotificationRead`, `markAllNotificationsRead`, `upsertPushSubscription`, `removePushSubscription`, `evaluateAndDispatchForUser`, `deliverPushForNotificationDetailed`, `runScheduledNotificationBatch`, `getAdminNotificationStats`, `sendSystemAnnouncement`. |
| `src/lib/notifications/web-push.ts` | 285 | تشفير وإرسال إشعارات الهاتف خارج الموقع: `isValidPushEndpoint` (حماية ضد SSRF), `getVapidConfig`, `buildVapidAuthHeader`, `encryptWebPushPayload` (RFC 8291), `sendWebPushNotification`. |
| `src/lib/notifications/ai-copy.ts` | 171 | `validateNotificationCopy` (يمنع أي لغة محبطة/تأنيب أو أرقام غير موثّقة أو تسريب بيانات), `enhanceNotificationWithAI`. |

---

### ز) طبقة المراقبة والأدمن والصوت والكاش والترجمة
| الملف | السطور | المسؤولية والـ Functions |
|---|---|---|
| `src/lib/monitoring/error-tracker.ts` | 267 | `recordAppError`, `readRecentAppErrors`, `formatErrorsAsTextReport`, `sanitizeErrorMessage` — تسجيل كل أخطاء النظام في Neon وملف يومي لتتبعها من الأدمن. |
| `src/lib/monitoring/user-reports.ts` | 547 | `createUserReport`, `readRecentUserReports`, `updateUserReportStatus`, `generateReportCode`, `computeReportFingerprint` — نظام بلاغات المشاكل والتقييمات والملاحظات مع التجميع التلقائي للمشاكل المتشابهة. |
| `src/lib/monitoring/admin-alerts.ts` | 192 | `notifyAdminsOnUserReport` — إرسال تنبيه فوري للأدمن (جرس داخل التطبيق + Web Push للهاتف + إيميل Resend اختياري) فور إرسال أي مستخدم لبلاغ أو رأي. |
| `src/lib/voice/speech-merge.ts` | 87 | `mergeSpeechText`, `mergeSpeechResults` — منع تكرار الجمل في الإدخال الصوتي العربي/الإنجليزي على Android Chrome. |
| `src/lib/cache/user-cache.ts` | 74 | `getOrLoadUserCache`, `invalidateUserReadCaches` — كاش سريع قليل الكلفة لقراءات المستخدم المتكررة. |
| `src/lib/i18n/LocaleContext.tsx` | 55 | `LocaleProvider`, `useLocale` — تبديل اللغة والاتجاه (`ar/rtl` ↔ `en/ltr`) بسلاسة. |
| `src/lib/i18n/error-messages.ts` | 77 | `localizeApiError` — ترجمة أكواد الأخطاء التقنية إلى رسائل مفهومة ولطيفة للمستخدم. |

---

### ح) طبقة الـ API Routes (`src/app/api/`) — 26 مساراً
| المسار | الدوال | المسؤولية |
|---|---|---|
| `/api/chat` | `POST` | استلام رسالة المستخدم/الصورة، فرض حصة الزائر، تشغيل `runNutritionOrchestrator`، حفظ المحادثة والرد. |
| `/api/conversations` & `/[id]` | `GET`, `DELETE` | عرض قائمة المحادثات (Cursor pagination)، فتح رسائل محادثة محددة (بالتحقق من الملكية IDOR)، وحذف محادثة. |
| `/api/meals` & `/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | تسجيل وجبة جديدة (مع إعادة حساب حتمية للسعرات لمنع التزوير)، تعديلها، حذفها، وتحديث الشعلة والكاش. |
| `/api/usual-meals` | `GET`, `POST`, `PATCH`, `DELETE` | إدارة أكلات المستخدم المعتادة. |
| `/api/activities` | `GET`, `POST`, `DELETE` | تسجيل نشاط/حركة يومية، حساب الشعلة الـ 5 ركائز، السلسلة، التحديات، الإنجازات، وتحليلات الشهر (`monthlyNutrition`). |
| `/api/dashboard` | `GET` | تجميع بيانات الشريط الجانبي (ملخص اليوم، الماكروز، الشعلة الـ 5 ركائز، الوجبات، نصيحة التوازن، والترحيب الاستباقي) بطلب واحد سريع. |
| `/api/profile` | `GET`, `PUT`, `DELETE` | قراءة وتحديث الملف الغذائي والرياضي والحالات الطبية وإعادة حساب الأهداف، أو حذف الحساب بالكامل. |
| `/api/foods` | `GET` | البحث في قاعدة الـ 572 طعاماً مع `ETag` و`304 Not Modified`. |
| `/api/sports/recommendations` | `GET` | جلب التوصيات الغذائية والأطعمة المقترحة حسب رياضة المستخدم. |
| `/api/auth/sign-up`, `sign-in`, `sign-out`, `me`, `google`, `google/callback` | `GET`, `POST` | التسجيل، الدخول، تسجيل الخروج، فحص الجلسة، والدخول عبر Google OAuth 2.0. |
| `/api/notifications`, `/preferences`, `/push`, `/dispatch` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | جلب الإشعارات، تعليمها كمقروءة، حفظ الإعدادات، تسجيل/اختبار Push على الهاتف، وتشغيل الـ Cron الذكي. |
| `/api/reports` | `POST` | استلام بلاغات المشاكل وآراء المستخدمين وإرسال تنبيه فوري للأدمن. |
| `/api/admin/overview`, `foods`, `reports`, `errors`, `notifications`, `users-activity` | `GET`, `POST`, `PATCH`, `DELETE` | لوحة تحكم الأدمن المحمية بـ RBAC (نظرة عامة، إدارة الأطعمة، البلاغات، سجل الأخطاء، صحة الإشعارات، ونشاط المستخدمين بدون كشف خصوصياتهم). |
| `/api/health` | `GET` | فحص حي لجاهزية قاعدة البيانات والـ Schema ومفتاح Gemini. |

---

### ط) طبقة الواجهة والصفحات (`src/app/` و `src/components/`)
| الملف | السطور | المسؤولية |
|---|---|---|
| `src/app/layout.tsx` & `globals.css` | 98 / 480 | الهيكل العام، الخطوط المستضافة ذاتياً (`Cairo` + `Plus Jakarta Sans`)، ألوان ميزانك (الأخضر الغابي + البرتقالي الدافئ)، وتثبيت الوضع الفاتح المريح. |
| `src/components/ChatWorkspace.tsx` | 1,489 | شاشة المحادثة الرئيسية: عرض الرسائل ببث متدرج، الميكروفون العربي/الإنجليزي، رفع صور الوجبات، القوائم الجانبية النحيفة للهاتف، وحذف الوجبات بـ Optimistic UI. |
| `src/components/ChatMessageRenderer.tsx` | 224 | عارض Markdown نقي وآمن 100% ضد XSS (عناوين، جداول مقارنة، قوائم، ملاحظات طبية، شارات أرقام). |
| `src/components/NutritionCards.tsx` | 1,027 | بطاقات الشات التفاعلية الـ 9: تأكيد وجبة، تأكيد عدة وجبات، بطاقة `nutrition_brief` البصرية لد. ميزانك، تأكيد خطأ إملائي، تحقيق أكلة غير معروفة، أكلتي المعتادة، حرق نشاط، وملخص اليوم. |
| `src/components/NutritionPanel.tsx` | 619 | الشريط الجانبي لملخص اليوم: حلقة الـ 5 ركائز المتحركة (0/5 ← 5/5)، كروت السعرات/البروتين/الكارب/الدهون، وركيزة الحركة بـ 4 خيارات قابلة للضغط الفوري (Optimistic UI). |
| `src/components/ChatSidebar.tsx` | 316 | الشريط الجانبي للمحادثات السابقة وقائمة الإعدادات الموحدة. |
| `src/components/ActivityFlameWidget.tsx` | 357 | أداة الشعلة اليومية وإحصائيات الحلقات. |
| `src/components/NotificationBell.tsx` | 273 | جرس الإشعارات في الشريط العلوي وقائمة الإشعارات المقروءة وغير المقروءة. |
| `src/components/NotificationPreferencesCard.tsx` | 634 | بطاقة إعدادات الإشعارات، زر تفعيل إشعارات الجهاز (Push)، وزر الإشعار التجريبي. |
| `src/components/PushOptInBanner.tsx` | 143 | شريط لطيف يقترح على المستخدم تفعيل إشعارات الهاتف. |
| `src/components/ReportIssueModal.tsx` | 476 | نافذة التبليغ عن مشكلة أو إرسال رأي/ملاحظة. |
| `src/components/MizanLogo.tsx` & `SplashScreen.tsx` | 23 / 54 | شعار ميزانك الشفاف وشاشة الترحيب الافتتاحية (~3.2 ثانية). |
| `src/app/profile/page.tsx` | 982 | صفحة الملف الغذائي والرياضي، الحالات الطبية، مقارنة الطبيعي مقابل الهدف (`+/-`)، وإعدادات الإشعارات. |
| `src/app/activity/page.tsx` | 976 | استوديو التحليلات الشهرية («الشهري»): نسبة الالتزام، الرسم البياني التفاعلي (SVG)، التحديات، والإنجازات. |
| `src/app/admin/page.tsx` | 1,251 | لوحة تحكم الأدمن الكاملة (نظرة عامة، الأطعمة، البلاغات والتقييمات، نشاط المستخدمين، الإشعارات، والأخطاء). |
| `src/app/foods/page.tsx`, `about/page.tsx`, `sign-in/page.tsx`, `sign-up/page.tsx` | 161–250 | مستكشف الأطعمة، صفحة عن ميزانك، وصفحات الدخول والتسجيل. |

---

## 4. خريطة الإصلاح السريع: «لو صار Bug، أي ملف وFunction أفتح فوراً؟»

| لو ظهرت هذه المشكلة... | افتح هذا الملف الواحد فقط | الـ Function المسؤولة |
|---|---|---|
| خطأ في حساب السعرات أو الماكروز أو خطة الحركة | `src/lib/nutrition/calculator.ts` | `calculateDailyTargets` / `calculateGoalComparison` |
| البحث عن طعام أو التصحيح الإملائي ما لقط أكلة | `src/lib/nutrition/food-engine.ts` أو `src/lib/ai/intent-router.ts` | `searchFoodsWithResolution` / `suggestDishFromTypoLexicon` |
| د. ميزانك ما فهم لهجة / سؤال مرض / وصفة / اسم المستخدم | `src/lib/ai/intent-router.ts` ثم `src/lib/ai/orchestrator.ts` | `detectUserWellnessAndMood` / `evaluateRecipeAndPairingContext` / `extractPreferredFirstName` |
| خطأ في حساب مكونات وصفة أو غرامات منقوشة/كفتة | `src/lib/nutrition/ingredient-engine.ts` | `calculateRecipeNutrition` / `normalizeIngredientGrams` |
| مشكلة في عرض جدول أو كرت داخل رسالة الشات | `src/components/ChatMessageRenderer.tsx` أو `src/components/NutritionCards.tsx` | `ChatMessageRenderer` / `NutritionCard` |
| مشكلة في تكرار الكلام من الميكروفون | `src/lib/voice/speech-merge.ts` | `mergeSpeechResults` |
| مشكلة في حلقة `0/5` أو تسجيل حركة يومية | `src/lib/activity/activity-engine.ts` أو `src/components/NutritionPanel.tsx` | `evaluateDailyFlameRings` / `NutritionPanel` |
| إشعار ما وصل للهاتف أو توقيته خطأ | `src/lib/notifications/notification-engine.ts` أو `web-push.ts` | `evaluateSmartNotifications` / `sendWebPushNotification` |
| مشكلة تسجيل دخول أو Google OAuth أو CSRF | `src/lib/auth/session.ts` أو `src/lib/security/csrf.ts` | `createSession` / `verifySameOrigin` |
| بطء أو خطأ في حفظ/حذف وجبة | `src/app/api/meals/route.ts` أو `src/app/api/meals/[id]/route.ts` | `POST` / `PATCH` / `DELETE` |

---

## 5. خريطة التحسين المستقبلية للمودولاريتي (Optional Refactoring Roadmap)

بصفتي المهندس المعماري للمشروع، هذه هي الـ **7 ملفات الوحيدة التي تتجاوز 900 سطر** والتي يمكننا تقسيمها لاحقاً خطوة بخطوة (بدون أي تغيير على سلوك الموقع ومع بقاء الـ 312 اختباراً خضراء) لجعل كل ملف في المشروع أصغر من ~350 سطر:

1. `src/lib/nutrition/ingredient-engine.ts` (1,783 سطراً) ← فصل البيانات الثابتة (`ingredient-catalog.ts` + `food-knowledge-graph.ts`) عن محرك الحساب (`ingredient-calculator.ts`).
2. `src/lib/ai/orchestrator.ts` (1,663 سطراً) ← فصله إلى: `prompt-builder.ts`، `card-schemas.ts`، `confirmation-handler.ts`، و`orchestrator.ts`.
3. `src/components/ChatWorkspace.tsx` (1,489 سطراً) ← استخراج: `hooks/useVoiceRecorder.ts`، `ChatHeader.tsx`، `ChatComposer.tsx`، و`ChatWelcomeState.tsx`.
4. `src/app/admin/page.tsx` (1,251 سطراً) ← فصل كل تبويب في ملف مستقل تحت `src/components/admin/` (`OverviewTab`, `FoodsTab`, `ReportsTab`, `UsersActivityTab`, `NotificationsTab`).
5. `src/lib/notifications/notification-engine.ts` (1,194) و`notification-store.ts` (1,010) ← فصل `proactive-checkin.ts` و`push-delivery.ts`.
6. `src/components/NutritionCards.tsx` (1,027 سطراً) ← فصل كل نوع بطاقة تحت `src/components/cards/` (`MealConfirmationCard`, `NutritionBriefCard`, `MultiMealCard`, إلخ).
7. `src/app/profile/page.tsx` (982) و`src/app/activity/page.tsx` (976) ← استخراج الأقسام الداخلية كمكونات مستقلة.

---

## 6. دليل الـ Tech Lead العملي للعمل على ميزانك

### 1) كيف تقرأ أي Error خلال 10 ثوانٍ؟
- افتح **DevTools** في المتصفح (`F12`) ← تبويب **Network** (شوف أي طلب لونه أحمر، مثلاً `POST /api/chat` بحالة `500` أو `403` أو `400`، وافتح **Response**) + تبويب **Console** (اقرأ أول سطر فيه اسم الملف ورقم السطر).
- أو افتح لوحة الأدمن `/admin` ← تبويب **الأخطاء**؛ ستجد كل أخطاء المستخدمين مسجّلة برمز الخطأ والملف والوقت.

### 2) كيف تطلب أي ميزة جديدة بأسلوب الشركات (3 مراحل منفصلة)؟
1. **المرحلة 1 (Data & Logic):** «أضف الـ Function في `src/lib/...` واكتب لها Unit Test في Vitest».
2. **المرحلة 2 (API):** «اربطها بـ API route في `src/app/api/...` مع Zod وCSRF واختبرها بـ Happy + Unhappy Path».
3. **المرحلة 3 (UI):** «اربط الواجهة بالـ API مع Loading Skeleton وError State وOptimistic UI».

### 3) أوامر التحقق قبل أي نشر (تعمل من داخل `mizan-ai-2.0\mizan-ai-2.0`)
```powershell
npx tsc --noEmit          # 1. فحص TypeScript Strict Mode (0 أخطاء)
npm run lint              # 2. فحص ESLint
npm run test              # 3. تشغيل الـ 312 اختباراً تلقائياً (Happy + Unhappy Paths)
npx drizzle-kit check     # 4. التأكد من سلامة Schema قاعدة البيانات
npm run build             # 5. بناء الإنتاج الكامل (43/43 مسار)
```

### 4) قائمة مراجعة الكود كـ Tech Lead (5 أسئلة قبل قبول أي تعديل)
1. هل هناك أي `: any` أو `as any`؟ *(يجب أن يكون صفر)*
2. هل فحص الكود ماذا يحدث لو رجعت البيانات فاضية (`null` / `[]`) أو فشل الاتصال؟
3. هل للزر حالة `loading` (تمنع الضغط المزدوج Double-Click) وحالة `error` واضحة للمستخدم؟
4. هل كل تعديل (POST/PUT/PATCH/DELETE) محمي بـ `verifySameOrigin` + `getCurrentUser` + `Zod` + `Rate Limit`؟
5. هل تم اختبار المسار الطبيعي (Happy Path) والمسار الخطأ (Unhappy Path: حقل فارغ، رقم سالب، نص طويل، ضغط مزدوج)؟

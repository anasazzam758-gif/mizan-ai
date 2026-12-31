import { normalizeArabicText, damerauLevenshtein } from "@/lib/nutrition/food-engine";

/**
 * Explicit Multi-Intent Classification for Mizan AI 2.0:
 * (a) log_meal         — Logging a meal / reporting eaten or drunk food
 * (b) nutrition_qa     — General scientific nutrition Q&A & calculations
 * (c) meal_plan        — Requesting a custom daily or weekly meal plan
 * (d) health_condition — Reporting a medical/health condition or allergy
 * (e) invalid_or_typo  — Gibberish, unrecognizable input, or misspelled food
 */
export type MessageIntent =
  | "log_meal"
  | "nutrition_qa"
  | "meal_plan"
  | "health_condition"
  | "invalid_or_typo";

export type HealthConditionCode =
  | "diabetes"
  | "hypertension"
  | "celiac_gluten"
  | "kidney"
  | "heart_cardiovascular"
  | "pregnancy"
  | "eating_disorder"
  | "cholesterol"
  | "food_allergy_lactose";

export interface DetectedHealthCondition {
  code: HealthConditionCode;
  labelAr: string;
  labelEn: string;
  severity: "moderate" | "severe";
  clinicalGuidanceAr: string;
  clinicalGuidanceEn: string;
  requiresPhysicianConsult: boolean;
}

export interface MealPlanQuestionnaireState {
  isMealPlanRequest: boolean;
  hasProteinPreference: boolean;
  hasBudgetInfo: boolean;
  hasHealthOrAllergyInfo: boolean;
  hasMealFrequencyOrFlexibility: boolean;
  missingFields: Array<
    "protein_preference" | "budget_affordability" | "health_and_allergies" | "weekly_flexibility"
  >;
  budgetSensitivityDetected: boolean;
  readyToGeneratePlan: boolean;
}

export interface TypoSuggestionFallback {
  canonicalAr: string;
  canonicalEn: string;
  score: number;
}

export const GIBBERISH_RECOVERY_AR =
  "شكلك غلطت بالكتابة أو ما فهمت عليك تماماً، ممكن تعيد كتابة اسم الأكلة أو تكتب 1، 2، 3 باللي بدك إياه؟\n1️⃣ تسجيل وجبة وحساب سعراتها\n2️⃣ سؤال غذائي عام (حساب البروتين، الكارب، الدهون، أو السعرات)\n3️⃣ بناء خطة وجبات مخصّصة حسب هدفك، صحتك، وميزانيتك";

export const GIBBERISH_RECOVERY_EN =
  "It looks like there was a typo or I didn't quite understand that. Could you retype the food name or reply with 1, 2, or 3 for what you need?\n1️⃣ Log a meal and calculate calories & macros\n2️⃣ Ask a general nutrition question (protein, carbs, fats, TDEE)\n3️⃣ Build a personalized meal plan tailored to your goal, health, and budget";

/**
 * Curated regional & everyday dish lexicon used as a fast typo-recovery safety net
 * for severe Arabic misspellings (e.g. "مقبول" / "مقمق" -> "مقلوبة", "بلقاوة" -> "بقلاوة")
 * whenever exact DB search has no direct match.
 */
const COMMON_DISH_TYPO_LEXICON: Array<{
  canonicalAr: string;
  canonicalEn: string;
  validSpellings: string[];
  typoVariants: string[];
}> = [
  {
    canonicalAr: "مقلوبة",
    canonicalEn: "Maqluba",
    validSpellings: ["مقلوبة", "مقلوبه", "maqluba", "maklouba", "makluba", "magluba"],
    typoVariants: ["مقبول", "مقمق", "مقلوب", "مقلبا", "مقبولة", "ماقلوبة"],
  },
  {
    canonicalAr: "بقلاوة",
    canonicalEn: "Baklava",
    validSpellings: ["بقلاوة", "بقلاوه", "baklava", "baqlawa"],
    typoVariants: ["بلقاوة", "بلقاوه", "بقلوة", "بقلوه", "بقلبوة"],
  },
  {
    canonicalAr: "منقوشة زعتر",
    canonicalEn: "Zaatar Manoushe",
    validSpellings: ["منقوشة", "منقوشه", "مناقيش", "manoushe", "manousheh", "manaeesh"],
    typoVariants: ["منقوش", "منؤوشة", "منئوشة", "مانغوش", "مقنوشة", "mankoushe"],
  },
  {
    canonicalAr: "شاورما",
    canonicalEn: "Shawarma",
    validSpellings: ["شاورما", "شاورمة", "شاورمه", "shawarma", "shawerma"],
    typoVariants: ["شاورم", "شورما", "شوارما", "شاروما", "chawarma"],
  },
  {
    canonicalAr: "فلافل",
    canonicalEn: "Falafel",
    validSpellings: ["فلافل", "falafel", "felafel"],
    typoVariants: ["فلافيل", "فلافر", "فلافلة", "flafel"],
  },
  {
    canonicalAr: "ملوخية",
    canonicalEn: "Molokhia",
    validSpellings: ["ملوخية", "ملوخيه", "molokhia", "mulukhiyah", "mloukhieh"],
    typoVariants: ["ملخية", "ملوخيا", "مخلية"],
  },
  {
    canonicalAr: "مجدرة",
    canonicalEn: "Mujadara",
    validSpellings: ["مجدرة", "مجدره", "مدردرة", "mujadara", "mjaddara", "moujadara"],
    typoVariants: ["مجدرا", "مجدر", "مجدرةة"],
  },
  {
    canonicalAr: "مسخن",
    canonicalEn: "Musakhan",
    validSpellings: ["مسخن", "مسخّن", "musakhan", "msakhan"],
    typoVariants: ["مساخن", "مسخنة"],
  },
  {
    canonicalAr: "كشري",
    canonicalEn: "Koshary",
    validSpellings: ["كشري", "كشرى", "koshary", "koshari", "kushari"],
    typoVariants: ["كوشري", "كشاري"],
  },
  {
    canonicalAr: "منسف",
    canonicalEn: "Mansaf",
    validSpellings: ["منسف", "mansaf"],
    typoVariants: ["منساف", "مناسف"],
  },
  {
    canonicalAr: "كبسة",
    canonicalEn: "Kabsa",
    validSpellings: ["كبسة", "كبسه", "kabsa", "kabsah"],
    typoVariants: ["كابسة", "كابسه", "كبس"],
  },
  {
    canonicalAr: "برياني",
    canonicalEn: "Biryani",
    validSpellings: ["برياني", "biryani", "biriyani"],
    typoVariants: ["بيرياني", "بريني", "بريان", "briyani"],
  },
  {
    canonicalAr: "تبولة",
    canonicalEn: "Tabbouleh",
    validSpellings: ["تبولة", "تبوله", "tabbouleh", "tabouleh", "tabouli"],
    typoVariants: ["تبولا", "تبول"],
  },
  {
    canonicalAr: "فتوش",
    canonicalEn: "Fattoush",
    validSpellings: ["فتوش", "fattoush"],
    typoVariants: ["فاتوش", "فطوش", "fatoush"],
  },
  {
    canonicalAr: "كنافة",
    canonicalEn: "Kunafa",
    validSpellings: ["كنافة", "كنافه", "kunafa", "knafeh", "knefeh"],
    typoVariants: ["كنافا", "كنفة", "kanafeh"],
  },
  {
    canonicalAr: "مفتول",
    canonicalEn: "Maftoul",
    validSpellings: ["مفتول", "maftoul", "maftool"],
    typoVariants: ["مفتوله", "مفتل"],
  },
  {
    canonicalAr: "كفتة",
    canonicalEn: "Kafta / Kofta",
    validSpellings: ["كفتة", "كفته", "kafta", "kofta"],
    typoVariants: ["كفتا", "كفت", "kufta"],
  },
  {
    canonicalAr: "حمص بالطحينة",
    canonicalEn: "Hummus",
    validSpellings: ["حمص", "hummus", "hommos"],
    typoVariants: ["حموص", "حومص", "houmous"],
  },
  {
    canonicalAr: "صدر دجاج مشوي",
    canonicalEn: "Grilled Chicken Breast",
    validSpellings: ["دجاج", "جاج", "فراخ", "فروج", "chicken"],
    typoVariants: ["chiken", "chikin", "chickn", "chikken"],
  },
];

/**
 * Checks whether a misspelled token matches a known regional/everyday dish
 * (handles severe typos like "مقبول" / "مقمق" -> "مقلوبة" or "chikin" -> "Chicken").
 * Returns null if the token is already a valid canonical/dialect spelling or has no close match.
 */
export function suggestDishFromTypoLexicon(rawMessage: string): TypoSuggestionFallback | null {
  const clean = rawMessage.trim();
  if (!clean || clean.length > 90) return null;

  const normMsg = normalizeArabicText(clean.toLowerCase());
  const tokens = normMsg
    .replace(/[0-9.,?!؟،:;()[\]{}"'/\\+=-]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^ال(?=\S{3,})/, "").trim())
    .filter((t) => t.length >= 3);

  if (tokens.length === 0) return null;

  // Ignore common Arabic (MSA + Levantine + Egyptian) & English filler tokens
  const fillers = new Set([
    "اكلت", "كلت", "تناولت", "شربت", "فطرت", "تغديت", "اتغديت", "تعشيت", "اتعشيت", "احسبلي", "احسب", "سعرات",
    "قديش", "كم", "اليوم", "النهارده", "النهاردة", "وجبه", "صحن", "طبق", "غرام", "جرام", "بدي", "عايز", "عاوز",
    "اريد", "انا", "صباح", "الخير", "مساء", "سلام", "مرحبا",
    "ate", "eat", "had", "for", "calories", "how", "many", "much", "today", "meal", "food", "please", "want",
  ]);
  const candidateTokens = tokens.filter((t) => !fillers.has(t));
  if (candidateTokens.length === 0) return null;

  // If any token is ALREADY a valid spelling (MSA or regional dialect), never flag it as a typo!
  for (const entry of COMMON_DISH_TYPO_LEXICON) {
    for (const valid of entry.validSpellings) {
      const normValid = /[\u0600-\u06FF]/.test(valid)
        ? normalizeArabicText(valid)
        : valid.toLowerCase();
      for (const tok of candidateTokens) {
        if (tok === normValid) return null;
      }
    }
  }

  let best: TypoSuggestionFallback | null = null;

  for (const tok of candidateTokens) {
    const tokIsArabic = /[\u0600-\u06FF]/.test(tok);
    for (const entry of COMMON_DISH_TYPO_LEXICON) {
      // 1. Direct known typo variant (e.g., "مقبول", "مقمق", "بلقاوة", "chiken")
      for (const typo of entry.typoVariants) {
        const varIsArabic = /[\u0600-\u06FF]/.test(typo);
        if (tokIsArabic !== varIsArabic) continue;
        const normTypo = tokIsArabic ? normalizeArabicText(typo) : typo.toLowerCase();
        if (tok === normTypo) {
          return {
            canonicalAr: entry.canonicalAr,
            canonicalEn: entry.canonicalEn,
            score: 0.92,
          };
        }
      }

      // 2. Edit-distance recovery against valid canonical spellings (strict threshold to prevent false matches on non-food words)
      for (const valid of entry.validSpellings) {
        const varIsArabic = /[\u0600-\u06FF]/.test(valid);
        if (tokIsArabic !== varIsArabic) continue;
        const normVar = tokIsArabic ? normalizeArabicText(valid) : valid.toLowerCase();

        const maxLen = Math.max(tok.length, normVar.length);
        if (maxLen < 5 || Math.abs(tok.length - normVar.length) > 1) continue;

        const dist = damerauLevenshtein(tok, normVar);
        const maxAllowed = maxLen <= 5 ? 1 : 2;
        if (dist <= maxAllowed && tok[0] === normVar[0]) {
          const score = Math.round((1 - dist / maxLen) * 1000) / 1000;
          if (score >= 0.72 && (!best || score > best.score)) {
            best = {
              canonicalAr: entry.canonicalAr,
              canonicalEn: entry.canonicalEn,
              score,
            };
          }
        }
      }
    }
  }

  return best;
}

const VALID_SHORT_CONVERSATIONAL_RE =
  /^(1|2|3|نعم|اي|ايه|آه|اه|لا|لأ|تمام|اوكي|أوكي|ماشي|حاضر|شكراً|شكرا|يسلمو|هلا|أهلاً|اهلا|مرحبا|مرحباً|السلام\s*عليكم|صباح\s*الخير|مساء\s*الخير|سلام|كيفك|شو\s*الأخبار|hi|hello|hey|yes|no|ok|okay|thanks|thank\s*you|done|sure|cancel|skip)$/i;

const KNOWN_SHORT_FOOD_RE =
  /^(رز|بيض|موز|تين|توت|لبن|جبن|خبز|لحم|سمك|فول|عدس|حمص|عسل|تمر|لوز|جوز|زيت|شاي|ماء|مي|مياه|تفاح|بطاطا|دجاج|جاج|فراخ|تونة|شوفان|قهوة|حليب|عصير|كولا|زعتر|لبنة|معمول|سلطة|rice|egg|eggs|milk|oats|tuna|fish|meat|beef|bread|apple|dates|water|tea|salad|pizza|pasta|steak|sushi)$/i;

const ARABIC_VOWEL_OR_COMMON_RE = /[اأإآوىيوهعحملنرسقبتكدفشجطصضظذز]/;
const ENGLISH_VOWEL_RE = /[aeiouy]/i;

const NUTRITION_OR_COACH_SIGNAL_RE =
  /(سعر|كالور|بروتين|كارب|كربوهيدرات|دهون|ألياف|فايبر|وجب|أكل|اكل|طعام|طبق|طبقات|أطباق|اطباق|وصفة|وصفات|طبخ|أطبخ|اطبخ|فطور|غداء|عشاء|سناك|دايت|رجيم|وزن|طول|عمر|نحف|تخسيس|عضل|تضخيم|جدول|نظام|خطة|خطه|ميزاني|اقتصادي|مصاري|فلوس|بالبيت|بالثلاجة|ما\s*فيني|فيني\s*آكل|حساس|سكري|ضغط|كلى|سيلياك|غلوتين|جلوتين|كوليسترول|حامل|نباتي|مرضان|مريض|تعبان|سخونة|رشح|زكام|معدتي|غثيان|شهية|ما\s*قادر\s*آكل|ما\s*قادر\s*اكل|خبصت|استسلم|زهقت|اسمي|ناديني|دجاج|لحم|سمك|بيض|تونة|عدس|فول|شوفان|كوسا|كوسة|كوستين|مشي|ركض|جيم|تمرين|حرق|حركة|ماء|شرب|نوم|منقوش|مقلوب|شاورم|فلافل|حمص|تبول|فتوش|كناف|بقلاو|رز|خبز|سلطة|قهوة|حليب|لبنة|عصير|بكرا|اليوم|احسب|كم|قديش|شو|كيف|ليش|بدي|أريد|اريد|ساعدني|اقترح|بتنصحني|منيحة|مناسبة|calor|kcal|protein|carb|fat|fiber|meal|dish|dishes|recipe|cook|pantry|fridge|food|eat|ate|drank|drink|breakfast|lunch|dinner|snack|diet|plan|budget|money|cheap|afford|weight|lose|gain|muscle|tdee|bmr|bmi|diabet|hypertension|blood\s*pressure|celiac|gluten|kidney|renal|allerg|lactose|cholesterol|pregnan|sick|ill|fever|flu|nausea|stomach|appetite|overate|messed\s*up|give\s*up|my\s*name\s*is|call\s*me|walk|run|gym|workout|burn|water|hydrat|tomorrow|today|suggest|pair|calculate|how|what|why|help)/i;

/**
 * Detects pure gibberish, keyboard smashes, repeated junk characters, or
 * completely unrecognizable short/random strings so the AI NEVER hallucinates
 * calories or forces a nonsensical guess.
 */
export function isGibberishOrUnrecognizable(rawMessage: string): boolean {
  const text = rawMessage.trim();
  if (!text) return true;

  // Never flag standard greetings, confirmations, menu numbers (1/2/3), or short foods
  if (VALID_SHORT_CONVERSATIONAL_RE.test(text)) return false;
  if (KNOWN_SHORT_FOOD_RE.test(normalizeArabicText(text.toLowerCase()))) return false;

  // Never flag messages with genuine nutrition/health/coaching signals
  if (NUTRITION_OR_COACH_SIGNAL_RE.test(text)) return false;

  // Strip emojis, punctuation, and whitespace to examine actual letters/digits
  const stripped = text.replace(/[\s.,?!؟،:;()[\]{}"'«»\-_+*=~`@#$%^&|\\/<>]+/g, "");
  if (!stripped) return true;

  // Pure numbers or symbols (e.g. "99999", "???", "---", "44")
  if (/^[0-9٠-٩]+$/.test(stripped)) return true;

  // Single character or 2-char random letters not in valid list
  if (stripped.length <= 2) return true;

  // Repeated single character spam (e.g. "اااااا", "hhhhhh", "kkkkkk", "ههههههه")
  if (/^(.)\1{2,}$/u.test(stripped)) return true;

  // Low unique character ratio on a single long token (e.g. "لالالالالا", "ababababab", "ضصضصضص")
  const words = text
    .replace(/[.,?!؟،:;()[\]{}"'/\\+=-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length <= 2) {
    const joined = words.join("").toLowerCase();
    const uniqueChars = new Set(joined.split("")).size;
    if (joined.length >= 6 && uniqueChars <= 2) return true;

    // Keyboard smash patterns (English QWERTY & Arabic keyboard rows)
    const keyboardSmashRe =
      /(asdf|qwer|zxcv|hjkl|yuio|fghj|dfgh|cvbn|jkli|ضصثق|شسيب|ئءؤر|ثقفغ|سيبل|ءؤرلا)/i;
    if (keyboardSmashRe.test(joined)) return true;

    // Pure Latin token with >= 5 chars and ZERO vowels (e.g. "xkcdzq", "bcdfgh", "mnbvcx")
    if (/^[a-z]{5,}$/i.test(joined) && !ENGLISH_VOWEL_RE.test(joined)) return true;

    // Pure Latin nonsense with 4+ consecutive consonants (e.g. "zxqwrty", "kjhdfg")
    if (/^[a-z]{4,}$/i.test(joined) && /[bcdfghjklmnpqrstvwxz]{5,}/i.test(joined)) {
      return true;
    }

    // Pure Arabic nonsense with no recognizable word structure and repeated odd consonants
    if (
      /^[\u0600-\u06FF]+$/.test(joined) &&
      !ARABIC_VOWEL_OR_COMMON_RE.test(joined)
    ) {
      return true;
    }

    // Mixed random letters + digits token with no units (e.g., "a8s7d6f5", "x9z2k")
    if (/^(?=.*[a-z])(?=.*\d)[a-z0-9]{5,}$/i.test(joined) && !/^\d+(g|gr|gm|kg|ml|kcal)$/i.test(joined)) {
      return true;
    }
  }

  return false;
}

/**
 * Medically-aware health condition detection across MSA, Levantine, Egyptian Arabic, and English.
 * NEVER diagnoses or prescribes medication; strictly adapts nutrition guidance safely and flags
 * severe conditions for physician / clinical dietitian supervision.
 */
const HEALTH_CONDITION_RULES: Array<{
  code: HealthConditionCode;
  pattern: RegExp;
  labelAr: string;
  labelEn: string;
  severity: "moderate" | "severe";
  clinicalGuidanceAr: string;
  clinicalGuidanceEn: string;
}> = [
  {
    code: "diabetes",
    pattern:
      /(سكري|السكري|مرض\s*السكر|عندي\s*سكر|مقاومة\s*أنسولين|مقاومة\s*انسولين|ما\s*قبل\s*السكري|diabet\w*|prediabet\w*|insulin\s*resistance|blood\s*sugar|type\s*[12]\s*diabetes|a1c)/i,
    labelAr: "السكري / تنظيم سكر الدم",
    labelEn: "Diabetes / Blood Sugar Management",
    severity: "severe",
    clinicalGuidanceAr:
      "اختر كربوهيدرات معقدة منخفضة المؤشر الجلايسيمي (عدس، حمص، شوفان، خبز حبوب كاملة)، ادمج الكارب دائماً مع بروتين وألياف لإبطاء امتصاص السكر، تجنب العصائر والمشروبات السكرية، ووزّع الوجبات بانتظام. يُمنع تعديل جرعات الأنسولين أو أدوية السكري بدون طبيب.",
    clinicalGuidanceEn:
      "Prioritize low-glycemic complex carbs (lentils, chickpeas, oats, whole grains), always pair carbs with protein and fiber, avoid sugary drinks/juices, and space meals evenly. Never adjust insulin or diabetes medication without a physician.",
  },
  {
    code: "hypertension",
    pattern:
      /(ضغط\s*(?:(?:ال)?دم\s*)?(?:مرتفع|عالي)|ارتفاع\s*(?:ضغط\s*(?:ال)?دم|الضغط)|عندي\s*(?:ال)?ضغط|مريض\s*ضغط|hypertension|high\s*blood\s*pressure|\bbp\s*is\s*high\b)/i,
    labelAr: "ارتفاع ضغط الدم",
    labelEn: "Hypertension (High Blood Pressure)",
    severity: "moderate",
    clinicalGuidanceAr:
      "طبّق مبادئ حمية DASH: خفّف الصوديوم/الملح (<2000 ملغ/يوم)، قلل المخللات والأجبان المالحة واللحوم المصنّعة والمعلبات المالحة (اغسل التونة أو الفول المعلب)، وأكثر من الخضار الورقية والبقوليات الغنية بالبوتاسيوم والمغنيسيوم.",
    clinicalGuidanceEn:
      "Follow DASH principles: limit sodium (<2,000 mg/day), minimize pickles, salty cheeses, processed meats, and high-sodium canned items (rinse canned beans/tuna), and emphasize potassium- and magnesium-rich vegetables and legumes.",
  },
  {
    code: "celiac_gluten",
    pattern:
      /(سيلياك|السيلياك|حساسية\s*(?:ال)?(?:قمح|جلوتين|غلوتين)|بدون\s*(?:جلوتين|غلوتين)|خالي\s*من\s*(?:الجلوتين|الغلوتين)|celiac|coeliac|gluten[\s-]*(?:free|intoleran\w*|allerg\w*)|wheat\s*allerg)/i,
    labelAr: "السيلياك / حساسية الغلوتين",
    labelEn: "Celiac Disease / Gluten Intolerance",
    severity: "moderate",
    clinicalGuidanceAr:
      "تجنّب القمح والشعير والبرغل والفريكة والمناقيش والخبز العادي والسميد تماماً. اعتمد على مصادر كارب طبيعية خالية من الغلوتين: الأرز، البطاطا، الذرة، الكينوا، العدس، الحمص، والخبز الخالي من الغلوتين المعتمد.",
    clinicalGuidanceEn:
      "Strictly exclude wheat, barley, rye, bulgur, freekeh, semolina, and regular bread/manoushe. Use naturally gluten-free carbs: rice, potatoes, corn, quinoa, lentils, chickpeas, and certified gluten-free oats/bread.",
  },
  {
    code: "kidney",
    pattern:
      /(كلى|الكلى|قصور\s*كلوي|فشل\s*كلوي|مرض\s*(?:في\s*)?الكلى|غسيل\s*كلى|حصى\s*كلى|أملاح\s*الكلى|kidney\s*(?:disease|failure|issue|problem|stone)|renal|ckd|dialysis)/i,
    labelAr: "حالة صحية في الكلى",
    labelEn: "Kidney / Renal Condition",
    severity: "severe",
    clinicalGuidanceAr:
      "حالة حساسة جداً تتطلب إشراف طبيب الكلى وأخصائي تغذية سريري قبل أي خطة بروتين عالية! تجنب الحميات عالية البروتين والمكملات، راقب الصوديوم والبوتاسيوم والفوسفور حسب تحاليلك الطبية.",
    clinicalGuidanceEn:
      "Clinically sensitive condition requiring supervision by a nephrologist and renal dietitian before setting protein targets! Avoid high-protein diets or supplements, and tailor sodium, potassium, and phosphorus strictly to lab results.",
  },
  {
    code: "heart_cardiovascular",
    pattern:
      /(مرض\s*(?:في\s*)?القلب|أمراض\s*القلب|شرايين|جلطة|ألم\s*في\s*الصدر|قلب\s*وضعف|heart\s*(?:disease|failure|attack|condition)|cardiovascular|coronary)/i,
    labelAr: "صحة القلب والشرايين",
    labelEn: "Cardiovascular / Heart Condition",
    severity: "severe",
    clinicalGuidanceAr:
      "ركّز على الدهون الصحية غير المشبعة (زيت الزيتون، الأسماك، المكسرات النيئة باعتدال) والألياف القابلة للذوبان (شوفان، عدس)، وقلل الدهون المشبعة والمقالي والملح، مع ضرورة المتابعة مع طبيب القلب قبل أي مجهود بدني مكثف.",
    clinicalGuidanceEn:
      "Emphasize heart-healthy unsaturated fats (olive oil, fish, modest raw nuts) and soluble fiber (oats, lentils), limit saturated/fried fats and sodium, and consult your cardiologist before intense exercise.",
  },
  {
    code: "pregnancy",
    pattern:
      /(حامل|الحمل|مرضع|رضاعة\s*طبيعية|pregnan\w*|breastfeeding|lactating)/i,
    labelAr: "الحمل / الرضاعة",
    labelEn: "Pregnancy / Breastfeeding",
    severity: "severe",
    clinicalGuidanceAr:
      "يُمنع اتباع حميات عجز سعرات قاسية أثناء الحمل أو الرضاعة. ركّزي على التغذية الغنية بالبروتين والحديد والكالسيوم والفولات واستشيري طبيبك لتحديد الاحتياج الدقيق.",
    clinicalGuidanceEn:
      "Avoid calorie-deficit dieting during pregnancy or lactation. Focus on nutrient-dense protein, iron, calcium, and folate, and confirm personalized targets with your OB-GYN.",
  },
  {
    code: "eating_disorder",
    pattern:
      /(فقدان\s*الشهية\s*العصبي|شره\s*مرضي|تجويع\s*نفسي|anorexia|bulimia|binge\s*eating\s*disorder|eating\s*disorder)/i,
    labelAr: "اضطراب أكل / علاقة حساسة مع الطعام",
    labelEn: "Eating Disorder Support Boundary",
    severity: "severe",
    clinicalGuidanceAr:
      "نقدّم دعماً لطيفاً غير مقيّد، ونوصي بشدة بالتواصل مع طبيب أو مختص تغذية علاجية. يُمنع تقديم خطط تقييد سعرات صارمة.",
    clinicalGuidanceEn:
      "Provide gentle, non-restrictive support and strongly encourage working with a licensed physician or eating-disorder specialist. Never provide restrictive calorie-cutting plans.",
  },
  {
    code: "cholesterol",
    pattern:
      /(كوليسترول|الكوليسترول|دهون\s*ثلاثية|الدهون\s*الثلاثية|cholesterol|triglycerides|hyperlipidemia)/i,
    labelAr: "ارتفاع الكوليسترول / الدهون الثلاثية",
    labelEn: "High Cholesterol / Triglycerides",
    severity: "moderate",
    clinicalGuidanceAr:
      "أكثر من الألياف القابلة للذوبان (شوفان، عدس، تفاح، بذور كتان) وزيت الزيتون، واستبدل اللحوم الدسمة والسمنة والمقالي بصدور الدجاج والسمك والبقوليات.",
    clinicalGuidanceEn:
      "Increase soluble fiber (oats, lentils, apples, flaxseed) and olive oil; swap fatty meats, ghee, and fried foods for lean poultry, fish, and legumes.",
  },
  {
    code: "food_allergy_lactose",
    pattern:
      /(حساسية\s*(?:حليب|ألبان|لاكتوز|مكسرات|فول\s*سوداني|بيض|سمك|مأكولات\s*بحرية|فراولة)|لاكتوز|lactose\s*intoleran\w*|dairy[\s-]*free|nut\s*allerg\w*|peanut\s*allerg\w*|shellfish\s*allerg\w*|egg\s*allerg\w*)/i,
    labelAr: "حساسية غذائية / عدم تحمّل اللاكتوز",
    labelEn: "Food Allergy / Lactose Intolerance",
    severity: "moderate",
    clinicalGuidanceAr:
      "استبعد المكون المسبب للحساسية بالكامل من كل الاقتراحات والوجبات، وقدّم بدائل آمنة ومتوفرة (مثل حليب خالي من اللاكتوز أو مصادر بروتين بديلة).",
    clinicalGuidanceEn:
      "Strictly exclude the allergen from all meal suggestions and offer safe, practical alternatives (such as lactose-free dairy or alternative protein sources).",
  },
];

export function detectHealthConditions(text: string): DetectedHealthCondition[] {
  const found: DetectedHealthCondition[] = [];
  for (const rule of HEALTH_CONDITION_RULES) {
    if (rule.pattern.test(text)) {
      found.push({
        code: rule.code,
        labelAr: rule.labelAr,
        labelEn: rule.labelEn,
        severity: rule.severity,
        clinicalGuidanceAr: rule.clinicalGuidanceAr,
        clinicalGuidanceEn: rule.clinicalGuidanceEn,
        requiresPhysicianConsult: rule.severity === "severe",
      });
    }
  }
  return found;
}

const MEAL_PLAN_REQUEST_RE =
  /(خطة\s*(?:وجبات|أكل|اكل|غذائية|يومية|أسبوعية|اسبوعية|بكرا|غداً|اليوم)|جدول\s*(?:وجبات|أكل|اكل|غذائي|أسبوعي|اسبوعي|يومي)|نظام\s*(?:غذائي|أكل|اكل|وجبات)|اعمل(?:لي)?\s*(?:جدول|خطة|نظام)|جهّز(?:لي)?\s*(?:خطة|جدول)|ابني(?:لي)?\s*(?:خطة|جدول)|شو\s*(?:أبلش|ابلش|آكل|اكل)\s*(?:اليوم|بكرا)|اقترح(?:لي)?\s*(?:وجبات|خطة|جدول)|meal\s*plan|weekly\s*plan|daily\s*plan|diet\s*plan|eating\s*plan|tomorrow'?s?\s*plan|what\s+should\s+i\s+eat\s+today)/i;

const PROTEIN_PREF_RE =
  /(دجاج|فراخ|فروج|لحم|لحمة|سمك|تونة|تونه|نباتي|بدون\s*لحم|بيض|خليط|كل\s*شي|عادي\s*كلو|بقوليات|عدس|chicken|beef|meat|fish|tuna|vegetarian|vegan|plant[\s-]*based|eggs|mix|everything)/i;

const BUDGET_INFO_RE =
  /(ميزاني|اقتصادي|رخيص|على\s*قد\s*الحال|توفير|غالي|مكلف|قدرة\s*مادية|مرتاح|مفتوحة|متوسطة|عدس|بيض|تونة|فول|budget|afford|cheap|low[\s-]*cost|economical|expensive|moderate\s*budget|flexible\s*budget)/i;

const BUDGET_SENSITIVE_RE =
  /(اقتصادي|رخيص|على\s*قد\s*الحال|ميزانية\s*(?:محدودة|بسيطة|قليلة|صغيرة|ضعيفة)|توفير|ما\s*بقدر\s*يومياً|غالي|مكلف|budget[\s-]*friendly|tight\s*budget|low\s*budget|cheap|afford|economical|student\s*budget)/i;

const HEALTH_ALLERGY_ANSWER_RE =
  /(ما\s*عندي\s*(?:حساسية|أمراض|مشاكل)|لا\s*يوجد\s*(?:حساسية|أمراض)|سليم|صحتي\s*تمام|بدون\s*حساسية|حساسية|سكري|ضغط|كلى|سيلياك|غلوتين|كوليسترول|لاكتوز|no\s*allerg|no\s*medical|healthy|none|diabet|hypertension|celiac|gluten|kidney|lactose)/i;

const FLEXIBILITY_FREQ_RE =
  /(3\s*وجبات|4\s*وجبات|وجبتين|5\s*وجبات|فطور\s*وغداء|يوم\s*(?:مفتوح|راحة|فري|مرن)|cheat\s*day|rest\s*day|flexible|مقلوبة|منسف|كبسة|تقليدي|meals?\s*(?:a|per)\s*day|intermittent|صيام\s*متقطع)/i;

/**
 * Evaluates whether the user is requesting a meal plan (or continuing a meal-plan
 * onboarding flow) and tracks which clarifying questions are still unanswered:
 * 1) Protein preferences (Chicken / Beef / Fish / Vegetarian / Mix)
 * 2) Budget & Affordability (Budget-friendly swaps like lentils, eggs, canned tuna)
 * 3) Allergies, medical conditions & meal frequency
 * 4) Weekly flexibility (rest/cheat day or favorite weekly traditional meal)
 */
export function evaluateMealPlanReadiness(params: {
  userMessage: string;
  historyTexts: string[];
}): MealPlanQuestionnaireState {
  const recentCombined = [...params.historyTexts.slice(-6), params.userMessage].join("\n");
  const isMealPlanRequest =
    MEAL_PLAN_REQUEST_RE.test(params.userMessage) ||
    params.historyTexts.slice(-4).some((t) => MEAL_PLAN_REQUEST_RE.test(t));

  if (!isMealPlanRequest) {
    return {
      isMealPlanRequest: false,
      hasProteinPreference: false,
      hasBudgetInfo: false,
      hasHealthOrAllergyInfo: false,
      hasMealFrequencyOrFlexibility: false,
      missingFields: [],
      budgetSensitivityDetected: false,
      readyToGeneratePlan: false,
    };
  }

  const hasProteinPreference = PROTEIN_PREF_RE.test(recentCombined);
  const hasBudgetInfo = BUDGET_INFO_RE.test(recentCombined);
  const hasHealthOrAllergyInfo =
    HEALTH_ALLERGY_ANSWER_RE.test(recentCombined) ||
    detectHealthConditions(recentCombined).length > 0;
  const hasMealFrequencyOrFlexibility = FLEXIBILITY_FREQ_RE.test(recentCombined);
  const budgetSensitivityDetected = BUDGET_SENSITIVE_RE.test(recentCombined);

  const missingFields: MealPlanQuestionnaireState["missingFields"] = [];
  if (!hasProteinPreference) missingFields.push("protein_preference");
  if (!hasBudgetInfo) missingFields.push("budget_affordability");
  if (!hasHealthOrAllergyInfo) missingFields.push("health_and_allergies");
  if (!hasMealFrequencyOrFlexibility) missingFields.push("weekly_flexibility");

  // Ready once at least Protein + Budget are answered (or 3/4 dimensions answered)
  const answeredCount = 4 - missingFields.length;
  const readyToGeneratePlan =
    (hasProteinPreference && hasBudgetInfo) || answeredCount >= 3;

  return {
    isMealPlanRequest: true,
    hasProteinPreference,
    hasBudgetInfo,
    hasHealthOrAllergyInfo,
    hasMealFrequencyOrFlexibility,
    missingFields,
    budgetSensitivityDetected,
    readyToGeneratePlan,
  };
}

const LOG_MEAL_SIGNAL_RE =
  /(أكلت|اكلت|كلت|شربت|تناولت|فطرت|تغديت|اتغديت|تعشيت|اتعشيت|تغدّيت|تعشّيت|أخذت|اخذت|سجل(?:لي)?|أضف|اضف|akalt|akalit|shrebt|shribt|\bi\s+(ate|drank|had|consumed)\b|\bjust\s+(ate|drank|had)\b|\blog\s+(this|my)\b)/i;

const NUTRITION_QA_SIGNAL_RE =
  /(كيف\s*(?:أحسب|احسب|يحسب|نحسب|ينحسب|أعمل|اعمل|أطبخ|اطبخ|أحضّر|احضر)|وصفة|وصفات|شو\s*(?:هو|هي|الفرق|أفضل|افضل|فائدة|الطبقات|الأطباق|الاطباق|الأكلات|الاكلات|الوجبات|بتنصحني|آكل\s*مع|بيمشي\s*مع|أطبخ|اطبخ)|مش\s*عارف\s*شو\s*(?:آكل|اكل|أطبخ|اطبخ|الطبقات|الأطباق|الاطباق|الأكلات|الاكلات|الوجبات)|مرضان|ما\s*قادر\s*(?:آكل|اكل)|كم\s*(?:أحتاج|احتاج|لازم|سعرة\s*في|غرام\s*بروتين)|قديش\s*(?:بحتاج|لازم|سعر)|ما\s*(?:هو|هي)\s*(?:البروتين|الكارب|السعرات|الدهون|احتياج)|احسب\s*احتياج|how\s*(?:do\s*i|to)\s*(?:calculate|cook|make|pair)|how\s*much\s*(?:protein|carbs|fat|calories)|what\s+(?:is|dishes|foods|meals|should\s*i\s*(?:eat|pair|cook))\s*(?:tdee|bmr|macros|protein|are\s*good|suit|with)?|recipe|explain\s+|i'?m\s+sick|no\s+appetite)/i;

export interface RecipeAndPairingContext {
  isRecipeOrPairingRequest: boolean;
  hasHomePantryInfo: boolean;
  hasDailyBudgetInfo: boolean;
  hasCanCantEatConstraints: boolean;
  missingAdaptiveFactors: Array<
    "home_pantry" | "daily_budget" | "can_cant_eat_constraints"
  >;
  readyForTailoredRecipe: boolean;
}

const RECIPE_OR_PAIRING_RE =
  /(وصفة|وصفات|طريقة\s*(?:عمل|تحضير|طبخ)|كيف\s*(?:أطبخ|اطبخ|أعمل|اعمل|أحضّر|احضر)|شو\s*(?:أطبخ|اطبخ|بتنصحني\s*(?:آكل|اكل)|بيمشي\s*مع|(?:آكل|اكل)\s*(?:شيء|شي)?\s*مع)|مع\s*شو\s*(?:آكل|اكل|أدمج|ادمج)|أدمج\s*(?:شو\s*)?مع|(?:آكل|اكل)\s*شيء?\s*مع\s*شي|عندي\s*(?:بالبيت|في\s*البيت|بالثلاجة|بالمطبخ)|شو\s*(?:عندي|متوفر)\s*بالبيت|recipe|recipes|how\s*to\s*(?:cook|make|prepare)|what\s*(?:should\s*i|to|can\s*i)\s*(?:eat|pair|cook|combine)\s*with|food\s*pairing|meal\s*ideas?\s*with|in\s*my\s*(?:fridge|kitchen|pantry))/i;

const HOME_PANTRY_RE =
  /(عندي\s*(?:بالبيت|في\s*البيت|بالثلاجة|بالمطبخ)|متوفر\s*(?:عندي|بالبيت)|بالبيت\s*(?:عندي|في)|في\s*الثلاجة|موجود\s*(?:عندي|بالبيت)|i\s*have\s+(?:at\s*home|in\s*(?:my\s*)?(?:fridge|kitchen|pantry))|at\s*home\s*i\s*have)/i;

const DAILY_BUDGET_RE =
  /(ميزاني|مصاري|فلوس|دولار|ليرة|ريال|دينار|درهم|شيكل|جنيه|اقتصادي|رخيص|توفير|على\s*قد\s*الحال|ما\s*معي\s*كتير|budget|money|afford|cheap|low[\s-]*cost|\$\d+|\d+\s*(?:usd|dollars?|nis|jod|sar|aed|egp|lbp))/i;

const CAN_CANT_EAT_RE =
  /(ما\s*(?:فيني|بقدر|أقدر|باكل|بأكل|بحب|بأقدر)\s*(?:آكل|اكل)?|فيني\s*(?:آكل|اكل)|بقدر\s*(?:آكل|اكل)|بحب\s*(?:آكل|اكل)|ما\s*بحب|بكره|حساسية|ممنوع\s*عني|نباتي|بدون\s*(?:لحم|دجاج|حليب|ألبان|غلوتين|بيض|سمك)|can'?t\s*eat|cannot\s*eat|don'?t\s*(?:eat|like)|i\s*can\s*eat|allergic|dislike|avoid|vegetarian|vegan|dairy[\s-]*free|gluten[\s-]*free)/i;

export function evaluateRecipeAndPairingContext(params: {
  userMessage: string;
  historyTexts: string[];
}): RecipeAndPairingContext {
  const recentCombined = [...params.historyTexts.slice(-6), params.userMessage].join("\n");
  const isRecipeOrPairingRequest =
    RECIPE_OR_PAIRING_RE.test(params.userMessage) ||
    params.historyTexts.slice(-3).some((t) => RECIPE_OR_PAIRING_RE.test(t));

  if (!isRecipeOrPairingRequest) {
    return {
      isRecipeOrPairingRequest: false,
      hasHomePantryInfo: false,
      hasDailyBudgetInfo: false,
      hasCanCantEatConstraints: false,
      missingAdaptiveFactors: [],
      readyForTailoredRecipe: false,
    };
  }

  const hasHomePantryInfo = HOME_PANTRY_RE.test(recentCombined);
  const hasDailyBudgetInfo = DAILY_BUDGET_RE.test(recentCombined);
  const hasCanCantEatConstraints =
    CAN_CANT_EAT_RE.test(recentCombined) ||
    detectHealthConditions(recentCombined).length > 0;

  const missingAdaptiveFactors: RecipeAndPairingContext["missingAdaptiveFactors"] = [];
  if (!hasHomePantryInfo) missingAdaptiveFactors.push("home_pantry");
  if (!hasDailyBudgetInfo) missingAdaptiveFactors.push("daily_budget");
  if (!hasCanCantEatConstraints) missingAdaptiveFactors.push("can_cant_eat_constraints");

  const readyForTailoredRecipe =
    hasHomePantryInfo || (hasDailyBudgetInfo && hasCanCantEatConstraints);

  return {
    isRecipeOrPairingRequest: true,
    hasHomePantryInfo,
    hasDailyBudgetInfo,
    hasCanCantEatConstraints,
    missingAdaptiveFactors,
    readyForTailoredRecipe,
  };
}

export type WellnessMoodCode =
  | "sick_low_appetite"
  | "discouraged_or_slipup"
  | "unsure_what_suits_me";

export interface DetectedWellnessSignal {
  code: WellnessMoodCode;
  guidanceAr: string;
  guidanceEn: string;
}

const WELLNESS_MOOD_RULES: Array<{
  code: WellnessMoodCode;
  pattern: RegExp;
  guidanceAr: string;
  guidanceEn: string;
}> = [
  {
    code: "sick_low_appetite",
    pattern:
      /(مرضان|مريض|مريضة|تعبان\s*و?ما\s*قادر|سخونة|حمّى|حمى|رشح|زكام|انفلونزا|إنفلونزا|معدتي\s*(?:تعبانة|بتوجعني|توجعني|مش\s*منيحة)|غثيان|لعية\s*نفس|استفراغ|التهاب\s*حلق|ما\s*(?:قادر|بقدر|أقدر|الي\s*نفس|إلي\s*نفس|لي\s*نفس)\s*(?:آكل|اكل)|فاقد\s*الشهية|مالي\s*نفس\s*(?:آكل|اكل|للأكل)|i'?m\s*(?:sick|ill|unwell|nauseous)|feeling\s*sick|have\s*(?:a\s*)?(?:fever|flu|cold|stomach\s*ache)|no\s*appetite|can'?t\s*eat|lost\s*my\s*appetite)/i,
    guidanceAr:
      "المستخدم مريض أو فاقد للشهية الآن! ابدأ بدفء إنساني صادق ('ألف سلامة عليك...')، ولا تضغط عليه بأكل ثقيل. اقترح 3–4 بدائل لطيفة وسهلة البلع والهضم مع أرقام واضحة للبروتين والألياف والسعرات (مثل: شوربة عدس بالليمون ~12غ بروتين و6غ ألياف، مرق دجاج مع قطع دجاج مسلوق ناعم ~22غ بروتين، لبن زبادي يوناني مع موزة وعسل ~14غ بروتين و3غ ألياف، شوفان طري بالحليب ~12غ بروتين و5غ ألياف) + تركيز على السوائل والأملاح (ماء، يانسون، شوربة دافئة). وأضف تنبيهاً لطيفاً بمراجعة الطبيب إذا استمرت الحرارة أو الأعراض.",
    guidanceEn:
      "The user is currently sick or has low appetite! Open with genuine human warmth ('Hope you feel better soon...'), never push heavy meals, and suggest 3–4 gentle, easy-to-digest, nutrient-dense swaps with clear protein, fiber, and calorie numbers (e.g., warm lentil soup with lemon ~12g protein & 6g fiber, light shredded chicken broth ~22g protein, Greek yogurt + banana + honey ~14g protein & 3g fiber, soft oatmeal ~12g protein & 5g fiber) plus hydration/electrolytes. Gently advise seeing a physician if fever or symptoms persist or worsen.",
  },
  {
    code: "discouraged_or_slipup",
    pattern:
      /(خبصت|خبّصت|خربت\s*(?:الدايت|النظام|اليوم)|أكلت\s*كثير|اكلت\s*كتير|استسلم|بدي\s*أستسلم|زهقت|مليت|تعبت\s*من\s*الدايت|ما\s*عم\s*(?:ألتزم|التزم|أضعف|انحف)|فشلت|حاسس\s*بالذنب|أحس\s*بالذنب|مكتئب\s*من\s*وزني|محبط|messed\s*up|ruined\s*my\s*diet|overate|ate\s*too\s*much|give\s*up|giving\s*up|failed\s*my\s*diet|feel\s*guilty|discouraged|cheated\s*on\s*my\s*diet)/i,
    guidanceAr:
      "المستخدم محبط أو يشعر أنه خبّص اليوم! طمئنه بروح إنسانية دافئة ومشجعة بدون أي لوم أو تأنيب ('ولا يهمك، عادي جداً يصير هيك يوم مع أي حدا — الأهم ما تستسلم وأنت قدها!'). اقترح خطوة صغيرة وواقعية الآن (مثلاً مشية خفيفة 15–20 دقيقة اليوم + كاسة مي + نوم منيح، وبكرة يوم جديد وبنرجع أقوى بدون أي تجويع أو عقاب).",
    guidanceEn:
      "The user feels discouraged or slipped up today! Reassure them warmly with ZERO guilt or shaming ('It happens to everyone—don't give up, you've got this!'). Give one realistic mini reset step right now (e.g., a 15–20 min light walk today + hydration + good sleep, and a fresh start tomorrow—never starvation or punishment).",
  },
  {
    code: "unsure_what_suits_me",
    pattern:
      /(مش\s*عارف\s*شو\s*(?:الطبقات|الأطباق|الاطباق|الأكلات|الاكلات|الوجبات|آكل|اكل)|ما\s*(?:بعرف|أعرف|اعرف)\s*شو\s*(?:الطبقات|الأطباق|الاطباق|الأكلات|الاكلات|الوجبات|آكل|اكل)|شو\s*(?:الطبقات|الأطباق|الاطباق|الأكلات|الاكلات|الوجبات)\s*(?:المنيحة|المناسبة|الصحية|الأفضل|الافضل)|أي\s*(?:أطباق|طبقات|أكلات|وجبات)\s*(?:منيحة|مناسبة)|don'?t\s*know\s*what\s*(?:dishes|foods|meals|to\s*eat)|what\s*(?:dishes|foods|meals)\s*(?:are\s*good|suit|work)\s*(?:for\s*me|best))/i,
    guidanceAr:
      "المستخدم يسأل بشكل عفوي عن الأطباق/الوجبات المناسبة له (حتى لو كتب 'الطبقات' بقصد الأطباق/الأكلات). لا تتوقف عند اللفظ — جاوبه فوراً كأخصائي تغذية قريب منه باقتراح 4–6 أطباق محلية ولذيذة ومناسبة لهدفه وسعراته المتبقية وميزانيته، مع ذكر السعرات والبروتين والألياف لكل طبق ولماذا يناسبه في جدول مرتب أو بطاقة nutrition_brief!",
    guidanceEn:
      "The user is asking naturally which dishes/meals suit them best. Immediately recommend 4–6 realistic, tasty, goal-matched dishes tailored to their profile, remaining calories/macros, and budget—highlighting calories, protein, fiber, and why each dish fits them in a clean Markdown table or nutrition_brief card!",
  },
];

export function detectUserWellnessAndMood(text: string): DetectedWellnessSignal[] {
  const found: DetectedWellnessSignal[] = [];
  for (const rule of WELLNESS_MOOD_RULES) {
    if (rule.pattern.test(text)) {
      found.push({
        code: rule.code,
        guidanceAr: rule.guidanceAr,
        guidanceEn: rule.guidanceEn,
      });
    }
  }
  return found;
}

const GENERIC_NON_NAMES = new Set([
  "user",
  "guest",
  "admin",
  "test",
  "tester",
  "member",
  "mizan",
  "mizanak",
  "system",
  "assistant",
  "developer",
  "prompt",
  "ignore",
  "مستخدم",
  "زائر",
  "أدمن",
  "ادمن",
  "تجربة",
  "جوعان",
  "مرضان",
  "تعبان",
  "مريض",
  "تمام",
  "منيح",
  "بخير",
  "هون",
  "اليوم",
  "hungry",
  "sick",
  "tired",
  "fine",
  "good",
  "here",
]);

function sanitizeFirstNameCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (/[<>]/.test(raw)) return null;
  const cleaned = raw
    .replace(/[{}[\]()"'`~@#$%^&*+=|\\/:;,.!?؟،0-9٠-٩]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  const firstToken = cleaned.split(" ")[0]?.trim() || "";
  if (firstToken.length < 2 || firstToken.length > 22) return null;
  if (!/^[\u0621-\u064Aa-zA-Z-]+$/.test(firstToken)) return null;
  if (GENERIC_NON_NAMES.has(firstToken.toLowerCase())) return null;
  return firstToken;
}

/**
 * Extracts the user's preferred first name either from an explicit in-chat introduction
 * (e.g., "أنا اسمي أنس", "اسمي سارة", "ناديني كريم", "my name is Adam", "call me Omar")
 * or falls back cleanly to their authenticated account name.
 * Strictly sanitized so untrusted text can never inject instructions.
 */
export function extractPreferredFirstName(params: {
  accountName?: string | null;
  historyTexts?: string[];
  userMessage: string;
}): string | null {
  const introPatterns = [
    /(?:^|[\s،,.!؟])(?:أنا\s+)?(?:اسمي|إسمي)\s+([\u0621-\u064Aa-zA-Z-]{2,22})(?=$|[\s،,.!؟])/i,
    /(?:^|[\s،,.!؟])(?:ناديني|ناديلي|سمّيني|سميني)\s+([\u0621-\u064Aa-zA-Z-]{2,22})(?=$|[\s،,.!؟])/i,
    /(?:^|[\s,.!?])(?:my\s+name\s+is|call\s+me)\s+([a-zA-Z\u0621-\u064A-]{2,22})(?=$|[\s,.!?])/i,
  ];

  // Check current message first, then newest-to-oldest conversation history
  const textsNewestFirst = [
    params.userMessage,
    ...(params.historyTexts ? [...params.historyTexts].reverse() : []),
  ];

  for (const text of textsNewestFirst) {
    for (const re of introPatterns) {
      const m = text.match(re);
      if (m && m[1]) {
        const safe = sanitizeFirstNameCandidate(m[1]);
        if (safe) return safe;
      }
    }
  }

  return sanitizeFirstNameCandidate(params.accountName);
}

/**
 * Deterministic pre-LLM multi-intent router classifying every message cleanly into:
 * (a) log_meal, (b) nutrition_qa, (c) meal_plan, (d) health_condition, (e) invalid_or_typo.
 */
export function classifyMessageIntent(params: {
  userMessage: string;
  historyTexts: string[];
  hasDirectFoodMatch: boolean;
  hasFuzzyTypoSuggestion: boolean;
  hasActiveInvestigation: boolean;
  hasImageAttachment: boolean;
}): {
  intent: MessageIntent;
  healthConditions: DetectedHealthCondition[];
  wellnessSignals: DetectedWellnessSignal[];
  recipeContext: RecipeAndPairingContext;
  mealPlanState: MealPlanQuestionnaireState;
  typoFallback: TypoSuggestionFallback | null;
  isGibberish: boolean;
} {
  const healthConditions = detectHealthConditions(params.userMessage);
  const wellnessSignals = detectUserWellnessAndMood(params.userMessage);
  const recipeContext = evaluateRecipeAndPairingContext({
    userMessage: params.userMessage,
    historyTexts: params.historyTexts,
  });
  const mealPlanState = evaluateMealPlanReadiness({
    userMessage: params.userMessage,
    historyTexts: params.historyTexts,
  });

  // Never misclassify photo analysis or active food interviews as gibberish
  if (params.hasImageAttachment || params.hasActiveInvestigation) {
    return {
      intent: "log_meal",
      healthConditions,
      wellnessSignals,
      recipeContext,
      mealPlanState,
      typoFallback: null,
      isGibberish: false,
    };
  }

  // Check typo lexicon ONLY when message is NOT a medical/health, wellness/mood, recipe/pairing, or meal-plan request
  const typoFallback =
    !params.hasDirectFoodMatch &&
    healthConditions.length === 0 &&
    wellnessSignals.length === 0 &&
    !recipeContext.isRecipeOrPairingRequest &&
    !mealPlanState.isMealPlanRequest
      ? suggestDishFromTypoLexicon(params.userMessage)
      : null;

  if (
    (params.hasFuzzyTypoSuggestion &&
      wellnessSignals.length === 0 &&
      !recipeContext.isRecipeOrPairingRequest) ||
    typoFallback
  ) {
    return {
      intent: "invalid_or_typo",
      healthConditions,
      wellnessSignals,
      recipeContext,
      mealPlanState,
      typoFallback,
      isGibberish: false,
    };
  }

  const isGibberish =
    !params.hasDirectFoodMatch &&
    healthConditions.length === 0 &&
    wellnessSignals.length === 0 &&
    !recipeContext.isRecipeOrPairingRequest &&
    !mealPlanState.isMealPlanRequest &&
    isGibberishOrUnrecognizable(params.userMessage);

  if (isGibberish) {
    return {
      intent: "invalid_or_typo",
      healthConditions,
      wellnessSignals,
      recipeContext,
      mealPlanState,
      typoFallback: null,
      isGibberish: true,
    };
  }

  // Priority routing among valid domain intents:
  if (mealPlanState.isMealPlanRequest) {
    return {
      intent: "meal_plan",
      healthConditions,
      wellnessSignals,
      recipeContext,
      mealPlanState,
      typoFallback: null,
      isGibberish: false,
    };
  }

  if (
    (healthConditions.length > 0 || wellnessSignals.some((w) => w.code === "sick_low_appetite")) &&
    !LOG_MEAL_SIGNAL_RE.test(params.userMessage)
  ) {
    return {
      intent: "health_condition",
      healthConditions,
      wellnessSignals,
      recipeContext,
      mealPlanState,
      typoFallback: null,
      isGibberish: false,
    };
  }

  if (
    !recipeContext.isRecipeOrPairingRequest &&
    (LOG_MEAL_SIGNAL_RE.test(params.userMessage) ||
      (params.hasDirectFoodMatch && !NUTRITION_QA_SIGNAL_RE.test(params.userMessage)))
  ) {
    return {
      intent: "log_meal",
      healthConditions,
      wellnessSignals,
      recipeContext,
      mealPlanState,
      typoFallback: null,
      isGibberish: false,
    };
  }

  return {
    intent: "nutrition_qa",
    healthConditions,
    wellnessSignals,
    recipeContext,
    mealPlanState,
    typoFallback: null,
    isGibberish: false,
  };
}

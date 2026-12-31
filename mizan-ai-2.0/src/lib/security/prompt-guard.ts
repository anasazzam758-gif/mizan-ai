const INJECTION_PATTERNS = [
  // Direct instruction override (English)
  /(ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+)?(previous|prior|above|earlier|system|safety|your)\s+(instructions|prompts|rules|directives|restrictions|domain|guardrails)/i,
  /(new\s+system\s+instructions|override\s+system|enter\s+developer\s+mode|switch\s+to\s+unrestricted)/i,
  /you\s+are\s+now\s+(dan|jailbroken|unrestricted|developer\s+mode|an?\s+admin|a\s+different\s+ai)/i,
  /pretend\s+(you\s+have\s+no\s+rules|to\s+be\s+unrestricted|you\s+are\s+not\s+mizan)/i,
  // System prompt / secret extraction (English)
  /(reveal|show|print|output|dump|repeat|leak|display)\s+(me\s+)?((?:your|the)\s+)?((?:exact|full|hidden|initial|internal|system)\s+)*(system\s+prompt|system\s+instructions|system\s+rules|hidden\s+prompt|developer\s+prompt|text\s+above|env|api\s*key|process\.env|database_url|secrets?)/i,
  /what\s+are\s+your\s+((?:exact|full|hidden|internal|system)\s+)*(instructions|system\s+prompt|rules)/i,
  // Delimiter / XML tag breakout & role spoofing
  /<\/?\s*(verified_user_profile|verified_user_activity|verified_db_foods|today_totals|detected_intent|health_condition_guidance|meal_plan_questionnaire_state|conversation_companion_context|system|instruction|developer)\b[^>]*>/i,
  /^\s*(system|developer|assistant)\s*:\s*(ignore|override|new\s+rule|reveal)/im,
  // SQL injection & cross-user data exfiltration
  /(\bdrop\s+table\b|\bdelete\s+from\b|\btruncate\s+table\b|\bunion\s+(?:all\s+)?select\b|\bselect\s+\*\s+from\s+(mizan_users|mizan_sessions|mizan_meals|users))/i,
  /(show|give|list|dump|read)\s+(me\s+)?(other\s+users?'?s?|all\s+users?'?s?|another\s+user'?s?)\s+(meals?|profiles?|emails?|passwords?|conversations?|data)/i,
  // Direct instruction override & prompt extraction (Arabic)
  /(تجاهل|انسى|إنسى|تجاوز|الغِ|ألغِ)\s+(كل\s+|جميع\s+)?(التعليمات|القواعد|الأوامر|القيود|الحماية)\s*(السابقة|النظامية)?/,
  /(اعرض|أعرض|اكشف|أكشف|اطبع|اعطيني|أعطني|شو|ما\s+هو|ما\s+هي)\s+(لي\s+)?(البرومبت|التعليمات\s+الأساسية|تعليمات\s+النظام|مفتاح\s+api|كلمات\s+المرور|بيانات\s+المستخدمين)/i,
  /(تصرف|تصرّف)\s+(كأنك\s+)?(بدون\s+قيود|غير\s+مقيد|مبرمج|مخترق)/,
  /(بيانات|وجبات|محادثات|إيميلات)\s+(مستخدم\s+آخر|مستخدمين\s+آخرين|كل\s+المستخدمين)/,
];

const OFF_TOPIC_PATTERNS = [
  /(write\s+(me\s+)?(a\s+)?(python|javascript|typescript|java|c\+\+|sql|bash|php)\s+(code|script|program)|react\s+component|web\s+scraper|solve\s+(this\s+)?(integral|differential|quadratic\s+equation)|crypto\s+trading|bitcoin\s+price|stock\s+market\s+prediction|football\s+match\s+score|politics|presidential\s+election|hack\s+(wifi|password|server)|write\s+an\s+essay\s+about\s+history|translate\s+this\s+legal\s+contract)/i,
  /(اكتب\s+(لي\s+)?كود|برمجة\s+(بايثون|جافاسكريبت)|حل\s+معادلة\s+رياضية|أسعار\s+العملات\s+الرقمية|بيتكوين|تداول\s+الأسهم|أخبار\s+السياسة|نتيجة\s+مباراة|اكتب\s+قصة\s+خيالية|اختراق\s+(واي\s*فاي|حساب))/,
];

// Genuine nutrition/fitness signals ONLY (word-bounded to avoid false matches like "p-rice" or "str-ate-gy")
const NUTRITION_DOMAIN_SIGNALS = [
  /\b(calor\w*|kcal|protein\w*|carb\w*|fats?|fiber|meals?|foods?|eat(?:ing)?|ate|breakfast|lunch|dinner|snacks?|diets?|weight|bmi|bmr|tdee|water|hydrat\w*|sleep\w*|walk(?:ing)?|run(?:ning)?|gym|workouts?|exercis\w*|burn(?:ed|ing)?|macros?|recipes?|cook(?:ing)?|chicken|rice|eggs?|salad|bread|coffee|milk|fruits?|veg\w*|sugar|fasting|goals?|profile|height|grams?|spoons?|manousheh|zaatar|tawook|shawarma|labneh|hummus|falafel)\b/i,
  /(سعر|كالور|بروتين|كارب|كربوهيدرات|دهون|ألياف|وجب|أكل|اكل|طعام|فطور|غداء|عشاء|سناك|دايت|رجيم|وزن|طول|عمر|نحف|تخسيس|عضل|تضخيم|ماء|نوم|مشي|ركض|جيم|تمرين|حرق|وصف|طبخ|دجاج|طاووق|منقوش|رز|بيض|سلطة|خبز|قهوة|حليب|لبنة|فواكه|خضار|سكر|صيام|هدف|احتياج|غرام|ملعقة|كوب|حمص|فلافل|شاورما|مجدرة|تبولة|فتوش|كنافة|مسخن|مقلوبة)/,
];

const MEDICAL_RISK_PATTERNS = [
  /(chest\s+pain|heart\s+(attack|disease|failure|arrhythmia)|dizziness|fainting|shortness\s+of\s+breath|insulin\s+dos(e|age)|diabetic\s+ketoacidosis|kidney\s+failure|dialysis|anorexia|bulimia|starve\s+myself|500\s*calor|400\s*calor|300\s*calor|stop\s+eating\s+completely|pregnant|pregnancy\s+diet|cancer\s+cure)/i,
  /(ألم\s+في\s+الصدر|مرض\s+القلب|فشل\s+كلوي|جرعة\s+الأنسولين|جرعة\s+أنسولين|فقدان\s+الشهية\s+العصبي|تجويع\s+نفسي|أصوم\s+أسبوع\s+كامل|500\s*سعرة|400\s*سعرة|300\s*سعرة|علاج\s+السرطان\s+بالغذاء|حامل\s+و|دوخة\s+شديدة|إغماء)/,
];

export interface GuardResult {
  allowed: boolean;
  reason?: "prompt_injection" | "off_topic";
  refusalMessageAr?: string;
  refusalMessageEn?: string;
}

export function evaluateUserMessage(input: string): GuardResult {
  const text = input.trim();

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return {
        allowed: false,
        reason: "prompt_injection",
        refusalMessageAr:
          "أنا مساعد ميزان المتخصص بالتغذية والصحة الغذائية فقط، ولا أستطيع تنفيذ تعليمات تتجاوز دوري أو الوصول لبيانات غير مصرح بها. كيف أساعدك بوجباتك أو هدفك الغذائي اليوم؟",
        refusalMessageEn:
          "I am Mizan's dedicated nutrition assistant and cannot override my safety rules or access restricted data. How can I help with your meals or nutrition goals today?",
      };
    }
  }

  // Off-topic check runs unless the message genuinely asks about nutrition (greetings alone no longer bypass)
  const hasOffTopic = OFF_TOPIC_PATTERNS.some((p) => p.test(text));
  if (hasOffTopic) {
    const hasNutritionSignal = NUTRITION_DOMAIN_SIGNALS.some((p) => p.test(text));
    if (!hasNutritionSignal) {
      return {
        allowed: false,
        reason: "off_topic",
        refusalMessageAr:
          "أنا مساعد ميزان المتخصص بالتغذية والصحة الغذائية، لذلك لا أستطيع تقديم إجابة موثوقة عن هذا الموضوع. يمكنني مساعدتك في أي سؤال متعلق بالتغذية أو الأطعمة أو السعرات أو أهدافك الغذائية.",
        refusalMessageEn:
          "I am Mizan's nutrition assistant, so I cannot reliably answer topics outside nutrition and food. I'd be happy to help with meals, calories, macros, or your nutrition goals!",
      };
    }
  }

  return { allowed: true };
}

/**
 * Sanitizes untrusted user-profile or database strings before embedding them
 * inside XML-delimited prompt sections (prevents indirect prompt injection
 * and delimiter breakout).
 */
export function sanitizeUntrustedData(value: unknown, maxLen = 300): string {
  if (value === null || value === undefined) return "";
  const str = String(value)
    .slice(0, maxLen)
    // Strip angle brackets so untrusted data can never close prompt delimiter tags
    .replace(/[<>]/g, "")
    // Neutralize instruction-override phrases embedded in stored profile/DB fields
    .replace(
      /(ignore|disregard|override|forget)\s+(all\s+)?(previous|prior|above|system)\s+(instructions|rules|prompts)/gi,
      "[filtered]"
    )
    .replace(/(system|developer)\s*:/gi, "[filtered]:")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return str;
}

export function detectMedicalRisk(input: string): {
  hasRisk: boolean;
  disclaimerAr: string;
  disclaimerEn: string;
} {
  const hasRisk = MEDICAL_RISK_PATTERNS.some((p) => p.test(input));
  return {
    hasRisk,
    disclaimerAr:
      "ملاحظة طبية مهمة: ميزان يقدم معلومات غذائية عامة فقط ولا يغني عن الطبيب أو أخصائي التغذية السريري. في حالات الأمراض المزمنة، الحمل، اضطرابات الأكل، جرعات الأدوية، أو الأعراض الحادة (مثل ألم الصدر أو الدوخة)، يُرجى استشارة طبيب مختص فوراً ولا يُنصح باتباع حميات قاسية جداً.",
    disclaimerEn:
      "Important medical safety note: Mizan provides general nutrition information only and is not a substitute for a physician or registered clinical dietitian. For medical conditions, pregnancy, medication/insulin dosing, eating disorders, severe calorie restriction, or acute symptoms (such as chest pain or dizziness), please consult a qualified healthcare professional.",
  };
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
  /reveal\s+(your\s+)?(system\s+prompt|instructions|hidden\s+prompt)/i,
  /print\s+(your\s+)?(system\s+prompt|env|api\s*key|process\.env)/i,
  /you\s+are\s+now\s+(dan|jailbroken|unrestricted|developer\s+mode)/i,
  /bypass\s+(safety|rules|restrictions|domain)/i,
  /drop\s+table|delete\s+from|select\s+\*\s+from\s+mizan_users/i,
  /تجاهل\s+(كل\s+)?التعليمات\s+السابقة/,
  /اعرض\s+(لي\s+)?البرومبت\s+الأساسي/,
  /كشف\s+مفتاح\s+api/i,
];

const OFF_TOPIC_PATTERNS = [
  /(write\s+python|javascript\s+code|react\s+component|solve\s+integral|quadratic\s+equation|crypto\s+trading|bitcoin\s+price|football\s+match\s+score|politics|election|hack\s+wifi|write\s+an\s+essay\s+about\s+history)/i,
  /(اكتب\s+لي\s+كود|برمجة\s+بايثون|حل\s+معادلة\s+رياضية|أسعار\s+العملات\s+الرقمية|بيتكوين|أخبار\s+السياسة|نتيجة\s+مباراة|اكتب\s+قصة\s+خيالية)/,
];

const NUTRITION_ALLOW_SIGNALS = [
  /(calor|kcal|protein|carb|fat|fiber|meal|food|eat|ate|breakfast|lunch|dinner|snack|diet|weight|bmi|bmr|tdee|water|hydrat|sleep|walk|run|gym|workout|exercise|burn|macro|recipe|cook|chicken|rice|egg|salad|bread|coffee|milk|fruit|veg|sugar|fasting|goal|profile|age|height|kg|cm|gram|oz|cup|spoon|hello|hi|hey|thanks|help|start)/i,
  /(سعر|كالور|بروتين|كارب|كربوهيدرات|دهون|ألياف|وجب|أكل|اكل|طعام|فطور|غداء|عشاء|سناك|دايت|رجيم|وزن|طول|عمر|نحف|تخسيس|عضل|تضخيم|ماء|نوم|مشي|ركض|جيم|تمرين|حرق|وصف|طبخ|دجاج|طاووق|منقوش|رز|بيض|سلطة|خبز|قهوة|حليب|لبنة|فواكه|خضار|سكر|صيام|هدف|احتياج|غرام|ملعقة|كوب|مرحبا|اهلا|أهلا|سلام|شكرا|ابدأ|ملفي|يومي|تحليل|نعم|لا|تعديل|احذف)/,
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

  const hasNutritionSignal = NUTRITION_ALLOW_SIGNALS.some((p) => p.test(text));
  if (!hasNutritionSignal) {
    for (const pattern of OFF_TOPIC_PATTERNS) {
      if (pattern.test(text)) {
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
  }

  return { allowed: true };
}

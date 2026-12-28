import type { FoodRecord } from "./food-engine";
import type { MacroTargets } from "./calculator";

export const SPORT_IDS = [
  "football",
  "basketball",
  "swimming",
  "cycling",
  "running",
  "calisthenics",
  "weightlifting_bodybuilding",
  "powerlifting",
  "boxing",
  "muay_thai",
  "martial_arts",
  "gymnastics",
  "tennis",
  "other",
  "general_fitness",
] as const;

export type SportId = (typeof SPORT_IDS)[number];

export interface ActivityGoalConfig {
  category: "sport_training" | "strength" | "cardio" | "daily_movement";
  labelEn: string;
  labelAr: string;
  targetMinutes: number;
}

export interface SportDefinition {
  id: SportId;
  nameEn: string;
  nameAr: string;
  demandProfile: "endurance" | "team_mixed" | "strength" | "combat" | "skill_bodyweight" | "general";
  proteinPerKgBase: number;
  fatShare: number;
  performanceCalorieBonus: number;
  summaryEn: string;
  summaryAr: string;
  highlightsEn: string[];
  highlightsAr: string[];
  safetyNoteEn?: string;
  safetyNoteAr?: string;
  defaultGoals: ActivityGoalConfig[];
}

export const SPORTS_CATALOG: Record<SportId, SportDefinition> = {
  football: {
    id: "football",
    nameEn: "Football",
    nameAr: "كرة القدم",
    demandProfile: "team_mixed",
    proteinPerKgBase: 1.7,
    fatShare: 0.24,
    performanceCalorieBonus: 250,
    summaryEn: "High-intensity intermittent sprints require reliable carbohydrate availability, lean protein for muscle repair, and consistent hydration.",
    summaryAr: "تتطلب كرة القدم طاقة متكررة وعالية الشدة؛ لذا نُعطي أولوية لتوفر الكربوهيدرات المناسبة مع بروتين كافٍ للاستشفاء وترطيب منتظم.",
    highlightsEn: [
      "Prioritize easily digested carbs 2–3 hours before training or matches.",
      "Pair quality protein with carbs within 1–2 hours post-session to replenish glycogen.",
      "Replace fluids and electrolytes on hot or double-session training days.",
    ],
    highlightsAr: [
      "ركّز على كربوهيدرات سهلة الهضم قبل التمرين أو المباراة بـ 2–3 ساعات.",
      "اجمع بين البروتين الجيد والكربوهيدرات بعد التمرين لإعادة تعبئة مخازن الجلايكوجين.",
      "عوّض السوائل والأملاح خصوصاً في أيام التمرين الحارة أو المكثفة.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Football Training", labelAr: "تدريب كرة القدم", targetMinutes: 60 },
      { category: "strength", labelEn: "Strength & Conditioning", labelAr: "تمارين القوة والتقوية", targetMinutes: 35 },
      { category: "cardio", labelEn: "Aerobic / Speed Work", labelAr: "كارديو ولياقة", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  basketball: {
    id: "basketball",
    nameEn: "Basketball",
    nameAr: "كرة السلة",
    demandProfile: "team_mixed",
    proteinPerKgBase: 1.7,
    fatShare: 0.25,
    performanceCalorieBonus: 220,
    summaryEn: "Explosive jumping and repeated court transitions benefit from steady carbohydrate fueling, protein recovery, and joint-friendly hydration.",
    summaryAr: "تحتاج كرة السلة إلى طاقة سريعة للقفز والجري المتكرر مع بروتين مناسب لاستشفاء العضلات وترطيب جيد.",
    highlightsEn: [
      "Keep pre-game meals carb-forward and moderate in fat/fiber for stomach comfort.",
      "Distribute protein across 3–4 meals to support lower-body recovery.",
      "Stay hydrated before, during, and after court sessions.",
    ],
    highlightsAr: [
      "اجعل وجبة ما قبل اللعب غنية بالكربوهيدرات ومتوسطة الدهون والألياف لراحة المعدة.",
      "وزّع البروتين على 3–4 وجبات لدعم استشفاء عضلات الساقين.",
      "حافظ على الترطيب قبل وأثناء وبعد التمرين.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Basketball Practice", labelAr: "تدريب كرة السلة", targetMinutes: 60 },
      { category: "strength", labelEn: "Explosive Strength", labelAr: "تمارين القوة الانفجارية", targetMinutes: 35 },
      { category: "cardio", labelEn: "Conditioning / Agility", labelAr: "لياقة ورشاقة", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  swimming: {
    id: "swimming",
    nameEn: "Swimming",
    nameAr: "السباحة",
    demandProfile: "endurance",
    proteinPerKgBase: 1.7,
    fatShare: 0.24,
    performanceCalorieBonus: 320,
    summaryEn: "High training volume in water creates substantial energy demands—prioritize adequate calories, carbohydrates, and post-swim recovery.",
    summaryAr: "حجم التدريب في الماء يرفع احتياج الطاقة بشكل واضح؛ لذا نركز على كفاية السعرات والكربوهيدرات واستشفاء ما بعد السباحة.",
    highlightsEn: [
      "Ensure total daily energy intake supports swim volume to prevent fatigue.",
      "Use light carb snacks before early-morning pool sessions.",
      "Do not overlook hydration—swimmers still lose fluids during pool workouts.",
    ],
    highlightsAr: [
      "تأكّد من كفاية السعرات اليومية لتغطية حجم السباحة وتجنب الإرهاق.",
      "تناول وجبة كربوهيدرات خفيفة قبل حصص السباحة الصباحية.",
      "لا تهمل شرب الماء رغم التمرين داخل المسبح.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Swim Session", labelAr: "حصة السباحة", targetMinutes: 50 },
      { category: "strength", labelEn: "Dryland Strength", labelAr: "قوة أرضية", targetMinutes: 30 },
      { category: "cardio", labelEn: "Mobility & Recovery", labelAr: "مرونة واستشفاء", targetMinutes: 20 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  cycling: {
    id: "cycling",
    nameEn: "Cycling",
    nameAr: "ركوب الدراجات",
    demandProfile: "endurance",
    proteinPerKgBase: 1.6,
    fatShare: 0.24,
    performanceCalorieBonus: 300,
    summaryEn: "Sustained aerobic rides rely heavily on carbohydrate availability, steady hydration, and moderate protein for leg recovery.",
    summaryAr: "تعتمد جولات الدراجات الطويلة على توفر الكربوهيدرات كمصدر طاقة أساسي مع ترطيب منتظم وبروتين لاستشفاء الساقين.",
    highlightsEn: [
      "Fuel longer rides (>60 min) with accessible carbohydrates before and during riding.",
      "Replenish carbs and protein after endurance sessions.",
      "Match hydration and sodium intake to ride duration and weather.",
    ],
    highlightsAr: [
      "ادعم الجولات الطويلة (أكثر من 60 دقيقة) بكربوهيدرات سهلة الامتصاص قبل وأثناء الركوب.",
      "عوّض الكربوهيدرات والبروتين بعد جولات التحمل.",
      "اضبط شرب السوائل حسب مدة الجولة وحرارة الطقس.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Cycling Ride", labelAr: "جولة دراجة", targetMinutes: 60 },
      { category: "strength", labelEn: "Core & Leg Strength", labelAr: "قوة الجذع والساقين", targetMinutes: 30 },
      { category: "cardio", labelEn: "Mobility / Active Recovery", labelAr: "مرونة واستشفاء نشط", targetMinutes: 20 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  running: {
    id: "running",
    nameEn: "Running",
    nameAr: "الجري",
    demandProfile: "endurance",
    proteinPerKgBase: 1.6,
    fatShare: 0.24,
    performanceCalorieBonus: 260,
    summaryEn: "Endurance running depends on glycogen stores, consistent hydration, and sufficient protein + iron-rich foods for recovery.",
    summaryAr: "يعتمد الجري على مخازن الجلايكوجين والترطيب المستمر مع بروتين كافٍ وأطعمة غنية بالمعادن لدعم الاستشفاء.",
    highlightsEn: [
      "Choose low-fiber carbs shortly before running to avoid digestive discomfort.",
      "Combine carbs and protein after runs to accelerate recovery.",
      "Include recovery days and light movement to protect joints.",
    ],
    highlightsAr: [
      "اختر كربوهيدرات قليلة الألياف قبل الجري بفترة قصيرة لتجنب انزعاج المعدة.",
      "اجمع بين الكربوهيدرات والبروتين بعد الجري لتسريع الاستشفاء.",
      "خصّص أيام استشفاء وحركة خفيفة لحماية المفاصل.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Running Session", labelAr: "حصة الجري", targetMinutes: 45 },
      { category: "strength", labelEn: "Runner Strength", labelAr: "تقوية للعدّائين", targetMinutes: 30 },
      { category: "cardio", labelEn: "Mobility / Easy Aerobic", labelAr: "مرونة أو هوائي خفيف", targetMinutes: 20 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  calisthenics: {
    id: "calisthenics",
    nameEn: "Calisthenics",
    nameAr: "الكاليستنكس",
    demandProfile: "skill_bodyweight",
    proteinPerKgBase: 1.9,
    fatShare: 0.25,
    performanceCalorieBonus: 180,
    summaryEn: "Relative strength and bodyweight control reward high-quality protein, balanced carbohydrates for session quality, and lean recovery.",
    summaryAr: "تعتمد الكاليستنكس على القوة النسبية وتوازن تكوين الجسم؛ لذا نركز على بروتين عالي الجودة وكربوهيدرات متوازنة لدعم جودة التمرين.",
    highlightsEn: [
      "Maintain steady protein (~1.8–2.0 g/kg) to build strength without excess fat gain.",
      "Time carbohydrates around skill and high-volume bodyweight sessions.",
      "Prioritize sleep and joint-friendly recovery days.",
    ],
    highlightsAr: [
      "حافظ على بروتين منتظم لدعم القوة النسبية والحفاظ على الكتلة العضلية.",
      "وجّه الكربوهيدرات حول حصص المهارات والتمارين عالية الحجم.",
      "اهتم بالنوم وأيام الاستشفاء لحماية الأوتار والمفاصل.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Calisthenics Skills", labelAr: "مهارات الكاليستنكس", targetMinutes: 45 },
      { category: "strength", labelEn: "Bodyweight Strength", labelAr: "تمارين القوة بوزن الجسم", targetMinutes: 40 },
      { category: "cardio", labelEn: "Cardio / Mobility", labelAr: "كارديو ومرونة", targetMinutes: 20 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  weightlifting_bodybuilding: {
    id: "weightlifting_bodybuilding",
    nameEn: "Weightlifting / Bodybuilding",
    nameAr: "رفع الأثقال / كمال الأجسام",
    demandProfile: "strength",
    proteinPerKgBase: 2.0,
    fatShare: 0.25,
    performanceCalorieBonus: 250,
    summaryEn: "Hypertrophy and resistance training prioritize evenly spaced daily protein, sufficient carbs to drive training volume, and consistent energy balance.",
    summaryAr: "يركّز بناء العضل ورفع الأثقال على توزيع البروتين اليومي بانتظام مع كربوهيدرات كافية لدعم شدة وحجم التمرين.",
    highlightsEn: [
      "Distribute protein across 3–5 meals (roughly 25–45g per meal).",
      "Use carbohydrates pre- and post-workout to support lifting performance.",
      "Avoid overly aggressive calorie deficits when preserving lean mass.",
    ],
    highlightsAr: [
      "وزّع البروتين على 3–5 وجبات يومياً (نحو 25–45 غرام لكل وجبة).",
      "استخدم الكربوهيدرات قبل وبعد التمرين لدعم الأداء في الأوزان.",
      "تجنب العجز السعري القاسي للحفاظ على الكتلة العضلية.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Hypertrophy / Split Training", labelAr: "تمرين الحديد الأساسي", targetMinutes: 55 },
      { category: "strength", labelEn: "Progressive Overload / Accessories", labelAr: "تمارين التقوية المساعدة", targetMinutes: 30 },
      { category: "cardio", labelEn: "Low-Impact Cardio", labelAr: "كارديو خفيف أو متوسط", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Steps / Walking", labelAr: "المشي والخطوات اليومية", targetMinutes: 30 },
    ],
  },
  powerlifting: {
    id: "powerlifting",
    nameEn: "Powerlifting",
    nameAr: "باورلفتنغ (رفع الأثقال القوى)",
    demandProfile: "strength",
    proteinPerKgBase: 2.0,
    fatShare: 0.26,
    performanceCalorieBonus: 260,
    summaryEn: "Maximal strength demands adequate energy availability, high protein for neuromuscular recovery, and well-timed carbs around heavy sessions.",
    summaryAr: "تتطلب رياضة الباورلفتنغ طاقة كافية وبروتيناً عالياً لدعم الاستشفاء العضلي والعصبي، مع كربوهيدرات مناسبة حول الجلسات الثقيلة.",
    highlightsEn: [
      "Prioritize protein (~1.8–2.1 g/kg) and total energy availability on heavy lifting days.",
      "Eat a balanced carb + protein meal 1.5–3 hours before heavy compound lifts.",
      "Include mobility and recovery days to manage central nervous system fatigue.",
    ],
    highlightsAr: [
      "أعطِ الأولوية للبروتين وتوفر الطاقة في أيام الرفع الثقيل.",
      "تناول وجبة متوازنة من الكربوهيدرات والبروتين قبل التمرين الثقيل بـ 1.5–3 ساعات.",
      "خصّص أيام مرونة واستشفاء لتخفيف الإجهاد العصبي والعضلي.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Compound Lift Technique", labelAr: "الرفعات الأساسية والتكنيك", targetMinutes: 60 },
      { category: "strength", labelEn: "Strength Accessories", labelAr: "تمارين القوة المساعدة", targetMinutes: 35 },
      { category: "cardio", labelEn: "Mobility & Conditioning", labelAr: "مرونة ولياقة خفيفة", targetMinutes: 20 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  boxing: {
    id: "boxing",
    nameEn: "Boxing",
    nameAr: "الملاكمة",
    demandProfile: "combat",
    proteinPerKgBase: 1.8,
    fatShare: 0.25,
    performanceCalorieBonus: 240,
    summaryEn: "High-intensity rounds require quick glycogen recovery, sufficient protein, and steady hydration without extreme or unsafe weight-cutting.",
    summaryAr: "تحتاج جولات الملاكمة عالية الشدة إلى طاقة سريعة واستشفاء قوي بالبروتين وترطيب منتظم مع تجنّب خفض الوزن القاسي غير الآمن.",
    highlightsEn: [
      "Fuel sparring and bag rounds with quality carbohydrates.",
      "Prioritize post-session protein and fluid/electrolyte replenishment.",
      "Manage body weight gradually—never use extreme dehydration or crash cuts.",
    ],
    highlightsAr: [
      "ادعم جولات الملاكمة بكربوهيدرات جيدة قبل التمرين.",
      "ركّز على البروتين وتعويض السوائل والأملاح مباشرة بعد الحصة.",
      "أدر وزنك تدريجياً وبأمان، وتجنّب تماماً التجفيف القاسي أو الحميات القاسية.",
    ],
    safetyNoteEn: "Mizan never recommends rapid dehydration or extreme weight cutting. Work with a qualified sports dietitian for competition weight classes.",
    safetyNoteAr: "لا يوصي ميزان أبداً بالتجفيف السريع أو خفض الوزن القاسي؛ استشر مختص تغذية رياضية قبل أي منافسات وزنية.",
    defaultGoals: [
      { category: "sport_training", labelEn: "Boxing Rounds / Drills", labelAr: "تدريب وجولات الملاكمة", targetMinutes: 55 },
      { category: "strength", labelEn: "Combat Strength & Core", labelAr: "قوة وجذع للقتال", targetMinutes: 30 },
      { category: "cardio", labelEn: "Roadwork / Conditioning", labelAr: "كارديو وتكييف بدني", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  muay_thai: {
    id: "muay_thai",
    nameEn: "Muay Thai",
    nameAr: "المواي تاي",
    demandProfile: "combat",
    proteinPerKgBase: 1.8,
    fatShare: 0.24,
    performanceCalorieBonus: 260,
    summaryEn: "Full-body striking and clinch conditioning create high energy expenditure—focus on carbohydrates, recovery protein, and safe hydration.",
    summaryAr: "تستهلك تدريبات المواي تاي طاقة مرتفعة جداً لكامل الجسم؛ ركّز على الكربوهيدرات وبروتين الاستشفاء والترطيب الآمن.",
    highlightsEn: [
      "Support intense pad work and clinch rounds with adequate carbohydrates.",
      "Refuel protein and carbs promptly after hard sessions.",
      "Avoid unsafe rapid weight cuts; prioritize gradual, sustainable conditioning.",
    ],
    highlightsAr: [
      "ادعم جولات الضرب والكليتش بكربوهيدرات كافية.",
      "عوّض البروتين والكربوهيدرات بعد الحصص القوية لتقليل الإجهاد.",
      "تجنّب خفض الوزن السريع غير الآمن وحافظ على الترطيب المستمر.",
    ],
    safetyNoteEn: "Never use unsafe dehydration or extreme calorie restriction for fight weight. Consult a qualified sports professional.",
    safetyNoteAr: "تجنب التجفيف القاسي أو التقييد السعري الشديد؛ استشر مختصاً رياضياً لإدارة فئة الوزن بأمان.",
    defaultGoals: [
      { category: "sport_training", labelEn: "Muay Thai Pads / Technique", labelAr: "تدريب المواي تاي والتكنيك", targetMinutes: 60 },
      { category: "strength", labelEn: "Strength & Stability", labelAr: "قوة وثبات عضلي", targetMinutes: 30 },
      { category: "cardio", labelEn: "Conditioning / Jump Rope", labelAr: "كارديو وحبل قفز", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  martial_arts: {
    id: "martial_arts",
    nameEn: "Martial Arts",
    nameAr: "الفنون القتالية",
    demandProfile: "combat",
    proteinPerKgBase: 1.75,
    fatShare: 0.25,
    performanceCalorieBonus: 220,
    summaryEn: "Balanced anaerobic bursts, flexibility, and technique work thrive on steady carbohydrate energy, quality protein, and joint-friendly recovery.",
    summaryAr: "تجمع الفنون القتالية بين السرعة والمرونة والجهد المتقطع، وتحتاج لتوازن الكربوهيدرات والبروتين والاستشفاء المرن.",
    highlightsEn: [
      "Fuel technical and sparring classes with balanced carbs 2–3 hours prior.",
      "Include adequate protein and anti-inflammatory whole foods for recovery.",
      "Avoid crash dieting; sustain steady energy availability.",
    ],
    highlightsAr: [
      "ادعم حصص التدريب بكربوهيدرات متوازنة قبل الحصة بـ 2–3 ساعات.",
      "وفّر بروتيناً كافياً وأطعمة طبيعية غنية بالعناصر لدعم الاستشفاء.",
      "تجنب الحميات القاسية وحافظ على طاقة مستقرة.",
    ],
    safetyNoteEn: "Avoid unsafe weight-cutting methods; prioritize long-term athletic health.",
    safetyNoteAr: "تجنّب أساليب إنقاص الوزن غير الآمنة واجعل صحتك الرياضية أولوية.",
    defaultGoals: [
      { category: "sport_training", labelEn: "Martial Arts Practice", labelAr: "تدريب الفنون القتالية", targetMinutes: 55 },
      { category: "strength", labelEn: "Functional Strength", labelAr: "قوة وظيفية", targetMinutes: 30 },
      { category: "cardio", labelEn: "Conditioning & Mobility", labelAr: "لياقة ومرونة", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  gymnastics: {
    id: "gymnastics",
    nameEn: "Gymnastics",
    nameAr: "الجمباز",
    demandProfile: "skill_bodyweight",
    proteinPerKgBase: 1.8,
    fatShare: 0.25,
    performanceCalorieBonus: 200,
    summaryEn: "Precision bodyweight power and long skill sessions need nutrient-dense meals, reliable energy availability, and lean protein recovery.",
    summaryAr: "يحتاج الجمباز إلى قوة دقيقة وتركيز عالٍ عبر وجبات غنية بالعناصر وتوفر طاقة آمن وبروتين متوازن للاستشفاء.",
    highlightsEn: [
      "Keep energy availability adequate—under-fueling impairs skill control and recovery.",
      "Pair light carbs before skill practice with balanced post-session protein.",
      "Include calcium/micronutrient-rich whole foods for bone and tendon support.",
    ],
    highlightsAr: [
      "حافظ على كفاية الطاقة لأن نقص التغذية يضعف التحكم المهاري والاستشفاء.",
      "تناول كربوهيدرات خفيفة قبل التمرين وبروتيناً متوازناً بعده.",
      "أدرج أطعمة طبيعية غنية بالمعادن لدعم العظام والأوتار.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Gymnastics Skills", labelAr: "تدريب مهارات الجمباز", targetMinutes: 55 },
      { category: "strength", labelEn: "Core & Bodyweight Strength", labelAr: "قوة الجذع ووزن الجسم", targetMinutes: 35 },
      { category: "cardio", labelEn: "Flexibility & Mobility", labelAr: "مرونة وإطالة", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  tennis: {
    id: "tennis",
    nameEn: "Tennis",
    nameAr: "التنس",
    demandProfile: "team_mixed",
    proteinPerKgBase: 1.65,
    fatShare: 0.25,
    performanceCalorieBonus: 220,
    summaryEn: "Long rallies and repeated lateral sprints require carbohydrate endurance, hydration/electrolytes, and post-match protein recovery.",
    summaryAr: "تتطلب مباريات التنس الطويلة تحملاً بالكربوهيدرات وترطيباً مستمراً وبروتيناً لاستشفاء العضلات بعد اللعب.",
    highlightsEn: [
      "Eat a carb-rich meal 2–3 hours before matches and keep light snacks handy for long sets.",
      "Prioritize fluids and electrolytes during outdoor matches.",
      "Follow matches with a balanced protein + carbohydrate recovery meal.",
    ],
    highlightsAr: [
      "تناول وجبة غنية بالكربوهيدرات قبل المباراة بـ 2–3 ساعات مع سناك خفيف للمباريات الطويلة.",
      "اهتم بالترطيب والأملاح خصوصاً في الملاعب الخارجية.",
      "أنهِ التمرين بوجبة استشفاء تجمع البروتين والكربوهيدرات.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Tennis Court Practice", labelAr: "تدريب التنس على الملعب", targetMinutes: 60 },
      { category: "strength", labelEn: "Rotational & Leg Strength", labelAr: "قوة الجذع والساقين", targetMinutes: 30 },
      { category: "cardio", labelEn: "Footwork & Aerobic", labelAr: "حركة قدمين وكارديو", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  other: {
    id: "other",
    nameEn: "Other Sport",
    nameAr: "رياضة أخرى",
    demandProfile: "general",
    proteinPerKgBase: 1.65,
    fatShare: 0.25,
    performanceCalorieBonus: 180,
    summaryEn: "Balanced athletic nutrition matching your personal calorie, protein, carbohydrate, and recovery targets.",
    summaryAr: "تغذية رياضية متوازنة تناسب احتياجاتك اليومية من السعرات والبروتين والكربوهيدرات والاستشفاء.",
    highlightsEn: [
      "Match carbohydrate intake to your training intensity on active days.",
      "Hit your personalized protein target consistently across the day.",
      "Respect recovery days and daily hydration.",
    ],
    highlightsAr: [
      "اضبط كمية الكربوهيدرات وفق شدة التمرين في أيام النشاط.",
      "حافظ على بلوغ هدفك اليومي من البروتين بانتظام.",
      "احترم أيام الاستشفاء والترطيب اليومي.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Sport-Specific Training", labelAr: "تدريب رياضتك المخصصة", targetMinutes: 45 },
      { category: "strength", labelEn: "Resistance / Strength", labelAr: "تمارين المقاومة والقوة", targetMinutes: 30 },
      { category: "cardio", labelEn: "Cardio / Aerobic", labelAr: "كارديو / نشاط هوائي", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
  general_fitness: {
    id: "general_fitness",
    nameEn: "General Fitness (no specific sport)",
    nameAr: "لياقة عامة (بدون رياضة محددة)",
    demandProfile: "general",
    proteinPerKgBase: 1.6,
    fatShare: 0.26,
    performanceCalorieBonus: 120,
    summaryEn: "Sustainable whole-food nutrition supporting steady energy, body composition, and everyday health.",
    summaryAr: "تغذية متوازنة ومستدامة لدعم الطاقة اليومية وتكوين الجسم والصحة العامة.",
    highlightsEn: [
      "Build meals around lean protein, fiber-rich carbs, and healthy fats.",
      "Stay consistent with daily movement and moderate strength training.",
      "Keep hydration and sleep steady for better appetite and recovery.",
    ],
    highlightsAr: [
      "ابنِ وجباتك حول بروتين جيد، وكربوهيدرات غنية بالألياف، ودهون صحية.",
      "حافظ على استمرارية الحركة اليومية وتمارين المقاومة المتوسطة.",
      "انتظم في شرب الماء والنوم الجيد لدعم الاستشفاء والنشاط.",
    ],
    defaultGoals: [
      { category: "sport_training", labelEn: "Active Fitness Session", labelAr: "حصة لياقة بدنية", targetMinutes: 35 },
      { category: "strength", labelEn: "Resistance / Strength", labelAr: "تمارين المقاومة والقوة", targetMinutes: 30 },
      { category: "cardio", labelEn: "Cardio / Aerobic", labelAr: "كارديو / نشاط هوائي", targetMinutes: 25 },
      { category: "daily_movement", labelEn: "Daily Movement / Walking", labelAr: "الحركة اليومية والمشي", targetMinutes: 30 },
    ],
  },
};

export function normalizeSportId(raw?: string | null): SportId {
  const clean = (raw || "").trim().toLowerCase() as SportId;
  return (SPORT_IDS as readonly string[]).includes(clean) ? clean : "general_fitness";
}

export function getSportDefinition(raw?: string | null): SportDefinition {
  return SPORTS_CATALOG[normalizeSportId(raw)];
}

export function getDefaultActivityGoalsForSport(raw?: string | null): ActivityGoalConfig[] {
  return getSportDefinition(raw).defaultGoals.map((g) => ({ ...g }));
}

export interface CategorizedFoodItem {
  id: string;
  nameEn: string;
  nameAr: string | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  servingSizeGrams: number;
  isEstimated: boolean;
  reasonEn: string;
  reasonAr: string;
  timingEn: string;
  timingAr: string;
}

export interface PersonalizedFoodRecommendations {
  sport: {
    id: SportId;
    nameEn: string;
    nameAr: string;
    summaryEn: string;
    summaryAr: string;
    highlightsEn: string[];
    highlightsAr: string[];
    safetyNoteEn?: string;
    safetyNoteAr?: string;
  };
  categories: {
    recommended: CategorizedFoodItem[];
    alternatives: CategorizedFoodItem[];
    limit_context: CategorizedFoodItem[];
    pre_workout: CategorizedFoodItem[];
    post_workout: CategorizedFoodItem[];
    recovery: CategorizedFoodItem[];
  };
  contextDisclaimerEn: string;
  contextDisclaimerAr: string;
}

/**
 * Categorizes verified foods from Mizan's real Neon `foods` table into 6 contextual
 * sports-nutrition groups. Never fabricates nutrition values and never bans ordinary foods.
 */
export function buildPersonalizedFoodRecommendations(params: {
  foods: FoodRecord[];
  primarySport?: string | null;
  goal?: string | null;
  trainingIntensity?: string | null;
  targets: Pick<MacroTargets, "dailyCalorieTarget" | "dailyProteinTarget" | "dailyCarbsTarget" | "dailyFatTarget">;
}): PersonalizedFoodRecommendations {
  const sport = getSportDefinition(params.primarySport);
  const goal = params.goal || "maintain";
  const intensity = params.trainingIntensity || "moderate";

  // Only use foods with verified/present nutrition data (never fabricate NULL values!)
  // Exclude spices, condiments, seasonings, and inedible raw/dry staples from meal recommendations
  const NON_MEAL_INGREDIENT_RE =
    /\b(pepper|salt|spice|cumin|cinnamon|paprika|turmeric|oregano|thyme|sumac|cardamom|clove|nutmeg|ginger powder|garlic powder|baking powder|yeast|vinegar|bran|crude|raw\)|dry,\s*raw)\b|(فلفل أسود|ملح|كمون|قرفة|بهار|كركم|هيل|قرنفل|خميرة|بيكنج|نخالة|خل\s|نيء|نيئ|جاف، نيء)/i;

  const valid = params.foods.filter(
    (f) =>
      f.hasNutritionData &&
      f.calories !== null &&
      f.protein !== null &&
      f.carbs !== null &&
      f.fat !== null &&
      !NON_MEAL_INGREDIENT_RE.test(`${f.name} ${f.nameAr || ""}`)
  );

  const toItem = (
    f: FoodRecord,
    reasonEn: string,
    reasonAr: string,
    timingEn: string,
    timingAr: string
  ): CategorizedFoodItem => ({
    id: f.id,
    nameEn: f.name,
    nameAr: f.nameAr,
    calories: Math.round(f.calories!),
    protein: Math.round((f.protein ?? 0) * 10) / 10,
    carbs: Math.round((f.carbs ?? 0) * 10) / 10,
    fat: Math.round((f.fat ?? 0) * 10) / 10,
    fiber: f.fiber,
    servingSizeGrams: f.servingSizeGrams,
    isEstimated: f.isEstimated,
    reasonEn,
    reasonAr,
    timingEn,
    timingAr,
  });

  // Sort helpers preferring official non-estimated records first
  const byVerifiedThen = (scoreFn: (f: FoodRecord) => number) =>
    [...valid].sort((a, b) => {
      if (a.isEstimated !== b.isEstimated) return a.isEstimated ? 1 : -1;
      return scoreFn(b) - scoreFn(a);
    });

  // 1. Recommended Foods: high nutrient density aligned with sport demand & goal
  const recommendedPool = byVerifiedThen((f) => {
    const p = f.protein ?? 0;
    const c = f.carbs ?? 0;
    const fat = f.fat ?? 0;
    const cal = Math.max(1, f.calories ?? 1);
    const proteinDensity = (p * 4) / cal;
    const carbDensity = (c * 4) / cal;
    if (sport.demandProfile === "strength" || sport.demandProfile === "skill_bodyweight" || goal === "weight_loss") {
      return proteinDensity * 100 - (fat > 15 ? 20 : 0);
    }
    if (sport.demandProfile === "endurance" || sport.demandProfile === "team_mixed") {
      return proteinDensity * 55 + carbDensity * 45 - (fat > 18 ? 20 : 0);
    }
    return proteinDensity * 65 + (f.fiber ?? 0) * 2 - (fat > 18 ? 15 : 0);
  })
    .filter((f) => (f.protein ?? 0) >= 8 && (f.calories ?? 999) <= 360)
    .slice(0, 6)
    .map((f) =>
      toItem(
        f,
        `Provides ${f.protein}g protein & ${f.calories} kcal per 100g—fits your ${sport.nameEn} target (${params.targets.dailyProteinTarget}g protein/day).`,
        `يوفّر ${f.protein} غ بروتين و${Math.round(f.calories!)} سعرة لكل 100غ، ما يدعم هدفك في ${sport.nameAr} (${params.targets.dailyProteinTarget} غ بروتين/يوم).`,
        "Main meals (lunch or dinner)",
        "الوجبات الرئيسية (الغداء أو العشاء)"
      )
    );

  const usedIds = new Set(recommendedPool.map((x) => x.id));

  // 2. Suitable Alternatives: solid plant/dairy/balanced options not already in recommended
  const alternativesPool = byVerifiedThen((f) => (f.protein ?? 0) * 2 + (f.fiber ?? 0) * 3 - (f.fat ?? 0) * 0.5)
    .filter((f) => !usedIds.has(f.id) && (f.protein ?? 0) >= 5 && (f.calories ?? 999) <= 400)
    .slice(0, 5)
    .map((f) =>
      toItem(
        f,
        `Versatile swap (${f.protein}g protein, ${f.carbs}g carbs) when rotating meals for ${sport.nameEn}.`,
        `بديل مرن (${f.protein} غ بروتين، ${f.carbs} غ كارب) لتنويع وجباتك اليومية لرياضة ${sport.nameAr}.`,
        "Any balanced meal or snack",
        "أي وجبة متوازنة أو سناك"
      )
    );

  // 3. Pre-Workout Nutrition: carb-forward, lower fat/fiber for comfortable digestion before training
  const preWorkoutPool = byVerifiedThen((f) => (f.carbs ?? 0) * 2.5 - (f.fat ?? 0) * 3 - (f.fiber ?? 0) * 1.2)
    .filter((f) => (f.carbs ?? 0) >= 14 && (f.fat ?? 99) <= 8 && (f.calories ?? 0) >= 50 && (f.calories ?? 999) <= 380)
    .slice(0, 5)
    .map((f) =>
      toItem(
        f,
        `Easy-to-digest carbohydrates (${f.carbs}g carbs, low fat ${f.fat}g) to fuel ${intensity}-intensity ${sport.nameEn} sessions.`,
        `كربوهيدرات سهلة الهضم (${f.carbs} غ كارب، دهون منخفضة ${f.fat} غ) لتزويدك بالطاقة قبل تمرين ${sport.nameAr}.`,
        "60–150 minutes before training",
        "قبل التمرين بـ 60–150 دقيقة"
      )
    );

  // 4. Post-Workout Nutrition: strong protein + helpful carbs for muscle repair & glycogen refill
  const postWorkoutPool = byVerifiedThen((f) => (f.protein ?? 0) * 3 + (f.carbs ?? 0) * 0.8 - (f.fat ?? 0) * 1.2)
    .filter((f) => (f.protein ?? 0) >= 14 && (f.fat ?? 99) <= 14)
    .slice(0, 5)
    .map((f) =>
      toItem(
        f,
        `Rich in protein (${f.protein}g/100g) to support muscle repair after ${sport.nameEn}; pair with carbs toward your ${params.targets.dailyCarbsTarget}g target.`,
        `غني بالبروتين (${f.protein} غ/100غ) لدعم بناء واستشفاء العضلات بعد ${sport.nameAr}؛ يُفضّل دمجه مع كربوهيدرات مناسبة.`,
        "Within 1–2 hours after training",
        "خلال 1–2 ساعة بعد التمرين"
      )
    );

  // 5. Recovery Nutrition: balanced macros, fiber/micronutrient-supportive whole foods & dairy/fruits/legumes
  const recoveryPool = byVerifiedThen((f) => (f.fiber ?? 0) * 4 + (f.protein ?? 0) * 1.4 + (f.carbs ?? 0) * 0.6 - (f.fat ?? 0) * 0.4)
    .filter((f) => (f.calories ?? 0) >= 40 && (f.calories ?? 999) <= 350 && ((f.fiber ?? 0) >= 2.5 || (f.protein ?? 0) >= 6))
    .slice(0, 5)
    .map((f) =>
      toItem(
        f,
        `Supports overnight recovery and steady energy (${Math.round(f.calories!)} kcal, ${f.protein}g protein${f.fiber !== null ? `, ${f.fiber}g fiber` : ""}).`,
        `يدعم الاستشفاء وتجديد الطاقة (${Math.round(f.calories!)} سعرة، ${f.protein} غ بروتين${f.fiber !== null ? `، ${f.fiber} غ ألياف` : ""}).`,
        "Evening recovery meal or rest days",
        "وجبة الاستشفاء المسائية أو أيام الراحة"
      )
    );

  // 6. Foods to Limit Depending on Context (NEVER forbidden — explain portion & timing context!)
  const limitContextPool = byVerifiedThen((f) => (f.calories ?? 0) + (f.fat ?? 0) * 12)
    .filter((f) => (f.calories ?? 0) >= 380 && (f.fat ?? 0) >= 16)
    .slice(0, 5)
    .map((f) =>
      toItem(
        f,
        `Energy-dense (${Math.round(f.calories!)} kcal, ${f.fat}g fat per 100g). Not forbidden—best kept in mindful portions or away from right before ${sport.nameEn} training.`,
        `عالي الكثافة السعرية (${Math.round(f.calories!)} سعرة، ${f.fat} غ دهون/100غ). ليس ممنوعاً، لكن يُفضّل تناوله بحصة مدروسة وبعيداً عن وقت ما قبل تمرين ${sport.nameAr}.`,
        goal === "muscle_gain" || goal === "performance"
          ? "Useful in measured portions on high-volume days; avoid immediately pre-workout"
          : "Enjoy occasionally in measured portions within your daily calorie budget",
        goal === "muscle_gain" || goal === "performance"
          ? "مناسب بحصة محسوبة في أيام التمرين العالي، وبعيداً عن ما قبل التمرين مباشرة"
          : "يمكن تناوله أحياناً بحصة محسوبة ضمن ميزانية سعراتك اليومية"
      )
    );

  return {
    sport: {
      id: sport.id,
      nameEn: sport.nameEn,
      nameAr: sport.nameAr,
      summaryEn: sport.summaryEn,
      summaryAr: sport.summaryAr,
      highlightsEn: sport.highlightsEn,
      highlightsAr: sport.highlightsAr,
      safetyNoteEn: sport.safetyNoteEn,
      safetyNoteAr: sport.safetyNoteAr,
    },
    categories: {
      recommended: recommendedPool,
      alternatives: alternativesPool,
      limit_context: limitContextPool,
      pre_workout: preWorkoutPool,
      post_workout: postWorkoutPool,
      recovery: recoveryPool,
    },
    contextDisclaimerEn:
      "All values come directly from Mizan's food database (per 100g). No ordinary food is permanently forbidden—portions and timing adapt to your goals.",
    contextDisclaimerAr:
      "جميع القيم الغذائية مأخوذة مباشرة من قاعدة بيانات ميزان (لكل 100 غرام). لا يوجد طعام عادي ممنوع نهائياً؛ التوقيت والحصة هما الأساس.",
  };
}

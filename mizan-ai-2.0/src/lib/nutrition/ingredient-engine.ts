import { z } from "zod";
import {
  normalizeArabicText,
  normalizeEnglishText,
  type FoodRecord,
  type FoodSearchResolution,
} from "./food-engine";
import { scaleNutrients } from "./calculator";

/**
 * Stage A — Food Recognition Classification
 */
export type FoodRecognitionCategory =
  | "VERIFIED_DATABASE_FOOD"
  | "DATABASE_FOOD_WITH_POSSIBLE_VARIANTS"
  | "KNOWN_FOOD_NOT_IN_DATABASE"
  | "UNKNOWN_OR_AMBIGUOUS_FOOD"
  | "USER_DEFINED_RECIPE";

/**
 * Stage E — Confidence & Transparency Classification
 */
export type NutritionConfidence =
  | "VERIFIED"
  | "CALCULATED"
  | "ESTIMATED"
  | "INSUFFICIENT_INFORMATION";

export const INGREDIENT_STATES = [
  "raw",
  "cooked",
  "dry",
  "fried",
  "grilled",
  "baked",
  "boiled",
  "unknown",
] as const;

export const INGREDIENT_ROLES = [
  "base",
  "protein",
  "oil_fat",
  "sauce",
  "topping",
  "side",
  "beverage",
  "dessert",
] as const;

const nullablePositiveNum = (max: number) =>
  z.preprocess(
    (v) => {
      if (v === null || v === undefined || v === "" || v === "null") return null;
      if (typeof v === "string") {
        const cleaned = Number(v.replace(/[^\d.]/g, ""));
        return Number.isFinite(cleaned) ? cleaned : null;
      }
      return v;
    },
    z.number().finite().min(0).max(max).nullable().optional().catch(null)
  );

export const ingredientInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantityGrams: nullablePositiveNum(5000),
  unit: z.string().trim().max(40).nullable().optional().catch(null),
  unitCount: nullablePositiveNum(100),
  state: z.enum(INGREDIENT_STATES).optional().default("unknown").catch("unknown"),
  role: z.enum(INGREDIENT_ROLES).optional().default("base").catch("base"),
  isApproximate: z.boolean().optional().default(false).catch(false),
});

export type IngredientInput = z.infer<typeof ingredientInputSchema>;

export const recipeCalculationInputSchema = z.object({
  dishName: z.string().trim().min(1).max(160),
  ingredients: z.array(ingredientInputSchema).min(1).max(30),
  servings: z.number().finite().min(0.25).max(50).nullable().optional(),
  totalRecipeWeightGrams: z.number().finite().min(10).max(20000).nullable().optional(),
  consumedWeightGrams: z.number().finite().min(5).max(5000).nullable().optional(),
  isApproximateRecipe: z.boolean().optional().default(false),
  unknownFactors: z.array(z.string().trim().max(100)).max(10).optional(),
});

export type RecipeCalculationInput = z.infer<typeof recipeCalculationInputSchema>;

export interface EstimatedNutritionRange {
  caloriesLow: number;
  caloriesHigh: number;
  proteinLow: number;
  proteinHigh: number;
  carbsLow: number;
  carbsHigh: number;
  fatLow: number;
  fatHigh: number;
  spreadPct: number;
  unknownFactors: string[];
}

export interface IngredientBreakdownItem {
  name: string;
  matchedName: string | null;
  quantityGrams: number;
  state: (typeof INGREDIENT_STATES)[number];
  role: (typeof INGREDIENT_ROLES)[number];
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  source: "verified_db" | "reference_table" | "unresolved";
  quantityEstimated: boolean;
}

export interface RecipeCalculationResult {
  dishName: string;
  confidence: NutritionConfidence;
  source: "verified_db" | "calculated" | "estimate";
  totals: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number | null;
    portionGrams: number;
  } | null;
  totalRecipeTotals: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number | null;
    totalWeightGrams: number;
  } | null;
  estimatedRange: EstimatedNutritionRange | null;
  servingsApplied: number;
  consumedRatio: number;
  breakdown: IngredientBreakdownItem[];
  unresolvedIngredients: string[];
  usedDbCount: number;
  usedReferenceCount: number;
  uncertaintyNoteAr: string;
  uncertaintyNoteEn: string;
}

interface ReferenceNutrientEntry {
  id: string;
  nameEn: string;
  nameAr: string;
  aliases: string[];
  state?: "raw" | "cooked" | "dry" | "fried" | "grilled" | "baked" | "boiled" | "any";
  calories: number; // per 100g
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  defaultUnitGrams?: number; // typical single unit weight (e.g., 1 egg = 50g, 1 tbsp oil = 14g)
}

/**
 * Curated evidence-based USDA / regional cooking ingredient reference table (per 100g).
 * Used ONLY as Tier-2 fallback when an ingredient is not found in MIZANA's verified 572-food DB.
 * Explicitly distinguishes dry vs cooked grains and raw vs cooked vs fried proteins.
 */
const INGREDIENT_REFERENCE_TABLE: ReferenceNutrientEntry[] = [
  // Grains & Rice (Dry vs Cooked explicitly separated!)
  {
    id: "ref-rice-cooked",
    nameEn: "Cooked White / Basmati Rice",
    nameAr: "أرز مطبوخ",
    aliases: ["cooked rice", "basmati rice cooked", "white rice", "basmati rice", "rice", "رز", "أرز", "ارز", "رز بسمتي", "رز مطبوخ", "أرز مطبوخ", "ارز بسمتي"],
    state: "cooked",
    calories: 130,
    protein: 2.7,
    carbs: 28.2,
    fat: 0.3,
    fiber: 0.4,
    defaultUnitGrams: 158,
  },
  {
    id: "ref-rice-dry",
    nameEn: "Dry Uncooked Rice",
    nameAr: "أرز جاف غير مطبوخ",
    aliases: ["rice", "white rice", "basmati rice", "dry rice", "uncooked rice", "raw rice", "رز", "أرز", "ارز", "رز جاف", "أرز جاف", "رز ني", "رز غير مطبوخ"],
    state: "dry",
    calories: 360,
    protein: 7.1,
    carbs: 79.0,
    fat: 0.7,
    fiber: 1.3,
    defaultUnitGrams: 185,
  },
  {
    id: "ref-bulgur-cooked",
    nameEn: "Cooked Bulgur",
    nameAr: "برغل مطبوخ",
    aliases: ["bulgur", "burghul", "برغل", "برغل مطبوخ"],
    state: "cooked",
    calories: 83,
    protein: 3.1,
    carbs: 18.6,
    fat: 0.2,
    fiber: 4.5,
    defaultUnitGrams: 182,
  },
  {
    id: "ref-freekeh-cooked",
    nameEn: "Cooked Freekeh",
    nameAr: "فريكة مطبوخة",
    aliases: ["freekeh", "frikeh", "فريكة", "فريكه"],
    state: "cooked",
    calories: 141,
    protein: 5.0,
    carbs: 28.5,
    fat: 0.8,
    fiber: 4.5,
    defaultUnitGrams: 170,
  },
  {
    id: "ref-pasta-cooked",
    nameEn: "Cooked Pasta / Noodles",
    nameAr: "معكرونة مطبوخة",
    aliases: ["pasta", "spaghetti", "macaroni", "noodles", "معكرونة", "مكرونة", "باستا", "سباغيتي"],
    state: "cooked",
    calories: 158,
    protein: 5.8,
    carbs: 30.9,
    fat: 0.9,
    fiber: 1.8,
    defaultUnitGrams: 140,
  },
  {
    id: "ref-pasta-dry",
    nameEn: "Dry Pasta",
    nameAr: "معكرونة جافة",
    aliases: ["pasta", "spaghetti", "macaroni", "dry pasta", "uncooked pasta", "معكرونة", "مكرونة", "باستا", "معكرونة جافة", "مكرونة نيئة"],
    state: "dry",
    calories: 371,
    protein: 13.0,
    carbs: 74.7,
    fat: 1.5,
    fiber: 3.2,
    defaultUnitGrams: 100,
  },
  {
    id: "ref-bread-pita",
    nameEn: "Arabic Pita Bread",
    nameAr: "خبز عربي",
    aliases: ["pita", "arabic bread", "bread", "flatbread", "خبز", "خبز عربي", "رغيف خبز", "عيش"],
    state: "any",
    calories: 275,
    protein: 9.1,
    carbs: 55.7,
    fat: 1.2,
    fiber: 2.2,
    defaultUnitGrams: 60,
  },
  {
    id: "ref-flour",
    nameEn: "Wheat Flour",
    nameAr: "طحين قمح",
    aliases: ["flour", "wheat flour", "طحين", "دقيق"],
    state: "dry",
    calories: 364,
    protein: 10.3,
    carbs: 76.3,
    fat: 1.0,
    fiber: 2.7,
    defaultUnitGrams: 120,
  },
  // Proteins (Raw vs Cooked vs Fried explicitly separated!)
  {
    id: "ref-chicken-cooked",
    nameEn: "Cooked Chicken Breast / Meat",
    nameAr: "دجاج مطبوخ / مشوي",
    aliases: ["chicken", "chicken breast", "grilled chicken", "boiled chicken", "roast chicken", "دجاج", "فراخ", "صدر دجاج", "دجاج مشوي", "دجاج مسلوق", "دجاج مطبوخ"],
    state: "cooked",
    calories: 165,
    protein: 31.0,
    carbs: 0.0,
    fat: 3.6,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-chicken-raw",
    nameEn: "Raw Chicken Breast",
    nameAr: "دجاج نيء",
    aliases: ["chicken", "chicken breast", "raw chicken", "raw chicken breast", "دجاج", "صدر دجاج", "دجاج ني", "دجاج نيء", "صدر دجاج ني"],
    state: "raw",
    calories: 120,
    protein: 22.5,
    carbs: 0.0,
    fat: 2.6,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-chicken-fried",
    nameEn: "Fried Chicken",
    nameAr: "دجاج مقلي",
    aliases: ["chicken", "fried chicken", "crispy chicken", "دجاج", "دجاج مقلي", "فراخ مقلية", "بروستد"],
    state: "fried",
    calories: 246,
    protein: 21.0,
    carbs: 10.0,
    fat: 13.5,
    fiber: 0.4,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-chicken-thigh-cooked",
    nameEn: "Cooked Chicken Thigh",
    nameAr: "فخذ دجاج مطبوخ",
    aliases: ["chicken thigh", "فخذ دجاج", "افخاذ دجاج", "ورك دجاج"],
    state: "cooked",
    calories: 209,
    protein: 26.0,
    carbs: 0.0,
    fat: 10.9,
    fiber: 0.0,
    defaultUnitGrams: 120,
  },
  {
    id: "ref-beef-cooked",
    nameEn: "Cooked Beef / Minced Beef",
    nameAr: "لحم بقري مطبوخ",
    aliases: ["beef", "minced beef", "ground beef", "steak", "meat", "لحم", "لحمة", "لحم بقري", "لحمة مفرومة", "لحم مطبوخ"],
    state: "cooked",
    calories: 250,
    protein: 26.0,
    carbs: 0.0,
    fat: 15.0,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-beef-raw",
    nameEn: "Raw Beef",
    nameAr: "لحم بقري نيء",
    aliases: ["beef", "meat", "raw beef", "raw meat", "لحم", "لحمة", "لحم ني", "لحم نيء", "لحمة نيئة"],
    state: "raw",
    calories: 185,
    protein: 20.0,
    carbs: 0.0,
    fat: 11.5,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-lamb-cooked",
    nameEn: "Cooked Lamb",
    nameAr: "لحم غنم / خروف مطبوخ",
    aliases: ["lamb", "mutton", "لحم غنم", "لحم خروف", "خروف", "غنم"],
    state: "cooked",
    calories: 282,
    protein: 25.0,
    carbs: 0.0,
    fat: 19.5,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-fish-cooked",
    nameEn: "Cooked White Fish",
    nameAr: "سمك مطبوخ",
    aliases: ["fish", "white fish", "cod", "sea bass", "سمك", "سمك مشوي", "فيليه سمك"],
    state: "cooked",
    calories: 135,
    protein: 24.0,
    carbs: 0.0,
    fat: 3.5,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-salmon-cooked",
    nameEn: "Cooked Salmon",
    nameAr: "سلمون مطبوخ",
    aliases: ["salmon", "سلمون"],
    state: "cooked",
    calories: 206,
    protein: 22.1,
    carbs: 0.0,
    fat: 12.4,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-shrimp-cooked",
    nameEn: "Cooked Shrimp",
    nameAr: "جمبري / قريدس مطبوخ",
    aliases: ["shrimp", "prawns", "جمبري", "قريدس", "روبيان"],
    state: "cooked",
    calories: 99,
    protein: 24.0,
    carbs: 0.2,
    fat: 0.3,
    fiber: 0.0,
    defaultUnitGrams: 120,
  },
  {
    id: "ref-egg",
    nameEn: "Whole Egg",
    nameAr: "بيض",
    aliases: ["egg", "eggs", "boiled egg", "بيض", "بيضة", "بيض مسلوق"],
    state: "any",
    calories: 155,
    protein: 13.0,
    carbs: 1.1,
    fat: 11.0,
    fiber: 0.0,
    defaultUnitGrams: 50,
  },
  // Legumes
  {
    id: "ref-lentils-cooked",
    nameEn: "Cooked Lentils",
    nameAr: "عدس مطبوخ",
    aliases: ["lentils", "cooked lentils", "عدس", "عدس مطبوخ"],
    state: "cooked",
    calories: 116,
    protein: 9.0,
    carbs: 20.1,
    fat: 0.4,
    fiber: 7.9,
    defaultUnitGrams: 198,
  },
  {
    id: "ref-chickpeas-cooked",
    nameEn: "Cooked Chickpeas",
    nameAr: "حمص حب مطبوخ",
    aliases: ["chickpeas", "garbanzo", "حمص حب", "حمص مسلوق"],
    state: "cooked",
    calories: 164,
    protein: 8.9,
    carbs: 27.4,
    fat: 2.6,
    fiber: 7.6,
    defaultUnitGrams: 164,
  },
  // Oils, Ghee & Fats (Critical for accurate homemade cooking calories!)
  {
    id: "ref-olive-oil",
    nameEn: "Olive Oil",
    nameAr: "زيت زيتون",
    aliases: ["olive oil", "زيت زيتون"],
    state: "any",
    calories: 884,
    protein: 0.0,
    carbs: 0.0,
    fat: 100.0,
    fiber: 0.0,
    defaultUnitGrams: 14,
  },
  {
    id: "ref-cooking-oil",
    nameEn: "Vegetable / Cooking Oil",
    nameAr: "زيت نباتي / طبخ",
    aliases: ["oil", "vegetable oil", "sunflower oil", "canola oil", "cooking oil", "زيت", "زيت نباتي", "زيت قلي", "زيت طبخ"],
    state: "any",
    calories: 884,
    protein: 0.0,
    carbs: 0.0,
    fat: 100.0,
    fiber: 0.0,
    defaultUnitGrams: 14,
  },
  {
    id: "ref-ghee",
    nameEn: "Ghee (Clarified Butter)",
    nameAr: "سمنة / سمن بلدي",
    aliases: ["ghee", "clarified butter", "samneh", "سمن", "سمنة", "سمنه", "سمن بلدي"],
    state: "any",
    calories: 900,
    protein: 0.0,
    carbs: 0.0,
    fat: 100.0,
    fiber: 0.0,
    defaultUnitGrams: 14,
  },
  {
    id: "ref-butter",
    nameEn: "Butter",
    nameAr: "زبدة",
    aliases: ["butter", "زبدة", "زبده"],
    state: "any",
    calories: 717,
    protein: 0.9,
    carbs: 0.1,
    fat: 81.1,
    fiber: 0.0,
    defaultUnitGrams: 14,
  },
  // Dairy, Sauces & Dressings
  {
    id: "ref-yogurt",
    nameEn: "Plain Yogurt",
    nameAr: "لبن زبادي",
    aliases: ["yogurt", "yoghurt", "raita", "لبن", "زبادي", "لبن زبادي", "روب"],
    state: "any",
    calories: 61,
    protein: 3.5,
    carbs: 4.7,
    fat: 3.3,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-jameed",
    nameEn: "Jameed / Yogurt Sauce",
    nameAr: "جميد / لبن مطبوخ",
    aliases: ["jameed", "جميد", "لبن جميد", "صوص لبن"],
    state: "any",
    calories: 115,
    protein: 9.0,
    carbs: 6.5,
    fat: 6.0,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-cream",
    nameEn: "Cooking Cream / Heavy Cream",
    nameAr: "كريمة طبخ / قشطة",
    aliases: ["cream", "heavy cream", "cooking cream", "ashta", "كريمة", "كريمه", "كريمة طبخ", "قشطة", "قشطه"],
    state: "any",
    calories: 292,
    protein: 2.4,
    carbs: 3.2,
    fat: 30.0,
    fiber: 0.0,
    defaultUnitGrams: 30,
  },
  {
    id: "ref-cheese",
    nameEn: "Cheese (Mozzarella / Cheddar / White)",
    nameAr: "جبنة",
    aliases: ["cheese", "mozzarella", "cheddar", "halloumi", "akkawi", "جبن", "جبنة", "جبنه", "موزاريلا", "شيدر"],
    state: "any",
    calories: 300,
    protein: 22.0,
    carbs: 2.2,
    fat: 22.5,
    fiber: 0.0,
    defaultUnitGrams: 30,
  },
  {
    id: "ref-tahini",
    nameEn: "Tahini (Sesame Paste)",
    nameAr: "طحينة / طرطور",
    aliases: ["tahini", "tahina", "tarator", "طحينة", "طحينه", "طرطور"],
    state: "any",
    calories: 595,
    protein: 17.0,
    carbs: 21.2,
    fat: 53.8,
    fiber: 9.3,
    defaultUnitGrams: 15,
  },
  {
    id: "ref-tomato-sauce",
    nameEn: "Tomato Sauce / Paste",
    nameAr: "صلصة طماطم / رب البندورة",
    aliases: ["tomato sauce", "tomato paste", "marinara", "صلصة طماطم", "صلصة بندورة", "رب البندورة", "صوص طماطم"],
    state: "any",
    calories: 45,
    protein: 1.8,
    carbs: 9.5,
    fat: 0.4,
    fiber: 2.0,
    defaultUnitGrams: 60,
  },
  {
    id: "ref-mayo",
    nameEn: "Mayonnaise / Garlic Toum",
    nameAr: "مايونيز / ثومية",
    aliases: ["mayonnaise", "mayo", "toum", "garlic sauce", "مايونيز", "ثومية", "تومية", "ثوميه"],
    state: "any",
    calories: 680,
    protein: 1.0,
    carbs: 0.6,
    fat: 75.0,
    fiber: 0.0,
    defaultUnitGrams: 15,
  },
  // Vegetables & Starches
  {
    id: "ref-potato-cooked",
    nameEn: "Boiled / Baked Potato",
    nameAr: "بطاطا مسلوقة / مشوية",
    aliases: ["potato", "potatoes", "boiled potato", "بطاطا", "بطاطس", "بطاطا مسلوقة", "بطاطا مشوية"],
    state: "cooked",
    calories: 87,
    protein: 1.9,
    carbs: 20.1,
    fat: 0.1,
    fiber: 1.8,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-potato-fried",
    nameEn: "Fried Potato / Fries",
    nameAr: "بطاطا مقلية",
    aliases: ["potato", "potatoes", "fried potato", "french fries", "fries", "بطاطا", "بطاطس", "بطاطا مقلية", "بطاطس مقلية"],
    state: "fried",
    calories: 312,
    protein: 3.4,
    carbs: 41.4,
    fat: 14.7,
    fiber: 3.8,
    defaultUnitGrams: 120,
  },
  {
    id: "ref-onion",
    nameEn: "Onion",
    nameAr: "بصل",
    aliases: ["onion", "onions", "fried onion", "بصل", "بصلة", "بصل مقلي"],
    state: "any",
    calories: 40,
    protein: 1.1,
    carbs: 9.3,
    fat: 0.1,
    fiber: 1.7,
    defaultUnitGrams: 80,
  },
  {
    id: "ref-tomato",
    nameEn: "Tomato",
    nameAr: "طماطم / بندورة",
    aliases: ["tomato", "tomatoes", "طماطم", "بندورة", "بندوره"],
    state: "any",
    calories: 18,
    protein: 0.9,
    carbs: 3.9,
    fat: 0.2,
    fiber: 1.2,
    defaultUnitGrams: 100,
  },
  {
    id: "ref-mixed-veg",
    nameEn: "Mixed Vegetables",
    nameAr: "خضار مشكلة",
    aliases: ["vegetables", "veggies", "mixed vegetables", "salad", "eggplant", "zucchini", "cauliflower", "peas", "carrots", "خضار", "خضروات", "خضار مشكلة", "باذنجان", "كوسا", "قرنبيط", "زهرة", "بازلاء", "جزر", "ملوخية"],
    state: "any",
    calories: 42,
    protein: 2.0,
    carbs: 8.5,
    fat: 0.3,
    fiber: 3.0,
    defaultUnitGrams: 100,
  },
  // Nuts, Dried Fruits & Sweets
  {
    id: "ref-nuts",
    nameEn: "Mixed Nuts (Almonds / Pine Nuts / Cashews)",
    nameAr: "مكسرات (لوز / صنوبر / كاجو)",
    aliases: ["nuts", "almonds", "pine nuts", "cashews", "pistachios", "walnuts", "مكسرات", "لوز", "صنوبر", "كاجو", "فستق", "جوز"],
    state: "any",
    calories: 607,
    protein: 20.0,
    carbs: 21.0,
    fat: 54.0,
    fiber: 7.0,
    defaultUnitGrams: 15,
  },
  {
    id: "ref-raisins",
    nameEn: "Raisins",
    nameAr: "زبيب",
    aliases: ["raisins", "زبيب"],
    state: "any",
    calories: 299,
    protein: 3.1,
    carbs: 79.2,
    fat: 0.5,
    fiber: 3.7,
    defaultUnitGrams: 15,
  },
  {
    id: "ref-sugar-syrup",
    nameEn: "Sugar / Sweet Syrup (Qater)",
    nameAr: "سكر / قطر",
    aliases: ["sugar", "syrup", "qater", "honey", "سكر", "قطر", "شيرة", "عسل"],
    state: "any",
    calories: 320,
    protein: 0.0,
    carbs: 80.0,
    fat: 0.0,
    fiber: 0.0,
    defaultUnitGrams: 15,
  },
  {
    id: "ref-milk",
    nameEn: "Whole Milk",
    nameAr: "حليب",
    aliases: ["milk", "whole milk", "حليب", "لبن حليب"],
    state: "any",
    calories: 61,
    protein: 3.2,
    carbs: 4.8,
    fat: 3.3,
    fiber: 0.0,
    defaultUnitGrams: 240,
  },
  {
    id: "ref-spices",
    nameEn: "Spices & Herbs (Biryani Masala / Salt / Pepper)",
    nameAr: "بهارات وتوابل",
    aliases: ["spices", "masala", "biryani masala", "curry powder", "herbs", "salt", "pepper", "garlic", "ginger", "بهارات", "توابل", "بهار", "ملح", "فلفل", "ثوم", "زنجبيل", "هيل", "زعفران"],
    state: "any",
    calories: 250,
    protein: 10.0,
    carbs: 50.0,
    fat: 8.0,
    fiber: 20.0,
    defaultUnitGrams: 5,
  },
  // Levantine & Regional Specialties (Zaatar spice vs Manoushe, Maamoul variants, Mezza)
  {
    id: "ref-zaatar-spice",
    nameEn: "Zaatar Spice Mixture (Dry)",
    nameAr: "خلطة زعتر جافة",
    aliases: ["zaatar", "za'atar", "zaatar spice", "thyme mix", "زعتر", "خلطة زعتر", "زعتر ناشف", "زعتر بالسمسم"],
    state: "dry",
    calories: 276,
    protein: 9.0,
    carbs: 38.0,
    fat: 12.0,
    fiber: 14.0,
    defaultUnitGrams: 6,
  },
  {
    id: "ref-zaatar-manoushe",
    nameEn: "Zaatar Manoushe",
    nameAr: "منقوشة زعتر",
    aliases: ["zaatar manoushe", "manoushe zaatar", "manaeesh zaatar", "منقوشة زعتر", "منقوشه زعتر", "مناقيش زعتر"],
    state: "baked",
    calories: 295,
    protein: 8.2,
    carbs: 39.0,
    fat: 11.8,
    fiber: 3.1,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-manoushe-dough",
    nameEn: "Baked Flatbread / Manoushe Dough",
    nameAr: "عجينة منقوشة / عجينة خبز",
    aliases: [
      "manoushe dough",
      "flatbread dough",
      "pizza dough",
      "bread dough",
      "pastry dough",
      "baked dough",
      "dough",
      "عجينة منقوشة",
      "عجينة منقوشه",
      "عجينة مناقيش",
      "عجينة فطائر",
      "عجينة بيتزا",
      "عجينة خبز",
      "عجينة",
      "عجينه",
      "عجين",
    ],
    state: "baked",
    calories: 270,
    protein: 8.5,
    carbs: 52.0,
    fat: 2.5,
    fiber: 2.2,
    defaultUnitGrams: 120,
  },
  {
    id: "ref-maamoul-date",
    nameEn: "Date-Filled Maamoul",
    nameAr: "معمول بالتمر",
    aliases: ["date maamoul", "maamoul date", "maamoul", "معمول تمر", "معمول بالتمر", "معمول عجوة", "معمول"],
    state: "baked",
    calories: 380,
    protein: 5.5,
    carbs: 58.0,
    fat: 14.5,
    fiber: 3.5,
    defaultUnitGrams: 45,
  },
  {
    id: "ref-maamoul-walnut",
    nameEn: "Walnut-Filled Maamoul",
    nameAr: "معمول بالجوز",
    aliases: ["walnut maamoul", "maamoul walnut", "معمول جوز", "معمول بالجوز"],
    state: "baked",
    calories: 435,
    protein: 6.8,
    carbs: 48.0,
    fat: 24.0,
    fiber: 3.0,
    defaultUnitGrams: 45,
  },
  {
    id: "ref-maamoul-pistachio",
    nameEn: "Pistachio-Filled Maamoul",
    nameAr: "معمول بالفستق الحلبي",
    aliases: ["pistachio maamoul", "maamoul pistachio", "معمول فستق", "معمول بالفستق", "معمول فستق حلبي"],
    state: "baked",
    calories: 445,
    protein: 8.0,
    carbs: 46.0,
    fat: 25.5,
    fiber: 3.2,
    defaultUnitGrams: 45,
  },
  {
    id: "ref-hummus",
    nameEn: "Hummus Dip",
    nameAr: "حمص بالطحينة",
    aliases: ["hummus", "hommos", "حمص", "حمص بالطحينة", "حمص بطحينة"],
    state: "any",
    calories: 166,
    protein: 7.9,
    carbs: 14.3,
    fat: 9.6,
    fiber: 6.0,
    defaultUnitGrams: 30,
  },
  {
    id: "ref-moutabbal",
    nameEn: "Moutabbal / Baba Ganoush",
    nameAr: "متبل باذنجان",
    aliases: ["moutabbal", "mutabbal", "baba ganoush", "متبل", "متبل باذنجان", "بابا غنوج"],
    state: "any",
    calories: 130,
    protein: 3.5,
    carbs: 10.0,
    fat: 9.0,
    fiber: 3.0,
    defaultUnitGrams: 30,
  },
  {
    id: "ref-labneh",
    nameEn: "Labneh",
    nameAr: "لبنة",
    aliases: ["labneh", "labne", "لبنة", "لبنه"],
    state: "any",
    calories: 154,
    protein: 6.8,
    carbs: 4.5,
    fat: 12.0,
    fiber: 0.0,
    defaultUnitGrams: 30,
  },
  {
    id: "ref-knafeh",
    nameEn: "Knafeh (Cheese / Ashta)",
    nameAr: "كنافة",
    aliases: ["knafeh", "kunafa", "knefe", "كنافة", "كنافه", "كنافة بالجبنة", "كنافة بالقشطة"],
    state: "baked",
    calories: 350,
    protein: 9.0,
    carbs: 44.0,
    fat: 15.5,
    fiber: 1.0,
    defaultUnitGrams: 120,
  },
  {
    id: "ref-saj-bread",
    nameEn: "Saj / Markouk Flatbread",
    nameAr: "خبز صاج / مرقوق",
    aliases: ["saj bread", "markouk", "saj", "خبز صاج", "صاج", "خبز مرقوق", "مرقوق"],
    state: "baked",
    calories: 275,
    protein: 9.0,
    carbs: 55.0,
    fat: 1.5,
    fiber: 2.5,
    defaultUnitGrams: 70,
  },
  // Beverages & Diet vs Regular Products
  {
    id: "ref-water",
    nameEn: "Water",
    nameAr: "ماء",
    aliases: ["water", "sparkling water", "ماء", "مي", "مياه", "ماي"],
    state: "any",
    calories: 0,
    protein: 0.0,
    carbs: 0.0,
    fat: 0.0,
    fiber: 0.0,
    defaultUnitGrams: 250,
  },
  {
    id: "ref-cola-regular",
    nameEn: "Regular Soft Drink / Cola",
    nameAr: "مشروب غازي / كولا عادية",
    aliases: ["cola", "coca cola", "coke", "pepsi", "soda", "soft drink", "regular cola", "كولا", "كولا عادية", "بيبسي", "مشروب غازي", "سفن اب", "ميرندا"],
    state: "any",
    calories: 42,
    protein: 0.0,
    carbs: 10.6,
    fat: 0.0,
    fiber: 0.0,
    defaultUnitGrams: 330,
  },
  {
    id: "ref-cola-diet",
    nameEn: "Diet / Zero-Sugar Soft Drink",
    nameAr: "كولا دايت / زيرو سكر",
    aliases: ["diet cola", "coca cola zero", "coke zero", "diet coke", "diet pepsi", "pepsi zero", "zero sugar soda", "كولا دايت", "كولا زيرو", "بيبسي دايت", "دايت كولا", "مشروب غازي دايت", "خالي من السكر"],
    state: "any",
    calories: 0,
    protein: 0.0,
    carbs: 0.0,
    fat: 0.0,
    fiber: 0.0,
    defaultUnitGrams: 330,
  },
  {
    id: "ref-orange-juice-fresh",
    nameEn: "Fresh Squeezed Orange Juice",
    nameAr: "عصير برتقال طبيعي",
    aliases: ["fresh orange juice", "orange juice", "natural juice", "عصير برتقال طبيعي", "عصير برتقال", "عصير طبيعي"],
    state: "any",
    calories: 45,
    protein: 0.7,
    carbs: 10.4,
    fat: 0.2,
    fiber: 0.2,
    defaultUnitGrams: 240,
  },
  {
    id: "ref-juice-packaged",
    nameEn: "Packaged Sweetened Juice",
    nameAr: "عصير جاهز / معلب",
    aliases: ["packaged juice", "boxed juice", "sweetened juice", "mango juice", "apple juice", "عصير جاهز", "عصير معلب", "عصير علبة"],
    state: "any",
    calories: 54,
    protein: 0.3,
    carbs: 13.2,
    fat: 0.0,
    fiber: 0.0,
    defaultUnitGrams: 250,
  },
  {
    id: "ref-coffee-plain",
    nameEn: "Black / Arabic Coffee or Unsweetened Tea",
    nameAr: "قهوة سادة أو شاي بدون سكر",
    aliases: ["black coffee", "arabic coffee", "turkish coffee", "espresso", "unsweetened tea", "tea", "green tea", "coffee", "قهوة", "قهوة سادة", "قهوة عربية", "اسبريسو", "شاي", "شاي بدون سكر", "شاي أخضر"],
    state: "any",
    calories: 2,
    protein: 0.1,
    carbs: 0.3,
    fat: 0.0,
    fiber: 0.0,
    defaultUnitGrams: 200,
  },
  {
    id: "ref-coffee-latte",
    nameEn: "Coffee with Milk / Latte",
    nameAr: "قهوة بالحليب / لاتيه",
    aliases: ["latte", "cappuccino", "nescafe with milk", "coffee with milk", "لاتيه", "كابتشينو", "نسكافيه بالحليب", "قهوة بالحليب", "قهوة مع حليب"],
    state: "any",
    calories: 55,
    protein: 2.8,
    carbs: 6.5,
    fat: 2.0,
    fiber: 0.0,
    defaultUnitGrams: 240,
  },
  {
    id: "ref-milk-skim",
    nameEn: "Skimmed / Low-Fat Milk",
    nameAr: "حليب خالي أو قليل الدسم",
    aliases: ["skim milk", "skimmed milk", "low fat milk", "حليب خالي الدسم", "حليب قليل الدسم"],
    state: "any",
    calories: 35,
    protein: 3.4,
    carbs: 5.0,
    fat: 0.2,
    fiber: 0.0,
    defaultUnitGrams: 240,
  },
  {
    id: "ref-yogurt-lowfat",
    nameEn: "Low-Fat Yogurt",
    nameAr: "لبن زبادي قليل الدسم",
    aliases: ["low fat yogurt", "light yogurt", "لبن قليل الدسم", "زبادي قليل الدسم", "لبن لايت"],
    state: "any",
    calories: 45,
    protein: 4.0,
    carbs: 5.5,
    fat: 1.0,
    fiber: 0.0,
    defaultUnitGrams: 150,
  },
  {
    id: "ref-mayo-light",
    nameEn: "Light Mayonnaise",
    nameAr: "مايونيز لايت",
    aliases: ["light mayo", "light mayonnaise", "مايونيز لايت", "مايونيز قليل الدسم"],
    state: "any",
    calories: 260,
    protein: 1.0,
    carbs: 7.0,
    fat: 25.0,
    fiber: 0.0,
    defaultUnitGrams: 15,
  },
  // Global Dishes, Fast Food, Snacks & Fruits
  {
    id: "ref-pizza",
    nameEn: "Pizza (Cheese / Classic)",
    nameAr: "بيتزا",
    aliases: ["pizza", "cheese pizza", "pepperoni pizza", "margherita", "بيتزا", "بيتزا جبنة", "بيتزا بيبروني"],
    state: "baked",
    calories: 266,
    protein: 11.4,
    carbs: 33.3,
    fat: 9.8,
    fiber: 2.3,
    defaultUnitGrams: 110,
  },
  {
    id: "ref-burger",
    nameEn: "Burger Sandwich",
    nameAr: "برغر",
    aliases: ["burger", "hamburger", "cheeseburger", "برغر", "برجر", "همبرغر"],
    state: "cooked",
    calories: 260,
    protein: 15.0,
    carbs: 24.0,
    fat: 11.5,
    fiber: 1.5,
    defaultUnitGrams: 180,
  },
  {
    id: "ref-sushi",
    nameEn: "Sushi Rolls",
    nameAr: "سوشي",
    aliases: ["sushi", "sushi roll", "maki", "سوشي"],
    state: "any",
    calories: 145,
    protein: 5.5,
    carbs: 28.0,
    fat: 1.5,
    fiber: 1.2,
    defaultUnitGrams: 30,
  },
  {
    id: "ref-tacos",
    nameEn: "Tacos / Burrito",
    nameAr: "تاكو / بوريتو",
    aliases: ["taco", "tacos", "burrito", "تاكو", "بوريتو"],
    state: "cooked",
    calories: 210,
    protein: 10.5,
    carbs: 22.0,
    fat: 9.0,
    fiber: 3.0,
    defaultUnitGrams: 100,
  },
  {
    id: "ref-chocolate",
    nameEn: "Chocolate",
    nameAr: "شوكولاتة",
    aliases: ["chocolate", "milk chocolate", "dark chocolate", "شوكولاتة", "شوكولاته", "شوكولا"],
    state: "any",
    calories: 546,
    protein: 6.0,
    carbs: 55.0,
    fat: 32.0,
    fiber: 4.0,
    defaultUnitGrams: 25,
  },
  {
    id: "ref-ice-cream",
    nameEn: "Ice Cream",
    nameAr: "آيس كريم / بوظة",
    aliases: ["ice cream", "gelato", "بوظة", "بوظه", "آيس كريم", "ايس كريم"],
    state: "any",
    calories: 207,
    protein: 3.5,
    carbs: 24.0,
    fat: 11.0,
    fiber: 0.7,
    defaultUnitGrams: 70,
  },
  {
    id: "ref-chips",
    nameEn: "Potato Chips / Crisps",
    nameAr: "شيبس",
    aliases: ["chips", "potato chips", "crisps", "شيبس", "رقائق بطاطا"],
    state: "fried",
    calories: 536,
    protein: 7.0,
    carbs: 53.0,
    fat: 34.0,
    fiber: 4.4,
    defaultUnitGrams: 30,
  },
  {
    id: "ref-apple",
    nameEn: "Apple",
    nameAr: "تفاح",
    aliases: ["apple", "green apple", "red apple", "تفاح", "تفاحة", "تفاحه"],
    state: "raw",
    calories: 52,
    protein: 0.3,
    carbs: 13.8,
    fat: 0.2,
    fiber: 2.4,
    defaultUnitGrams: 160,
  },
  {
    id: "ref-banana",
    nameEn: "Banana",
    nameAr: "موز",
    aliases: ["banana", "موز", "موزة", "موزه"],
    state: "raw",
    calories: 89,
    protein: 1.1,
    carbs: 22.8,
    fat: 0.3,
    fiber: 2.6,
    defaultUnitGrams: 120,
  },
  {
    id: "ref-dates",
    nameEn: "Dates",
    nameAr: "تمر",
    aliases: ["dates", "date", "تمر", "تمرة", "تمره"],
    state: "any",
    calories: 282,
    protein: 2.5,
    carbs: 75.0,
    fat: 0.4,
    fiber: 8.0,
    defaultUnitGrams: 10,
  },
];

/**
 * Dynamic Food Knowledge Graph (in-memory declarative relationships — zero extra DB).
 * Guides adaptive clarification questions and contextual food-pairing suggestions.
 * NEVER assumes a pairing was actually consumed!
 */
export interface FoodGraphNode {
  id: string;
  triggers: string[];
  clarifyDimensions: string[];
  likelyPairings: string[];
  dietRegularCheck?: boolean;
}

export const FOOD_KNOWLEDGE_GRAPH: FoodGraphNode[] = [
  {
    id: "zaatar",
    triggers: ["زعتر", "zaatar", "za'atar"],
    clarifyDimensions: [
      "form (zaatar manoushe vs zaatar with bread & olive oil vs dry spice only)",
      "dough/size (small/medium/large)",
      "olive oil amount (light/moderate/generous)",
      "portion eaten (whole vs half)",
    ],
    likelyPairings: ["tea/coffee", "vegetables (tomato/cucumber/mint)", "labneh", "olives"],
  },
  {
    id: "maamoul",
    triggers: ["معمول", "maamoul", "mamoul"],
    clarifyDimensions: [
      "filling (date vs walnut vs pistachio)",
      "piece size (small/medium/large) and count eaten",
      "powdered sugar topping",
    ],
    likelyPairings: ["Arabic coffee", "tea"],
  },
  {
    id: "shawarma",
    triggers: ["شاورما", "shawarma", "shawerma"],
    clarifyDimensions: [
      "meat type (chicken vs beef)",
      "format (sandwich vs plate) and bread type (Lebanese, saj, markouk)",
      "size (small/medium/large) and count",
      "fries inside and sauces (garlic toum vs tahini)",
    ],
    likelyPairings: ["french fries", "garlic sauce (toum)", "pickles", "soft drink (regular vs diet)", "ayran/yogurt drink"],
  },
  {
    id: "eggs",
    triggers: ["بيض", "بيضة", "egg", "eggs", "omelette", "أومليت"],
    clarifyDimensions: [
      "cooking method (boiled, fried, scrambled, omelette)",
      "number of eggs",
      "oil/butter amount if fried, plus cheese or add-ins",
    ],
    likelyPairings: ["Arabic bread/toast", "labneh/cheese", "tomato/cucumber", "tea/coffee"],
  },
  {
    id: "kefta",
    triggers: ["كفتة", "كفته", "kefta", "kafta", "kofta"],
    clarifyDimensions: [
      "meat type (beef/lamb/chicken) and cooking method (grilled vs tray with potato/tomato/tahini)",
      "portion size (skewers, pieces, or grams)",
    ],
    likelyPairings: ["Arabic bread", "rice", "hummus or moutabbal", "fries/potatoes", "salad", "soft drink"],
  },
  {
    id: "grilled_chicken_rice",
    triggers: ["رز ودجاج", "دجاج مشوي", "صدر دجاج", "rice and chicken", "grilled chicken"],
    clarifyDimensions: [
      "chicken cut & cooking method (grilled vs fried)",
      "rice portion (half plate vs full plate) and oil/ghee used",
    ],
    likelyPairings: ["garlic sauce (toum)", "bread", "salad/fattoush", "soft drink/juice", "dessert"],
  },
  {
    id: "pizza",
    triggers: ["بيتزا", "pizza"],
    clarifyDimensions: [
      "number of slices and slice size",
      "crust type (thin vs thick/stuffed) and toppings/cheese",
    ],
    likelyPairings: ["dipping sauce (garlic/ranch)", "fries/wings/salad", "soft drink (regular vs diet)"],
  },
  {
    id: "pasta",
    triggers: ["باستا", "معكرونة", "مكرونة", "pasta", "spaghetti", "lasagna", "لازانيا"],
    clarifyDimensions: [
      "sauce type (cream/alfredo vs tomato vs pesto)",
      "protein added (chicken/beef/none) and cheese",
      "portion size (small/medium/large plate or cups)",
    ],
    likelyPairings: ["garlic bread", "salad", "beverage"],
  },
  {
    id: "regional_rice_stew",
    triggers: ["برياني", "biryani", "كبسة", "kabsa", "مندي", "mandi", "مقلوبة", "maqluba", "مسخن", "musakhan", "مفتول", "maftoul", "منسف", "mansaf"],
    clarifyDimensions: [
      "protein type (chicken, lamb, beef, or vegetable) and cooking method",
      "portion size (small/medium/large plate) and oil/ghee/nuts",
    ],
    likelyPairings: ["yogurt/jameed/raita", "salad", "nuts/fried onion", "beverage", "dessert"],
  },
  {
    id: "soft_drink",
    triggers: ["كولا", "بيبسي", "سفن", "مشروب غازي", "cola", "coke", "pepsi", "soda"],
    clarifyDimensions: [
      "regular vs diet / zero-sugar",
      "serving size (can 330ml, bottle 500ml, glass)",
    ],
    likelyPairings: [],
    dietRegularCheck: true,
  },
  {
    id: "juice",
    triggers: ["عصير", "juice"],
    clarifyDimensions: [
      "freshly squeezed homemade vs packaged/sweetened",
      "fruit type and cup/bottle size",
    ],
    likelyPairings: [],
    dietRegularCheck: true,
  },
  {
    id: "coffee_tea",
    triggers: ["قهوة", "نسكافيه", "لاتيه", "كابتشينو", "شاي", "coffee", "latte", "tea"],
    clarifyDimensions: [
      "plain/unsweetened vs with milk (whole/skim), sugar, or syrups",
      "cup size",
    ],
    likelyPairings: ["biscuits/dates/maamoul"],
    dietRegularCheck: true,
  },
];

export function getAdaptiveFoodGuidance(text: string): FoodGraphNode | null {
  const normAr = normalizeArabicText(text.toLowerCase());
  const normEn = normalizeEnglishText(text);
  for (const node of FOOD_KNOWLEDGE_GRAPH) {
    for (const t of node.triggers) {
      const tAr = normalizeArabicText(t.toLowerCase());
      const tEn = normalizeEnglishText(t);
      if ((tAr.length >= 2 && normAr.includes(tAr)) || (tEn.length >= 3 && normEn.includes(tEn))) {
        return node;
      }
    }
  }
  return null;
}

/**
 * Multi-recipe / regional dishes that commonly vary widely by protein, oil, and portion.
 * Used for Stage A recognition classification (NEVER hardcoded as fake nutrition values!).
 */
const KNOWN_REGIONAL_COMPOSITE_DISHES = [
  "برياني", "biryani", "beryani",
  "كبسة", "كبسه", "kabsa",
  "مندي", "mandi",
  "منسف", "mansaf",
  "مقلوبة", "مقلوبه", "maqluba", "makloubeh",
  "مسخن", "musakhan", "msakhan",
  "أوزي", "اوزي", "ouzi", "uzi",
  "ملوخية", "ملوخيه", "molokhia", "mloukhieh",
  "صيادية", "صياديه", "sayadieh",
  "محشي", "محاشي", "mahshi", "kousa mahshi",
  "ورق عنب", "دوالي", "warak enab", "stuffed grape leaves",
  "كشري", "koshari", "kushari",
  "فتة", "فته", "fatteh",
  "شيش برك", "shish barak",
  "كبة باللبن", "كبه باللبن", "kibbeh bil laban",
  "يخنة", "يخنه", "بامية", "فاصوليا", "stew", "casserole",
  "لازانيا", "lasagna",
  "كاري", "curry", "tikka masala", "butter chicken",
  "بايلا", "paella", "رامن", "ramen", "نودلز", "noodles",
  "تيراميسو", "tiramisu", "تشيز كيك", "cheesecake",
];

/**
 * Stage A — Classify a food query based on database search results and regional dish recognition.
 */
export function classifyFoodQuery(params: {
  query: string;
  directFoods: FoodRecord[];
  fuzzyResolutions: FoodSearchResolution[];
  hasExplicitIngredients?: boolean;
}): FoodRecognitionCategory {
  if (params.hasExplicitIngredients) {
    return "USER_DEFINED_RECIPE";
  }

  if (params.directFoods.length === 1) {
    return "VERIFIED_DATABASE_FOOD";
  }

  if (params.directFoods.length > 1) {
    return "DATABASE_FOOD_WITH_POSSIBLE_VARIANTS";
  }

  if (params.fuzzyResolutions.length > 0) {
    return "DATABASE_FOOD_WITH_POSSIBLE_VARIANTS";
  }

  const normAr = normalizeArabicText(params.query.toLowerCase());
  const normEn = normalizeEnglishText(params.query);
  const isKnownDish = KNOWN_REGIONAL_COMPOSITE_DISHES.some((dish) => {
    const dAr = normalizeArabicText(dish.toLowerCase());
    const dEn = normalizeEnglishText(dish);
    return (dAr.length >= 3 && normAr.includes(dAr)) || (dEn.length >= 3 && normEn.includes(dEn));
  });

  return isKnownDish ? "KNOWN_FOOD_NOT_IN_DATABASE" : "UNKNOWN_OR_AMBIGUOUS_FOOD";
}

/**
 * Normalizes food-specific household units into deterministic grams based on food density & preparation.
 * Example: 1 tbsp olive oil (14g) != 1 tbsp dry zaatar (6g) != 1 tbsp chopped vegetables (10g).
 */
export function normalizeIngredientGrams(
  ing: IngredientInput,
  matchedDefaultUnitGrams?: number
): { grams: number; estimated: boolean } {
  if (
    typeof ing.quantityGrams === "number" &&
    Number.isFinite(ing.quantityGrams) &&
    ing.quantityGrams > 0
  ) {
    return {
      grams: Math.min(5000, Math.round(ing.quantityGrams * 10) / 10),
      estimated: Boolean(ing.isApproximate),
    };
  }

  const count =
    typeof ing.unitCount === "number" && Number.isFinite(ing.unitCount) && ing.unitCount > 0
      ? Math.min(50, ing.unitCount)
      : 1;
  const rawUnit = normalizeArabicText((ing.unit || "").toLowerCase());
  const normName = normalizeArabicText(ing.name.toLowerCase());
  const isOilOrFat =
    ing.role === "oil_fat" || /(oil|ghee|butter|زيت|سمن|زبد|مايونيز|ثومي)/i.test(normName);
  const isDrySpice =
    /(zaatar|spice|masala|زعتر|بهار|توابل)/i.test(normName) && !/(manoushe|منقوش)/i.test(normName);
  const isVegOrSalad = /(salad|veg|tomato|onion|cucumber|خضار|سلطه|سلطة|بصل|طماطم|بندور)/i.test(normName);
  const isNutsOrChips = /(nut|almond|walnut|pistachio|cashew|chips|مكسرات|لوز|جوز|فستق|شيبس)/i.test(normName);
  const isLiquid =
    ing.role === "beverage" ||
    /(milk|yogurt|juice|cola|pepsi|soda|coffee|tea|water|حليب|لبن|عصير|كولا|بيبسي|قهوه|شاي|ماء|مي)/i.test(
      normName
    );

  if (/(serving_spoon|serving spoon|مغرفه|مغرفة|ملعقه غرف|ملعقة غرف)/i.test(rawUnit)) {
    const w = isVegOrSalad ? 35 : 45;
    return { grams: Math.round(w * count * 10) / 10, estimated: true };
  }
  if (/(tbsp|tablespoon|ملعقه كبيره|ملعقة كبيرة|معلقه كبيره|معلقة كبيرة|ملعقه|ملعقة|معلقه|معلقة)/i.test(rawUnit)) {
    const w = isDrySpice ? 6 : isOilOrFat ? 14 : isVegOrSalad ? 10 : 15;
    return { grams: Math.round(w * count * 10) / 10, estimated: true };
  }
  if (/(tsp|teaspoon|ملعقه صغيره|ملعقة صغيرة|معلقه صغيره|معلقة صغيرة)/i.test(rawUnit)) {
    const w = isDrySpice ? 2 : isOilOrFat ? 4.5 : isVegOrSalad ? 3.5 : 5;
    return { grams: Math.round(w * count * 10) / 10, estimated: true };
  }
  if (/(can|bottle|علبه|علبة|قنينه|قنينة)/i.test(rawUnit)) {
    const w = /(bottle|قنين)/i.test(rawUnit) ? 500 : 330;
    return { grams: Math.round(w * count), estimated: true };
  }
  if (/(cup|glass|كوب|كاسه|كاسة|كوبايه|كوباية|فنجان)/i.test(rawUnit)) {
    const cupWeight = /(فنجان)/i.test(rawUnit)
      ? 90
      : ing.state === "dry"
      ? 185
      : isLiquid
      ? 240
      : isVegOrSalad
      ? 100
      : 160;
    return { grams: Math.round(cupWeight * count * 10) / 10, estimated: true };
  }
  if (/(handful|حفنه|حفنة|قبضه|قبضة)/i.test(rawUnit)) {
    const w = isNutsOrChips ? 28 : 55;
    return { grams: Math.round(w * count), estimated: true };
  }
  if (/(small_bowl|small bowl|bowl|زبديه|زبدية|كاسه صغيره)/i.test(rawUnit)) {
    return { grams: Math.round(180 * count), estimated: true };
  }
  if (/(half_plate|half plate|نص صحن|نصف صحن|نص طبق)/i.test(rawUnit)) {
    return { grams: Math.round(150 * count), estimated: true };
  }
  if (/(plate_small|small plate|صحن صغير|طبق صغير)/i.test(rawUnit)) {
    return { grams: Math.round(200 * count), estimated: true };
  }
  if (/(plate_large|large plate|صحن كبير|طبق كبير)/i.test(rawUnit)) {
    return { grams: Math.round(450 * count), estimated: true };
  }
  if (/(restaurant_serving|restaurant serving|وجبه مطعم|وجبة مطعم)/i.test(rawUnit)) {
    return { grams: Math.round(380 * count), estimated: true };
  }
  if (/(plate|plate_medium|medium plate|صحن|طبق)/i.test(rawUnit)) {
    return { grams: Math.round(300 * count), estimated: true };
  }
  if (/(sandwich|سندويش|سندويشه|سندويشة|سندوتش)/i.test(rawUnit)) {
    return { grams: Math.round((matchedDefaultUnitGrams || 220) * count), estimated: true };
  }
  if (/(piece|unit|slice|حبه|حبة|قطعه|قطعة|رغيف|شريحه|شريحة)/i.test(rawUnit) && matchedDefaultUnitGrams) {
    return { grams: Math.round(matchedDefaultUnitGrams * count * 10) / 10, estimated: true };
  }

  // If no valid quantity/unit was supplied, do NOT fabricate a huge arbitrary portion
  return { grams: 0, estimated: true };
}

function matchReferenceIngredient(
  name: string,
  state: IngredientInput["state"]
): ReferenceNutrientEntry | null {
  const normAr = normalizeArabicText(name.toLowerCase());
  const normEn = normalizeEnglishText(name);

  let best: { entry: ReferenceNutrientEntry; score: number } | null = null;

  for (const entry of INGREDIENT_REFERENCE_TABLE) {
    let score = 0;
    for (const alias of entry.aliases) {
      const aAr = normalizeArabicText(alias.toLowerCase());
      const aEn = normalizeEnglishText(alias);
      if ((aAr && normAr === aAr) || (aEn && normEn === aEn)) {
        score = Math.max(score, 100);
      } else if (
        (aAr.length >= 2 && normAr.includes(aAr)) ||
        (aEn.length >= 3 && normEn.includes(aEn))
      ) {
        score = Math.max(score, 75 + Math.min(20, alias.length));
      }
    }

    if (score === 0) continue;

    // Respect cooked vs raw vs dry vs fried state strongly!
    if (state && state !== "unknown" && entry.state && entry.state !== "any") {
      if (
        entry.state === state ||
        (entry.state === "cooked" && (state === "grilled" || state === "boiled" || state === "baked"))
      ) {
        score += 30;
      } else {
        score -= 25;
      }
    } else if ((!state || state === "unknown") && entry.state === "cooked") {
      // Default unspecified dish ingredients to cooked rather than dry/raw
      score += 5;
    }

    if (!best || score > best.score) {
      best = { entry, score };
    }
  }

  return best ? best.entry : null;
}

/**
 * Deduplicates repeated identical ingredient entries (e.g., if LLM listed "olive oil" twice with same quantity).
 */
function deduplicateIngredients(items: IngredientInput[]): IngredientInput[] {
  const seen = new Set<string>();
  const out: IngredientInput[] = [];
  for (const item of items) {
    const key = `${normalizeArabicText(item.name.toLowerCase())}|${item.state}|${item.quantityGrams ?? ""}|${item.unit ?? ""}|${item.unitCount ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Stage D & E — Deterministic Server-Side Ingredient & Recipe Nutrition Calculator.
 * Gemini extracts structured ingredients; THIS deterministic code performs all lookups,
 * sums, cooked/raw matching, recipe-to-serving/consumed-weight scaling, and confidence grading.
 */
export async function calculateRecipeNutrition(
  rawInput: RecipeCalculationInput,
  deps?: {
    searchFoodsWithResolutionFn?: (query: string, limit?: number) => Promise<FoodSearchResolution>;
  }
): Promise<RecipeCalculationResult> {
  const parsed = recipeCalculationInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      dishName: String(rawInput?.dishName || "Meal").slice(0, 120),
      confidence: "INSUFFICIENT_INFORMATION",
      source: "estimate",
      totals: null,
      totalRecipeTotals: null,
      estimatedRange: null,
      servingsApplied: 1,
      consumedRatio: 1,
      breakdown: [],
      unresolvedIngredients: [],
      usedDbCount: 0,
      usedReferenceCount: 0,
      uncertaintyNoteAr:
        "المعلومات المدخلة غير كافية أو غير صالحة لحساب القيم الغذائية بدقة. يرجى ذكر المكونات والكميات التقريبية.",
      uncertaintyNoteEn:
        "The provided ingredient details are incomplete or invalid for a responsible calculation. Please share the main ingredients and approximate amounts.",
    };
  }

  const input = parsed.data;
  const deduped = deduplicateIngredients(input.ingredients);

  const breakdown: IngredientBreakdownItem[] = [];
  const unresolvedIngredients: string[] = [];
  let usedDbCount = 0;
  let usedReferenceCount = 0;
  let estimatedQuantityCount = 0;
  let missingQuantityCount = 0;

  let totalCal = 0;
  let totalP = 0;
  let totalC = 0;
  let totalF = 0;
  let totalFiber = 0;
  let hasAnyFiber = false;
  let sumWeightGrams = 0;

  for (const ing of deduped) {
    // Tier 1: Search MIZANA's verified food database first (unless raw/dry physics needs explicit state match)
    let dbMatch: FoodRecord | null = null;
    if (deps?.searchFoodsWithResolutionFn && ing.state !== "dry" && ing.state !== "raw") {
      try {
        const res = await deps.searchFoodsWithResolutionFn(ing.name, 3);
        if (!res.isSuggestion && res.matches.length > 0) {
          const valid = res.matches.find(
            (m) => m.food.hasNutritionData && m.food.calories !== null && !m.food.isEstimated
          );
          if (valid) dbMatch = valid.food;
        }
      } catch {
        // Fallback gracefully to reference table
      }
    }

    const refMatch = dbMatch ? null : matchReferenceIngredient(ing.name, ing.state);
    const defaultUnitGrams = dbMatch?.servingSizeGrams || refMatch?.defaultUnitGrams;
    const { grams, estimated } = normalizeIngredientGrams(ing, defaultUnitGrams);

    if (grams <= 0) {
      missingQuantityCount++;
      unresolvedIngredients.push(ing.name);
      breakdown.push({
        name: ing.name,
        matchedName: dbMatch ? dbMatch.nameAr || dbMatch.name : refMatch ? refMatch.nameAr : null,
        quantityGrams: 0,
        state: ing.state,
        role: ing.role,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: null,
        source: "unresolved",
        quantityEstimated: true,
      });
      continue;
    }

    if (estimated) estimatedQuantityCount++;

    if (dbMatch && dbMatch.calories !== null) {
      const scaled = scaleNutrients(
        {
          calories: dbMatch.calories,
          protein: dbMatch.protein ?? 0,
          carbs: dbMatch.carbs ?? 0,
          fat: dbMatch.fat ?? 0,
          fiber: dbMatch.fiber,
        },
        grams
      );
      usedDbCount++;
      totalCal += scaled.calories;
      totalP += scaled.protein;
      totalC += scaled.carbs;
      totalF += scaled.fat;
      if (scaled.fiber !== null) {
        totalFiber += scaled.fiber;
        hasAnyFiber = true;
      }
      sumWeightGrams += grams;
      breakdown.push({
        name: ing.name,
        matchedName: dbMatch.nameAr || dbMatch.name,
        quantityGrams: grams,
        state: ing.state,
        role: ing.role,
        calories: scaled.calories,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
        fiber: scaled.fiber,
        source: "verified_db",
        quantityEstimated: estimated,
      });
    } else if (refMatch) {
      const scaled = scaleNutrients(
        {
          calories: refMatch.calories,
          protein: refMatch.protein,
          carbs: refMatch.carbs,
          fat: refMatch.fat,
          fiber: refMatch.fiber,
        },
        grams
      );
      usedReferenceCount++;
      totalCal += scaled.calories;
      totalP += scaled.protein;
      totalC += scaled.carbs;
      totalF += scaled.fat;
      if (scaled.fiber !== null) {
        totalFiber += scaled.fiber;
        hasAnyFiber = true;
      }
      sumWeightGrams += grams;
      breakdown.push({
        name: ing.name,
        matchedName: refMatch.nameAr,
        quantityGrams: grams,
        state: ing.state,
        role: ing.role,
        calories: scaled.calories,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
        fiber: scaled.fiber,
        source: "reference_table",
        quantityEstimated: estimated,
      });
    } else {
      unresolvedIngredients.push(ing.name);
      breakdown.push({
        name: ing.name,
        matchedName: null,
        quantityGrams: grams,
        state: ing.state,
        role: ing.role,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: null,
        source: "unresolved",
        quantityEstimated: estimated,
      });
    }
  }

  const resolvedCount = usedDbCount + usedReferenceCount;
  if (resolvedCount === 0 || sumWeightGrams <= 0) {
    return {
      dishName: input.dishName,
      confidence: "INSUFFICIENT_INFORMATION",
      source: "estimate",
      totals: null,
      totalRecipeTotals: null,
      estimatedRange: null,
      servingsApplied: 1,
      consumedRatio: 1,
      breakdown,
      unresolvedIngredients,
      usedDbCount,
      usedReferenceCount,
      uncertaintyNoteAr:
        "المعلومات الحالية عن المكونات والكميات غير كافية لتقديم تقدير غذائي مسؤول. يرجى ذكر المكونات الأساسية وكمياتها التقريبية.",
      uncertaintyNoteEn:
        "Current ingredient and quantity details are insufficient for a responsible nutrition estimate. Please share the main ingredients and approximate amounts.",
    };
  }

  const round1 = (v: number) => Math.round((v + 1e-9) * 10) / 10;
  const effectiveRecipeWeight =
    input.totalRecipeWeightGrams && input.totalRecipeWeightGrams > 0
      ? input.totalRecipeWeightGrams
      : Math.round(sumWeightGrams);

  const totalRecipeTotals = {
    calories: Math.round(totalCal),
    protein: round1(totalP),
    carbs: round1(totalC),
    fat: round1(totalF),
    fiber: hasAnyFiber ? round1(totalFiber) : null,
    totalWeightGrams: Math.round(effectiveRecipeWeight),
  };

  // Calculate per-serving OR proportional consumed-weight portion
  let servingsApplied = 1;
  let consumedRatio = 1;
  let portionGrams = totalRecipeTotals.totalWeightGrams;

  if (
    input.consumedWeightGrams &&
    input.consumedWeightGrams > 0 &&
    input.totalRecipeWeightGrams &&
    input.totalRecipeWeightGrams > 0
  ) {
    consumedRatio = Math.min(1, Math.max(0.01, input.consumedWeightGrams / input.totalRecipeWeightGrams));
    portionGrams = Math.round(input.consumedWeightGrams);
  } else if (input.servings && input.servings > 0) {
    servingsApplied = input.servings;
    consumedRatio = 1 / servingsApplied;
    portionGrams = Math.max(1, Math.round(totalRecipeTotals.totalWeightGrams / servingsApplied));
  }

  const totals = {
    calories: Math.round(totalRecipeTotals.calories * consumedRatio),
    protein: round1(totalRecipeTotals.protein * consumedRatio),
    carbs: round1(totalRecipeTotals.carbs * consumedRatio),
    fat: round1(totalRecipeTotals.fat * consumedRatio),
    fiber:
      totalRecipeTotals.fiber !== null ? round1(totalRecipeTotals.fiber * consumedRatio) : null,
    portionGrams,
  };

  const allUnknownFactors = Array.from(
    new Set([
      ...(input.unknownFactors || []),
      ...unresolvedIngredients.map((u) => u),
    ])
  );

  const hasUncertainty =
    input.isApproximateRecipe ||
    unresolvedIngredients.length > 0 ||
    estimatedQuantityCount > 0 ||
    missingQuantityCount > 0 ||
    allUnknownFactors.length > 0;

  const confidence: NutritionConfidence = hasUncertainty ? "ESTIMATED" : "CALCULATED";
  const source: "calculated" | "estimate" =
    confidence === "CALCULATED" ? "calculated" : "estimate";

  // Deterministic uncertainty range (never invents fake scientific accuracy percentages!)
  let estimatedRange: EstimatedNutritionRange | null = null;
  if (hasUncertainty) {
    const spreadPct =
      unresolvedIngredients.length > 0 || allUnknownFactors.length >= 2
        ? 0.18
        : 0.12;
    estimatedRange = {
      caloriesLow: Math.max(0, Math.round(totals.calories * (1 - spreadPct))),
      caloriesHigh: Math.round(totals.calories * (1 + spreadPct)),
      proteinLow: Math.max(0, round1(totals.protein * (1 - spreadPct))),
      proteinHigh: round1(totals.protein * (1 + spreadPct)),
      carbsLow: Math.max(0, round1(totals.carbs * (1 - spreadPct))),
      carbsHigh: round1(totals.carbs * (1 + spreadPct)),
      fatLow: Math.max(0, round1(totals.fat * (1 - spreadPct))),
      fatHigh: round1(totals.fat * (1 + spreadPct)),
      spreadPct: Math.round(spreadPct * 100),
      unknownFactors: allUnknownFactors,
    };
  }

  const uncertaintyNoteAr =
    confidence === "CALCULATED"
      ? `تم حساب القيم الغذائية من مكونات الوجبة (${resolvedCount} مكون) بشكل تفصيلي. تبقى القيم للوجبات المنزلية إرشادية حسب طريقة التحضير.`
      : `تقدير تقريبي مبني على المكونات المتوفرة (${resolvedCount} مكون، النطاق المتوقع ${estimatedRange?.caloriesLow}–${estimatedRange?.caloriesHigh} سعرة). قد تختلف النتيجة الفعلية حسب كمية الزيت/السمنة وحجم الحصة${
          allUnknownFactors.length > 0
            ? `، مع عوامل غير مؤكدة: ${allUnknownFactors.join("، ")}`
            : ""
        }.`;

  const uncertaintyNoteEn =
    confidence === "CALCULATED"
      ? `Calculated deterministically from ${resolvedCount} identified ingredient(s). Homemade meal nutrition may still vary slightly with cooking method.`
      : `Approximate estimate based on ${resolvedCount} identified ingredient(s) (expected range ${estimatedRange?.caloriesLow}–${estimatedRange?.caloriesHigh} kcal). Actual values may vary with oil/fat amount and portion size${
          allUnknownFactors.length > 0
            ? ` (uncertain factors: ${allUnknownFactors.join(", ")})`
            : ""
        }.`;

  return {
    dishName: input.dishName,
    confidence,
    source,
    totals,
    totalRecipeTotals,
    estimatedRange,
    servingsApplied,
    consumedRatio,
    breakdown,
    unresolvedIngredients,
    usedDbCount,
    usedReferenceCount,
    uncertaintyNoteAr,
    uncertaintyNoteEn,
  };
}

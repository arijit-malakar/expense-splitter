import type { ReactNode } from "react";
import type { ExpenseCategory } from "../types";
import type { DropdownOption } from "../ui/Dropdown";

export interface CategoryMeta {
  id: ExpenseCategory;
  label: string;
  icon: ReactNode;
  keywords: readonly string[];
}

export const CATEGORIES: Record<ExpenseCategory, CategoryMeta> = {
  food: {
    id: "food",
    label: "Food & dining",
    icon: "🍽️",
    keywords: [
      "street food",
      "grocery store",
      "food delivery",
      "coffee shop",
      "ice cream",
      "coffee",
      "dinner",
      "lunch",
      "breakfast",
      "brunch",
      "restaurant",
      "izakaya",
      "ramen",
      "sushi",
      "pizza",
      "burger",
      "taco",
      "tacos",
      "cafe",
      "bakery",
      "boba",
      "bar",
      "pub",
      "drinks",
      "beer",
      "wine",
      "cocktail",
      "food",
      "meal",
      "meals",
      "snack",
      "snacks",
      "grocery",
      "groceries",
      "supermarket",
      "dessert",
      "takeout",
      "doordash",
      "ubereats",
    ],
  },
  transport: {
    id: "transport",
    label: "Transport",
    icon: "🚗",
    keywords: [
      "gas station",
      "car rental",
      "rental car",
      "bullet train",
      "rail pass",
      "jr pass",
      "shinkansen",
      "train",
      "subway",
      "metro",
      "suica",
      "pasmo",
      "bus",
      "tram",
      "ferry",
      "taxi",
      "taxis",
      "cab",
      "uber",
      "lyft",
      "grab",
      "ride",
      "flight",
      "flights",
      "airline",
      "airport",
      "gas",
      "fuel",
      "petrol",
      "parking",
      "toll",
      "tolls",
      "scooter",
      "bike",
      "transit",
    ],
  },
  lodging: {
    id: "lodging",
    label: "Lodging",
    icon: "🏨",
    keywords: [
      "hotel room",
      "overnight stay",
      "hotel",
      "hotels",
      "hostel",
      "airbnb",
      "vrbo",
      "motel",
      "resort",
      "ryokan",
      "accommodation",
      "lodging",
      "villa",
      "cabin",
      "campsite",
      "rent",
      "lease",
    ],
  },
  entertainment: {
    id: "entertainment",
    label: "Entertainment",
    icon: "🎬",
    keywords: [
      "theme park",
      "escape room",
      "movie",
      "movies",
      "cinema",
      "theater",
      "theatre",
      "concert",
      "show",
      "museum",
      "gallery",
      "teamlab",
      "castle",
      "aquarium",
      "zoo",
      "nightclub",
      "bowling",
      "karaoke",
      "arcade",
      "game",
      "games",
      "festival",
      "tour",
    ],
  },
  shopping: {
    id: "shopping",
    label: "Shopping",
    icon: "🛍️",
    keywords: [
      "convenience store",
      "department store",
      "don quijote",
      "7-eleven",
      "lawson",
      "familymart",
      "konbini",
      "shopping",
      "shop",
      "mall",
      "clothes",
      "clothing",
      "shoes",
      "gift",
      "gifts",
      "present",
      "souvenir",
      "souvenirs",
      "amazon",
      "target",
      "walmart",
      "costco",
      "ikea",
      "pharmacy",
      "drugstore",
      "supplies",
      "haul",
    ],
  },
  utilities: {
    id: "utilities",
    label: "Utilities",
    icon: "💡",
    keywords: [
      "gas bill",
      "water bill",
      "electric bill",
      "power bill",
      "phone bill",
      "mobile plan",
      "internet bill",
      "electric",
      "electricity",
      "internet",
      "wifi",
      "broadband",
      "sim",
      "esim",
      "utility",
      "utilities",
      "bill",
      "bills",
      "heating",
      "trash",
      "laundry",
      "cleaning",
      "maintenance",
    ],
  },
  other: {
    id: "other",
    label: "Other",
    icon: "📦",
    keywords: [],
  },
};

export const CATEGORY_LIST: readonly CategoryMeta[] = Object.values(CATEGORIES);

export const CATEGORY_OPTIONS: readonly DropdownOption<ExpenseCategory>[] =
  CATEGORY_LIST.map((cat) => ({
    value: cat.id,
    label: cat.label,
    icon: cat.icon,
  }));

interface CompiledKeywordMatcher {
  category: ExpenseCategory;
  weight: number;
  pattern: RegExp;
}

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const KEYWORD_MATCHERS: readonly CompiledKeywordMatcher[] =
  CATEGORY_LIST.flatMap((meta) =>
    meta.keywords.map((keyword) => {
      const normalized = normalizeText(keyword);
      const wordCount = normalized.split(" ").length;
      const patternBody = escapeRegExp(normalized).replace(/\s+/g, "\\s+");

      return {
        category: meta.id,
        weight: wordCount,
        pattern: new RegExp(
          `(?<![\\p{L}\\p{N}])${patternBody}(?![\\p{L}\\p{N}])`,
          "u",
        ),
      };
    }),
  );

export const inferExpenseCategory = (description: string): ExpenseCategory => {
  const normalized = normalizeText(description);
  if (!normalized) return "other";

  const scores = Object.fromEntries(
    CATEGORY_LIST.map(({ id }) => [id, 0]),
  ) as Record<ExpenseCategory, number>;

  for (const { category, weight, pattern } of KEYWORD_MATCHERS) {
    if (pattern.test(normalized)) scores[category] += weight;
  }

  let winner: ExpenseCategory = "other";
  let topScore = 0;

  for (const { id } of CATEGORY_LIST) {
    if (scores[id] > topScore) {
      winner = id;
      topScore = scores[id];
    }
  }

  if (topScore === 0) return "other";

  const isAmbiguous = CATEGORY_LIST.some(
    ({ id }) => id !== winner && scores[id] === topScore,
  );
  return isAmbiguous ? "other" : winner;
};

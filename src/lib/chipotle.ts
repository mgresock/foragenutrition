// Published US serving sizes at Chipotle (checked 2026-12-31 against several
// sites that reproduce the official sheet). The AI only says which items and
// how many servings; the numbers come from here.
// name: [serving, grams, kcal, protein, carbs, fat, sodium mg]
const oz = 28.35;
export const CHIPOTLE: Record<string, [string, number, number, number, number, number, number]> = {
  "Chicken":                 ["4 oz", 4 * oz, 180, 32, 0, 7, 310],
  "Honey Chicken":           ["4 oz", 4 * oz, 210, 21, 13, 8, 670],
  "Steak":                   ["4 oz", 4 * oz, 150, 21, 1, 6, 330],
  "Barbacoa":                ["4 oz", 4 * oz, 170, 24, 2, 7, 530],
  "Carnitas":                ["4 oz", 4 * oz, 210, 23, 0, 12, 450],
  "Smoked Brisket":          ["4 oz", 4 * oz, 360, 22, 6, 27, 390],
  "Sofritas":                ["4 oz", 4 * oz, 150, 8, 9, 10, 560],
  "White Rice":              ["4 oz", 4 * oz, 210, 4, 40, 4, 350],
  "Brown Rice":              ["4 oz", 4 * oz, 210, 4, 36, 6, 190],
  "Black Beans":             ["4 oz", 4 * oz, 130, 8, 22, 1.5, 210],
  "Pinto Beans":             ["4 oz", 4 * oz, 130, 8, 21, 1.5, 210],
  "Fajita Veggies":          ["2 oz", 2 * oz, 20, 1, 5, 0, 150],
  "Fresh Tomato Salsa":      ["4 oz", 4 * oz, 25, 0, 4, 0, 550],
  "Chili-Corn Salsa":        ["4 oz", 4 * oz, 80, 3, 16, 1.5, 330],
  "Green Tomatillo Salsa":   ["2 oz", 2 * oz, 15, 0, 4, 0, 260],
  "Red Tomatillo Salsa":     ["2 oz", 2 * oz, 30, 0, 4, 0, 500],
  "Sour Cream":              ["2 oz", 2 * oz, 110, 2, 2, 9, 30],
  "Cheese":                  ["1 oz", oz, 110, 6, 1, 8, 190],
  "Guacamole":               ["4 oz", 4 * oz, 230, 2, 8, 22, 370],
  "Queso Blanco":            ["2 oz", 2 * oz, 120, 5, 4, 9, 250],
  "Romaine Lettuce":         ["1 oz", oz, 5, 0, 1, 0, 0],
  "Honey Vinaigrette":       ["2 oz", 2 * oz, 220, 1, 18, 16, 850],
  "Burrito Tortilla":        ["1 tortilla", 0, 320, 8, 50, 9, 600],
  "Soft Taco Tortilla":      ["1 tortilla", 0, 80, 2, 13, 2.5, 160],
  "Crispy Taco Shell":       ["1 shell", 0, 70, 1, 10, 3, 0],
  "Chips":                   ["4 oz bag", 4 * oz, 540, 7, 73, 25, 390],
};

export const mentionsChipotle = (text: string) => /chipotle/i.test(text);

export const CHIPOTLE_RULES = `If this food is from Chipotle the restaurant, use one entry in items per ingredient, set menu_item to the matching Chipotle item and servings to how many standard scoops they had. One scoop is 1. "Double" meat or anything doubled is 2, "extra" is 2, "light" or "half" is 0.5. If they give a weight, divide it by the serving size. Two meats without "double" are 1 serving each unless they say half and half. Pico de gallo is Fresh Tomato Salsa. A burrito includes 1 Burrito Tortilla, a bowl or salad has none, and an order of tacos is 3 shells sharing one bowl's worth of fillings. List only what they mention, plus the tortilla. Foods with no matching item, such as drinks, get menu_item "none".
If chipotle is only a flavor or ingredient, such as chipotle mayo or a home recipe, set menu_item to "none" for everything.
Serving sizes: ${Object.entries(CHIPOTLE).map(([name, [size]]) => `${name} ${size}`).join(", ")}.`;

type Item = Record<string, unknown>;

// Replaces the AI's numbers with the published ones for every item it matched.
export function applyChipotle(input: Item): Item {
  const items = Array.isArray(input.items) ? (input.items as Item[]) : [];
  let matched = 0, sodium = 0;
  const priced = items.map((item) => {
    const name = String(item.menu_item ?? "");
    const row = Object.hasOwn(CHIPOTLE, name) ? CHIPOTLE[name] : undefined;
    const servings = Math.min(20, Number(item.servings));
    if (!row || !(servings > 0)) return item;
    const [size, grams, calories, protein, carbs, fat, salt] = row;
    matched++;
    sodium += salt * servings;
    return {
      ...item, name, calories: calories * servings, protein: protein * servings, carbs: carbs * servings, fat: fat * servings,
      grams: grams ? Math.round(grams * servings) : 0,
      portion: servings === 1 ? `1 serving, ${size}` : `${Math.round(servings * 100) / 100} servings of ${size}`,
      published: true,
    };
  });
  if (!matched) return input;
  return { ...input, items: priced, ...(matched === items.length ? { sodium: Math.round(sodium) } : {}) };
}

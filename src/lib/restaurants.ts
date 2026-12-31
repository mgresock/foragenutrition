// Published US menu numbers for common chains, collected 2026-12-31 from sites
// that reproduce the chains' own sheets. The AI only says which items and how
// many; the numbers come from here. Items the sources disagreed on are left out
// and get looked up instead. Update a chain when its menu changes.
// name: [serving, grams (0 = unknown), kcal, protein, carbs, fat, sodium mg (null = unknown)]
const oz = 28.35;
type Row = [string, number, number, number, number, number, number | null];
interface Chain { name: string; match: RegExp; rules?: string; items: Record<string, Row> }

export const CHAINS: Chain[] = [
  { name: "Chipotle", match: /chipotle/i,
    rules: `Chipotle: use one entry per ingredient. One scoop is 1 serving, "double" or "extra" is 2, "light" or "half" is 0.5. Two meats without "double" are 1 serving each unless they say half and half. Pico de gallo is Fresh Tomato Salsa. A burrito includes 1 Burrito Tortilla, a bowl or salad has none, and an order of tacos is 3 shells sharing one bowl's worth of fillings. Chipotle as a flavor, such as chipotle mayo, is not this restaurant.`,
    items: {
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
  } },
  { name: "McDonald's", match: /mc\s?donald|big mac|mcnugget|mcdouble|mcchicken|mcmuffin|filet-o-fish|quarter pounder/i, items: {
    "Big Mac":                     ["1 sandwich", 0, 580, 25, 45, 34, 1060],
    "Quarter Pounder with Cheese": ["1 sandwich", 0, 520, 30, 42, 26, 1140],
    "McDouble":                    ["1 sandwich", 0, 390, 22, 32, 20, 920],
    "Cheeseburger":                ["1 sandwich", 0, 300, 15, 31, 13, 720],
    "Hamburger":                   ["1 sandwich", 0, 250, 12, 30, 9, 510],
    "McChicken":                   ["1 sandwich", 0, 390, 14, 38, 21, 560],
    "Filet-O-Fish":                ["1 sandwich", 0, 380, 16, 38, 19, null],
    "Chicken McNuggets 6 piece":   ["6 pieces", 0, 250, 14, 15, 15, null],
    "Chicken McNuggets 10 piece":  ["10 pieces", 0, 410, 23, 26, 24, 850],
    "Chicken McNuggets 20 piece":  ["20 pieces", 405, 830, 46, 51, 49, 1700],
    "Egg McMuffin":                ["1 sandwich", 0, 310, 17, 30, 13, null],
    "Sausage McMuffin with Egg":   ["1 sandwich", 0, 480, 20, 30, 31, 830],
    "Hash Browns":                 ["1 piece", 0, 140, 2, 18, 8, 310],
    "Small Fries":                 ["1 small", 78, 230, 3, 31, 11, null],
    "Medium Fries":                ["1 medium", 109, 320, 5, 43, 15, null],
    "Large Fries":                 ["1 large", 166, 480, 7, 65, 23, 400],
  } },
  { name: "Chick-fil-A", match: /chick-?\s?fil-?\s?a\b|\bcfa\b/i, items: {
    "Chicken Sandwich":            ["1 sandwich", 0, 420, 29, 41, 18, 1460],
    "Spicy Chicken Sandwich":      ["1 sandwich", 0, 450, 28, 45, 19, 1730],
    "Grilled Chicken Sandwich":    ["1 sandwich", 206, 390, 28, 45, 11, 765],
    "Nuggets 8 count":             ["8 pieces", 0, 250, 27, 11, 11, 1210],
    "Nuggets 12 count":            ["12 pieces", 0, 380, 40, 16, 17, 1820],
    "Grilled Nuggets 8 count":     ["8 pieces", 0, 130, 25, 1, 3, 440],
    "Medium Waffle Fries":         ["1 medium", 125, 420, 5, 45, 24, 240],
    "Chick-fil-A Sauce":           ["1 packet", 0, 140, 0, 6, 13, null],
  } },
  { name: "Taco Bell", match: /taco bell|crunchwrap|gordita crunch|doritos locos/i, items: {
    "Crunchy Taco":                ["1 taco", 0, 170, 8, 13, 9, 310],
    "Soft Taco":                   ["1 taco", 0, 180, 9, 18, 9, 500],
    "Doritos Locos Taco":          ["1 taco", 0, 170, 8, 13, 9, 360],
    "Bean Burrito":                ["1 burrito", 0, 350, 13, 54, 9, 1000],
    "Burrito Supreme (beef)":      ["1 burrito", 0, 390, 16, 51, 14, 1110],
    "Beefy 5-Layer Burrito":       ["1 burrito", 0, 490, 18, 63, 18, 1250],
    "Crunchwrap Supreme (beef)":   ["1 item", 0, 530, 16, 71, 21, 1200],
    "Chicken Quesadilla":          ["1 item", 0, 510, 27, 38, 26, 1250],
    "Cheesy Gordita Crunch":       ["1 item", 0, 500, 20, 41, 28, 850],
    "Mexican Pizza":               ["1 item", 0, 530, 19, 48, 29, 860],
    "Nachos BellGrande (beef)":    ["1 order", 0, 740, 16, 82, 38, 1050],
  } },
  { name: "Wendy's", match: /wendy'?s|baconator|dave'?s (single|double)/i, items: {
    "Dave's Single":               ["1 sandwich", 0, 590, 29, 37, 37, 1170],
    "Dave's Double":               ["1 sandwich", 0, 860, 49, 38, 57, 1430],
    "Baconator":                   ["1 sandwich", 0, 960, 57, 36, 66, 1540],
    "Son of Baconator":            ["1 sandwich", 0, 690, 36, 35, 45, 1270],
    "Jr. Bacon Cheeseburger":      ["1 sandwich", 0, 390, 19, 25, 24, 660],
    "Classic Chicken Sandwich":    ["1 sandwich", 0, 490, 28, 49, 21, 1450],
    "Spicy Chicken Sandwich":      ["1 sandwich", 0, 490, 28, 51, 19, 1440],
    "Small Fries":                 ["1 small", 0, 320, 4, 43, 15, 470],
    "Small Chocolate Frosty":      ["1 small", 0, 350, 9, 58, 9, 160],
  } },
  { name: "Popeyes", match: /popeye'?s/i, items: {
    "Classic Chicken Sandwich":    ["1 sandwich", 0, 700, 28, 50, 42, 1440],
    "Spicy Chicken Sandwich":      ["1 sandwich", 0, 700, 28, 50, 42, 1470],
    "Tenders 3 piece":             ["3 pieces", 0, 390, 35, 25, 19, 1700],
    "Chicken Thigh":               ["1 piece", 0, 490, 25, 18, 34, 1120],
    "Chicken Leg":                 ["1 piece", 0, 200, 15, 9, 12, 540],
    "Regular Cajun Fries":         ["1 regular", 0, 270, 3, 31, 15, 620],
    "Biscuit":                     ["1 biscuit", 0, 230, 3, 24, 14, 520],
    "Regular Red Beans and Rice":  ["1 regular", 0, 260, 7, 29, 16, 580],
    "Regular Mashed Potatoes with Gravy": ["1 regular", 0, 110, 3, 13, 6, 750],
  } },
  { name: "Raising Cane's", match: /raising cane|(?<!candy )\bcane'?s\b/i,
    rules: `Raising Cane's combos: a Box Combo is 4 fingers, fries, 1 sauce, 1 toast and 1 coleslaw. A 3 Finger Combo is 3 fingers, fries, 1 sauce and 1 toast. A Caniac is 6 fingers, fries, 2 sauces, 1 toast and 1 coleslaw.`,
    items: {
    "Chicken Finger":              ["1 finger", 55, 130, 13, 5, 6, 200],
    "Cane's Sauce":                ["1 cup, 1.5 oz", 43, 190, 0, 6, 19, null],
    "Crinkle Fries":               ["1 order", 144, 400, 5, 50, 20, 310],
    "Texas Toast":                 ["1 slice", 47, 150, 4, 23, 4.5, 300],
    "Coleslaw":                    ["1 cup", 87, 100, 1, 10, 6, 350],
  } },
  { name: "Panda Express", match: /panda express/i,
    rules: `Panda Express: each entree is 1 serving. A full side is 1 serving, and half and half sides are 0.5 each. A bowl has 1 side and 1 entree, a plate 1 side and 2 entrees, a bigger plate 1 side and 3 entrees.`,
    items: {
    "Orange Chicken":              ["1 entree", 0, 510, 16, 53, 24, 850],
    "Grilled Teriyaki Chicken":    ["1 entree", 0, 275, 33, 14, 10, 470],
    "Beijing Beef":                ["1 entree", 0, 470, 14, 46, 27, 660],
    "Kung Pao Chicken":            ["1 entree", 0, 320, 17, 15, 21, 970],
    "Honey Walnut Shrimp":         ["1 entree", 0, 430, 13, 32, 28, 700],
    "Chow Mein":                   ["1 full side", 0, 600, 15, 94, 23, 860],
    "Fried Rice":                  ["1 full side", 0, 620, 13, 101, 19, 1000],
    "White Steamed Rice":          ["1 full side", 0, 520, 10, 118, 0, 0],
    "Super Greens":                ["1 full side", 0, 90, 6, 10, 3, 360],
    "Cream Cheese Rangoon":        ["3 pieces", 0, 190, 5, 24, 8, 180],
  } },
  { name: "In-N-Out", match: /in[- ]?n[- ]?out\b/i, items: {
    "Hamburger":                   ["1 burger", 0, 360, 16, 38, 16, 670],
    "Cheeseburger":                ["1 burger", 0, 430, 20, 40, 21, 1080],
    "Double-Double":               ["1 burger", 0, 610, 34, 42, 34, 1670],
    "Hamburger Protein Style":     ["1 burger", 0, 210, 12, 9, 14, 390],
    "Double-Double Protein Style": ["1 burger", 0, 460, 30, 12, 32, 1390],
    "French Fries":                ["1 order", 125, 360, 6, 49, 15, 150],
  } },
  { name: "Starbucks", match: /starbucks/i,
    rules: `Starbucks drinks listed are a grande with the standard recipe. For another size, milk or syrup, set menu_item to "none" and look it up.`,
    items: {
    "Caffe Latte, 2% milk":        ["1 grande", 0, 190, 13, 19, 7, null],
    "Caramel Macchiato, 2% milk":  ["1 grande", 0, 250, 10, 35, 7, null],
    "Iced Caramel Macchiato, 2% milk": ["1 grande", 0, 250, 10, 37, 7, null],
    "Cold Brew, black":            ["1 grande", 0, 5, 0, 0, 0, null],
    "Vanilla Sweet Cream Cold Brew": ["1 grande", 0, 110, 1, 14, 6, null],
    "Caramel Frappuccino, whole milk and whip": ["1 grande", 0, 380, 4, 55, 16, null],
    "Bacon, Gouda & Egg Sandwich": ["1 sandwich", 0, 360, 18, 35, 18, 710],
    "Turkey Bacon, Cheddar & Egg White Sandwich": ["1 sandwich", 0, 260, 17, 30, 9, null],
    "Impossible Breakfast Sandwich": ["1 sandwich", 0, 420, 21, 36, 22, null],
    "Bacon & Gruyere Egg Bites":   ["2 bites", 0, 300, 19, 9, 20, null],
  } },
];

export const chainsIn = (text: string) => CHAINS.filter((c) => c.match.test(text));

// Item names as the AI sees them, e.g. "Chipotle: Steak"
export const menuNames = (chains: Chain[]) => chains.flatMap((c) => Object.keys(c.items).map((item) => `${c.name}: ${item}`));

export const menuRules = (chains: Chain[]) => `Published menu items are available for ${chains.map((c) => c.name).join(" and ")}. If a food really is from there, use one entry in items for it, set menu_item to the exact match and servings to how many of the listed serving they had ("double" is 2, half is 0.5). If they give a weight and the serving has one, divide. Never pick a similar item: if there is no exact match, or the food isn't from that restaurant, set menu_item to "none". List only what they mention plus what always comes with it.
${chains.map((c) => c.rules).filter(Boolean).join("\n")}
Servings:
${chains.flatMap((c) => Object.entries(c.items).map(([item, [size]]) => `${c.name}: ${item} = ${size}`)).join("\n")}`;

type Item = Record<string, unknown>;

// Replaces the AI's numbers with the published ones for every item it matched.
export function applyMenu(input: Item, chains: Chain[]): Item {
  const items = Array.isArray(input.items) ? (input.items as Item[]) : [];
  let known = 0, sodium = 0, matched = 0;
  const priced = items.map((item) => {
    const chain = chains.find((c) => String(item.menu_item ?? "").startsWith(`${c.name}: `));
    const name = String(item.menu_item ?? "").slice((chain?.name.length ?? 0) + 2);
    const row = chain && Object.hasOwn(chain.items, name) ? chain.items[name] : undefined;
    const servings = Math.min(20, Number(item.servings));
    if (!chain || !row || !(servings > 0)) return item;
    const [size, grams, calories, protein, carbs, fat, salt] = row;
    matched++;
    if (salt !== null) { known++; sodium += salt * servings; }
    return {
      ...item, name, calories: calories * servings, protein: protein * servings, carbs: carbs * servings, fat: fat * servings,
      grams: grams ? Math.round(grams * servings) : 0,
      portion: servings === 1 ? size : `${Math.round(servings * 100) / 100} × ${size}`,
      from: chain.name,
    };
  });
  if (!matched) return input;
  return { ...input, items: priced, ...(known === items.length ? { sodium: Math.round(sodium) } : {}) };
}

// Orders food search results by how closely the name matches what was typed.
// The food databases match any field and sort by their own rules, so "eggs"
// can return mayonnaise and chocolate before eggs.

interface Food { name: string; brand: string; generic?: boolean; calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number }

const words = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9%]+/).filter(Boolean).map(stem);

// Enough to treat plurals as equal: eggs/egg, berries/berry, cookies/cookie, tomatoes/tomato
function stem(w: string) {
  if (w.length < 4) return w;
  return w.replace(/ies$|ie$|y$/, "i").replace(/oes$/, "o").replace(/([^s])s$/, "$1");
}

// One added, missing, swapped or changed letter
function oneTypo(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

const FILLER = new Set(["a", "an", "the", "of", "with", "and", "in", "or"]);

function match(token: string, target: string[], last: boolean) {
  if (target.includes(token)) return 1;
  if (token.length >= 5 && target.some((w) => oneTypo(token, w))) return 0.8;
  // The last word may be half typed
  if (last && token.length >= 3 && target.some((w) => w.startsWith(token))) return 0.5;
  return 0;
}

// Forms people rarely mean unless they say so
const UNUSUAL = /\b(dried|dehydrated|powder(ed)?|frozen|canned|salted|substitute|imitation|infant|baby ?food|industrial|unenriched|glutinous|fluid|dry)\b/gi;

// Entries whose calories don't fit their protein, carbs and fat are missing or mistyped data
function suspect(f: Food) {
  if (f.calories == null) return false;
  const fromMacros = (f.protein_g ?? 0) * 4 + (f.carbs_g ?? 0) * 4 + (f.fat_g ?? 0) * 9;
  return Math.abs(f.calories - fromMacros) > Math.max(40, Math.max(f.calories, fromMacros) * 0.4);
}

// `close` = how many results at the front contain everything that was typed.
export function rankFoods<T extends Food>(query: string, foods: T[]): { results: T[]; close: number } {
  const all = words(query);
  const tokens = all.filter((t) => !FILLER.has(t));
  const q = tokens.length ? tokens : all;
  if (!q.length) return { results: foods, close: foods.length };

  // Zero calories is right for diet soda, but missing data when most matches have calories
  const zero = (f: Food) => f.calories === 0;
  const zeroIsOdd = foods.filter(zero).length < foods.length / 3;

  const scored = foods.map((food, order) => {
    const name = words(food.name), brand = words(food.brand);
    const hits = q.map((t, i) => Math.max(match(t, name, i === q.length - 1), match(t, brand, i === q.length - 1) * 0.9));
    const weakest = Math.min(...hits);
    const content = name.filter((w) => !FILLER.has(w));
    const extra = content.filter((w) => !q.some((t) => match(t, [w], true))).length;
    const phrase = ` ${name.join(" ")} `.includes(` ${q.join(" ")} `);
    // USDA names lead with the food, then its details: "Egg, whole, raw, fresh"
    const plain = /^[^,]+,/.test(food.name) && words(food.name.split(",")[0]).every((w) => q.includes(w));
    // Otherwise the food itself is usually the last word: "wheat bread", not "bread crumbs"
    const isTheFood = content.length > 0 && (q.includes(content[content.length - 1]) || plain);
    const score = (hits.reduce((s, h) => s + h, 0) / q.length) * 10 - Math.min(extra, 6) * (plain ? 0.15 : 0.5) + (phrase ? 1 : 0) + (isTheFood ? 1.5 : 0);
    const unusual = food.name.match(UNUSUAL)?.some((w) => !query.toLowerCase().includes(w.toLowerCase()));
    return { food, order, score: score - (unusual ? 1.5 : 0) - (suspect(food) || (zeroIsOdd && zero(food)) ? 4 : 0), weakest, plain };
  });
  // Lead with a few plain foods ("Egg, whole, raw, fresh"), then products
  scored.filter((s) => s.food.generic && s.plain).sort((a, b) => b.score - a.score || a.order - b.order).slice(0, 3).forEach((s) => { s.score += 3; });
  // "egg" shouldn't count eggplant as close once real egg results exist
  const bar = scored.some((s) => s.weakest >= 0.7) ? 0.7 : 0.4;
  const isClose = (s: { weakest: number }) => s.weakest >= bar;
  scored.sort((a, b) => Number(isClose(b)) - Number(isClose(a)) || b.score - a.score || a.order - b.order);
  return { results: scored.map((s) => s.food), close: scored.filter(isClose).length };
}

// Eating styles. Studies comparing diets for weight loss (low carb vs low fat, Mediterranean, high
// protein, time-restricted eating…) find similar results when calories are the same — the best one is
// the one you can keep up. So the plan offers them all: pick the way of eating you enjoy, and the
// meal planner leans its recipe choices that way while keeping your calories and protein.

const RED_MEAT = new Set(['beef_mince', 'pork_tenderloin']);
const MED = new Set(['olive_oil', 'salmon', 'cod', 'tuna_can', 'salmon_can', 'shrimp', 'mackerel', 'lentils', 'chickpeas', 'white_beans', 'kidney_beans', 'black_beans', 'walnuts', 'almonds', 'olives', 'feta', 'tomato', 'cherry_tomato', 'spinach', 'zucchini', 'pepper']);

export const STYLES = {
  balanced: { label: 'Balanced', emoji: '🥗', hint: 'A bit of everything: protein, vegetables, whole grains and fruit.' },
  low_carb: { label: 'Low carb', emoji: '🥩', hint: 'Fewer bread, rice, pasta and potatoes; more protein, vegetables and healthy fats.', maxCarb: 0.3 },
  lchf: { label: 'Low carb, high fat', emoji: '🥑', hint: 'Very few starches and sugars; eggs, fish, cheese, avocado, nuts and olive oil.', maxCarb: 0.17, minFat: 0.4 },
  high_protein: { label: 'High protein', emoji: '🍗', hint: 'Protein at every meal and snack — the most filling way to eat less.', protein: 2 },
  high_fibre: { label: 'High fibre', emoji: '🌾', hint: 'Beans, lentils, whole grains, vegetables and fruit — great for fullness and your gut.', fibre: 1.25 },
  mediterranean: { label: 'Mediterranean', emoji: '🫒', hint: 'Olive oil, fish, legumes, vegetables and nuts; little red meat.', med: true },
};
export const styleOf = (prefs) => STYLES[prefs?.style] || STYLES.balanced;

/** Share of a recipe's calories from carbs and fat. */
export const shares = (n) => ({ carb: (n.c * 4) / Math.max(1, n.kcal), fat: (n.f * 9) / Math.max(1, n.kcal) });

/** How well a recipe fits a style (added to the planner's score). */
export function styleBonus(style, recipe, n) {
  let b = 0;
  const { carb, fat } = shares(n);
  if (style.maxCarb != null) b -= Math.max(0, carb - style.maxCarb) * 12; // over the carb ceiling: strongly avoid
  if (style.minFat != null) b += Math.min(0, fat - style.minFat) * 6;
  if (style.protein) b += ((n.p * 4) / n.kcal) * 4 * (style.protein - 1);
  if (style.fibre) b += (n.fib / (n.kcal / 100)) * 0.6;
  if (style.med) {
    const ids = recipe.ingredients.map(([f]) => f);
    b += ids.filter((f) => MED.has(f)).length * 0.25 - ids.filter((f) => RED_MEAT.has(f)).length * 1.2;
  }
  return b;
}

/**
 * Your meals: breakfast or not, and 0–3 snacks. Calories are shared out so main meals carry most.
 * Returns { slot: share } in planning order (main meals first, so protein is front-loaded).
 */
export function slotSplit(meals, kcal) {
  const snacks = Math.max(Number(meals?.snacks) || 0, kcal >= 3200 ? 2 : 0);
  const n = Math.min(3, snacks);
  const each = n === 1 ? 0.12 : n === 2 ? 0.09 : n === 3 ? 0.08 : 0;
  const mains = meals?.breakfast === false ? { lunch: 0.45, dinner: 0.55 } : { breakfast: 0.27, lunch: 0.33, dinner: 0.4 };
  const k = 1 - each * n;
  const out = Object.fromEntries(Object.entries(mains).map(([s, v]) => [s, v * k]));
  ['snack', 'snack2', 'snack3'].slice(0, n).forEach((s) => (out[s] = each));
  return out;
}

/** Intermittent fasting windows (hours fasting : hours eating). */
export const FASTS = { 0: 'Off', 12: '12:12', 14: '14:10', 16: '16:8' };

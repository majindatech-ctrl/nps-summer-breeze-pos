import { MenuCategory, Product } from '../types/pos';

const DRINK_CATEGORY_REGEX =
  /^(drinks?|cocktails?|mocktails?|beverages?|bar|wine|beer|spirits|hot drinks?|coffee|tea|smoothies?|juices?)$/i;

const DRINK_KEYWORD_REGEX =
  /drink|cocktail|mocktail|beverage|\bbar\b|wine|beer|spirit|coffee|espresso|latte|cappuccino|iced tea|shandy|juice/i;

export function isDrinkCategory(category: string | undefined | null): boolean {
  const clean = (category || '').trim();
  if (!clean) return false;
  if (/dessert|bakery|pastry|cake|food|burger|braai|pizza|seafood|breakfast/i.test(clean)) {
    return false;
  }
  return DRINK_CATEGORY_REGEX.test(clean) || DRINK_KEYWORD_REGEX.test(clean);
}

export function isFoodCategory(category: string | undefined | null): boolean {
  const clean = (category || '').trim();
  if (!clean) return true;
  return !isDrinkCategory(clean);
}

export function isDrinkProduct(product: Pick<Product, 'category' | 'name'>): boolean {
  if (isDrinkCategory(product.category)) return true;
  const cat = (product.category || '').trim().toLowerCase();
  if (cat && !isDrinkCategory(cat)) return false;
  return /iced tea|flat white|coffee|shandy|cocktail|mojito|margarita|gin|beer|wine/i.test(
    product.name
  );
}

export function isFoodProduct(product: Pick<Product, 'category' | 'name'>): boolean {
  return !isDrinkProduct(product);
}

export const FOOD_SUGGESTED_CATEGORIES: MenuCategory[] = [
  'Burgers',
  'Braai-Grill',
  'Pizza',
  'Seafood',
  'Breakfast',
  'Desserts',
  'Bakery',
];

export const DRINK_SUGGESTED_CATEGORIES: MenuCategory[] = [
  'Drinks',
  'Cocktails',
  'Mocktails',
  'Wine & Beer',
  'Hot Drinks',
];

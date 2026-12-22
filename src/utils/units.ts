import {
  Ingredient,
  IngredientBaseUnit,
  MeasurementUnit,
  Recipe,
} from '../types/pos';

export const UNIT_OPTIONS: Array<{ value: MeasurementUnit; label: string }> = [
  { value: 'kg', label: 'KG' },
  { value: 'L', label: 'Litre' },
  { value: 'g', label: 'Grams' },
  { value: 'ml', label: 'ml' },
  { value: 'units', label: 'Units' },
];

export function formatUnitLabel(unit: MeasurementUnit): string {
  const match = UNIT_OPTIONS.find((u) => u.value === unit);
  return match ? match.label : unit;
}

export function getCompatibleUnits(
  baseUnit: IngredientBaseUnit
): MeasurementUnit[] {
  if (baseUnit === 'kg' || baseUnit === 'g') return ['kg', 'g'];
  if (baseUnit === 'L' || baseUnit === 'ml') return ['L', 'ml'];
  return ['units'];
}

export function getDefaultRecipeUnit(
  baseUnit: IngredientBaseUnit
): MeasurementUnit {
  if (baseUnit === 'kg' || baseUnit === 'g') return 'g';
  if (baseUnit === 'L' || baseUnit === 'ml') return 'ml';
  return 'units';
}

export function isUnitCompatible(
  unit: MeasurementUnit,
  baseUnit: IngredientBaseUnit
): boolean {
  if (baseUnit === 'kg' || baseUnit === 'g') {
    return unit === 'kg' || unit === 'g';
  }
  if (baseUnit === 'L' || baseUnit === 'ml') {
    return unit === 'L' || unit === 'ml';
  }
  return unit === 'units';
}

export function convertToBaseUnit(
  quantity: number,
  fromUnit: MeasurementUnit,
  baseUnit: IngredientBaseUnit
): number {
  if (!Number.isFinite(quantity) || quantity <= 0) return 0;
  if (fromUnit === baseUnit) return quantity;

  // Mass conversions
  if (fromUnit === 'g' && baseUnit === 'kg') return quantity / 1000;
  if (fromUnit === 'kg' && baseUnit === 'g') return quantity * 1000;

  // Volume conversions
  if (fromUnit === 'ml' && baseUnit === 'L') return quantity / 1000;
  if (fromUnit === 'L' && baseUnit === 'ml') return quantity * 1000;

  return quantity;
}

export function roundStock(qty: number): number {
  return Math.max(0, Number(qty.toFixed(4)));
}

export function formatBaseQuantity(
  qty: number,
  baseUnit: IngredientBaseUnit
): string {
  const safe = Math.max(0, qty);
  if (baseUnit === 'units') {
    return `${Number.isInteger(safe) ? safe : safe.toFixed(1)} Units`;
  }
  if (baseUnit === 'g') {
    return `${Number.isInteger(safe) ? safe.toLocaleString('en-ZA') : safe.toFixed(1)} g`;
  }
  if (baseUnit === 'ml') {
    return `${Number.isInteger(safe) ? safe.toLocaleString('en-ZA') : safe.toFixed(1)} ml`;
  }
  const label = baseUnit === 'kg' ? 'KG' : 'L';
  return `${safe.toFixed(2)} ${label}`;
}

export function formatSubQuantity(
  qty: number,
  baseUnit: IngredientBaseUnit
): string {
  const safe = Math.max(0, qty);
  if (baseUnit === 'kg') {
    return `${Math.round(safe * 1000).toLocaleString('en-ZA')} g`;
  }
  if (baseUnit === 'g') {
    return `${(safe / 1000).toFixed(3)} KG`;
  }
  if (baseUnit === 'L') {
    return `${Math.round(safe * 1000).toLocaleString('en-ZA')} ml`;
  }
  if (baseUnit === 'ml') {
    return `${(safe / 1000).toFixed(3)} L`;
  }
  return `${Math.floor(safe)} pcs`;
}

export interface RecipePortionSummary {
  portionsAvailable: number;
  limitingIngredientName: string | null;
  recipeCost: number;
  hasMissingIngredient: boolean;
}

export function calculateRecipePortions(
  recipe: Recipe,
  ingredientMap: Map<string, Ingredient>
): RecipePortionSummary {
  if (!recipe.items || recipe.items.length === 0) {
    return {
      portionsAvailable: 0,
      limitingIngredientName: null,
      recipeCost: 0,
      hasMissingIngredient: true,
    };
  }

  let minPortions = Infinity;
  let limitingIngredientName: string | null = null;
  let recipeCost = 0;
  let hasMissingIngredient = false;

  for (const line of recipe.items) {
    const ing = ingredientMap.get(line.ingredientId);
    if (!ing) {
      hasMissingIngredient = true;
      minPortions = 0;
      limitingIngredientName = 'Missing product';
      continue;
    }

    const reqInBase = convertToBaseUnit(line.quantity, line.unit, ing.baseUnit);
    if (reqInBase <= 0) continue;

    recipeCost += reqInBase * ing.costPerUnit;

    const possible = Math.floor((ing.stockQty + 1e-9) / reqInBase);
    if (possible < minPortions) {
      minPortions = possible;
      limitingIngredientName = ing.name;
    }
  }

  return {
    portionsAvailable: minPortions === Infinity ? 0 : Math.max(0, minPortions),
    limitingIngredientName,
    recipeCost: Number(recipeCost.toFixed(2)),
    hasMissingIngredient,
  };
}

export interface StockDeductionProductRef {
  id: string;
  comboItems?: Array<{ productId: string; quantity: number }>;
}

/**
 * Computes total base-unit ingredient deductions for sold line items,
 * handling direct recipes, combo products (recursively, cycle-safe),
 * and unit conversions (e.g., weighed meat in grams deducted from kg stock).
 */
export function computeStockDeductionsForItems(
  lineItems: Array<{ productId: string; baseProductId?: string; quantity: number }>,
  products: StockDeductionProductRef[],
  recipes: Recipe[],
  ingredients: Ingredient[]
): Map<string, number> {
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const recipeMap = new Map(recipes.map((r) => [r.productId, r]));
  const productMap = new Map(products.map((p) => [p.id, p]));
  const deductionsByIng = new Map<string, number>();

  const applyProductDeduction = (
    productId: string,
    qty: number,
    visited: Set<string>
  ) => {
    if (!Number.isFinite(qty) || qty <= 0) return;

    const recipe = recipeMap.get(productId);
    if (recipe) {
      for (const rLine of recipe.items ?? []) {
        const ing = ingMap.get(rLine.ingredientId);
        if (!ing) continue;
        const usedBase = convertToBaseUnit(
          rLine.quantity * qty,
          rLine.unit,
          ing.baseUnit
        );
        if (usedBase > 0) {
          deductionsByIng.set(ing.id, (deductionsByIng.get(ing.id) ?? 0) + usedBase);
        }
      }
    }

    const prod = productMap.get(productId);
    if (prod?.comboItems && prod.comboItems.length > 0 && !visited.has(productId)) {
      const nextVisited = new Set(visited);
      nextVisited.add(productId);
      for (const component of prod.comboItems) {
        if (!component.productId || component.quantity <= 0) continue;
        applyProductDeduction(component.productId, qty * component.quantity, nextVisited);
      }
    }
  };

  for (const soldItem of lineItems) {
    const lookupId = soldItem.baseProductId || soldItem.productId.split('::')[0];
    applyProductDeduction(lookupId, soldItem.quantity, new Set<string>());
  }

  return deductionsByIng;
}


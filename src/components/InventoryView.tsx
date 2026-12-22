import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ClipboardList,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  GoodsReturnLineItem,
  GoodsReturnRecord,
  GrvLineItem,
  GrvRecord,
  Ingredient,
  IngredientBaseUnit,
  MeasurementUnit,
  Product,
  Recipe,
  RecipeIngredientLine,
  StockRequest,
  StockRequestStatus,
  Supplier,
  WastageEntry,
} from '../types/pos';
import {
  calculateRecipePortions,
  convertToBaseUnit,
  formatBaseQuantity,
  formatSubQuantity,
  formatUnitLabel,
  getCompatibleUnits,
  getDefaultRecipeUnit,
  UNIT_OPTIONS,
} from '../utils/units';
import { formatRandComma } from '../utils/rand';
import { isFoodProduct } from '../utils/menuClassification';

function isBarIngredient(ing: Pick<Ingredient, 'name' | 'category' | 'description'>): boolean {
  const txt = `${ing.category} ${ing.name} ${ing.description}`.toLowerCase();
  return /drink|bar|beverage|syrup|lime|lemon|mint|coffee|tea|milk|spirit|wine|beer|juice|soda|mixer|ice|cocktail|rooi/.test(
    txt
  );
}

type InventorySubTab = 'stock' | 'grv' | 'returns' | 'recipes' | 'suppliers' | 'requests' | 'wastage';
export type InventoryRoleMode = 'admin' | 'buyer' | 'receiving' | 'chef' | 'barman';

interface InventoryViewProps {
  products: Product[];
  suppliers: Supplier[];
  ingredients: Ingredient[];
  recipes: Recipe[];
  grvs: GrvRecord[];
  goodsReturns?: GoodsReturnRecord[];
  stockRequests?: StockRequest[];
  wastageEntries?: WastageEntry[];
  inventoryRoleMode?: InventoryRoleMode;
  staffName?: string;
  onAddSupplier: (supplier: Omit<Supplier, 'id'>) => Promise<void> | void;
  onUpdateSupplier: (
    supplierId: string,
    updates: Omit<Supplier, 'id'>
  ) => Promise<void> | void;
  onDeleteSupplier: (supplierId: string) => Promise<void> | void;
  onAddIngredient: (ingredient: Omit<Ingredient, 'id'>) => Promise<void> | void;
  onUpdateIngredient: (
    ingredientId: string,
    updates: Omit<Ingredient, 'id'>
  ) => Promise<void> | void;
  onDeleteIngredient: (ingredientId: string) => Promise<void> | void;
  onSaveRecipe: (
    productId: string,
    productName: string,
    items: RecipeIngredientLine[]
  ) => Promise<void> | void;
  onDeleteRecipe: (recipeId: string) => Promise<void> | void;
  onRecordGrv: (grv: {
    supplierId: string;
    invoiceNumber: string;
    receivedDate: string;
    notes: string;
    items: GrvLineItem[];
  }) => Promise<void> | void;
  onRecordGoodsReturn?: (payload: {
    supplierId: string;
    grvNumber?: string;
    reason: string;
    items: GoodsReturnLineItem[];
  }) => void;
  onAddStockRequest?: (req: Omit<StockRequest, 'id' | 'status' | 'createdAtIso'>) => void;
  onUpdateStockRequestStatus?: (reqId: string, nextStatus: StockRequestStatus) => void;
  onRecordWastage?: (entry: Omit<WastageEntry, 'id' | 'createdAtIso'>) => void;
  onQuickAdjustStock?: (ingredientId: string, nextStockQty: number) => Promise<void> | void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  suppliers,
  ingredients,
  recipes,
  grvs,
  goodsReturns = [],
  stockRequests = [],
  wastageEntries = [],
  inventoryRoleMode = 'admin',
  staffName = 'Chef / Buyer',
  onAddSupplier,
  onUpdateSupplier,
  onDeleteSupplier,
  onAddIngredient,
  onUpdateIngredient,
  onDeleteIngredient,
  onSaveRecipe,
  onDeleteRecipe,
  onRecordGrv,
  onRecordGoodsReturn,
  onAddStockRequest,
  onUpdateStockRequestStatus,
  onRecordWastage,
  onQuickAdjustStock,
}) => {
  const isBarman = inventoryRoleMode === 'barman';
  const isChef = inventoryRoleMode === 'chef';

  const allowedTabs: InventorySubTab[] = useMemo(() => {
    switch (inventoryRoleMode) {
      case 'buyer':
        return ['requests', 'suppliers', 'stock'];
      case 'receiving':
        return ['grv', 'returns'];
      case 'chef':
        return ['recipes', 'requests', 'wastage'];
      case 'barman':
        return ['stock', 'requests', 'wastage'];
      default:
        return ['stock', 'suppliers', 'grv', 'returns', 'recipes', 'requests', 'wastage'];
    }
  }, [inventoryRoleMode]);

  const [subTab, setSubTab] = useState<InventorySubTab>(allowedTabs[0] || 'stock');

  React.useEffect(() => {
    if (!allowedTabs.includes(subTab)) {
      setSubTab(allowedTabs[0] || 'stock');
    }
  }, [allowedTabs, subTab]);

  const canCreateGrv = inventoryRoleMode === 'admin' || inventoryRoleMode === 'receiving';
  const canReturnGoods = inventoryRoleMode === 'admin' || inventoryRoleMode === 'receiving';
  const canManageCatalog = inventoryRoleMode === 'admin' || inventoryRoleMode === 'buyer';
  const canApproveRequests = inventoryRoleMode === 'admin' || inventoryRoleMode === 'buyer';

  const [feedbackBanner, setFeedbackBanner] = useState<string>('');
  const [barStockOnly, setBarStockOnly] = useState<boolean>(true);
  const [barCountDrafts, setBarCountDrafts] = useState<Record<string, string>>({});

  // Buyer Request draft state
  const [reqDepartment, setReqDepartment] = useState(
    inventoryRoleMode === 'barman' ? 'Bar & Drinks' : 'Kitchen'
  );
  React.useEffect(() => {
    if (inventoryRoleMode === 'barman') {
      setReqDepartment('Bar & Drinks');
    } else if (inventoryRoleMode === 'chef') {
      setReqDepartment((prev) => (prev === 'Bar & Drinks' ? 'Kitchen' : prev));
    }
  }, [inventoryRoleMode]);

  const scopedIngredients = useMemo(() => {
    if (isBarman) {
      const matches = ingredients.filter(isBarIngredient);
      return matches.length > 0 ? matches : ingredients;
    }
    if (isChef) {
      const matches = ingredients.filter((i) => !isBarIngredient(i));
      return matches.length > 0 ? matches : ingredients;
    }
    return ingredients;
  }, [ingredients, isBarman, isChef]);

  const [reqIngId, setReqIngId] = useState(() => scopedIngredients[0]?.id || ingredients[0]?.id || '');
  const [reqQty, setReqQty] = useState('5');
  const [reqUnit, setReqUnit] = useState<MeasurementUnit>('kg');
  const [reqNotes, setReqNotes] = useState('');

  // Chef / Barman Wastage draft state
  const [wasteIngId, setWasteIngId] = useState(() => scopedIngredients[0]?.id || ingredients[0]?.id || '');
  const [wasteQty, setWasteQty] = useState('0.5');
  const [wasteUnit, setWasteUnit] = useState<MeasurementUnit>('kg');
  const [wasteReason, setWasteReason] = useState(
    isBarman ? 'Spillage / open bottle expiry' : 'Prep trim / spoilage'
  );

  // Return Goods (RTV) draft state
  const [retSupplierId, setRetSupplierId] = useState(() => suppliers[0]?.id || '');
  const [retGrvNumber, setRetGrvNumber] = useState('');
  const [retIngId, setRetIngId] = useState(() => ingredients[0]?.id || '');
  const [retQty, setRetQty] = useState('1');
  const [retUnit, setRetUnit] = useState<MeasurementUnit>('kg');
  const [retReason, setRetReason] = useState('Damaged on arrival');
  const [retCredit, setRetCredit] = useState('');

  const showFeedback = (msg: string) => {
    setFeedbackBanner(msg);
    setTimeout(() => {
      setFeedbackBanner((curr) => (curr === msg ? '' : curr));
    }, 3200);
  };

  const supplierMap = useMemo(() => {
    const map = new Map<string, Supplier>();
    suppliers.forEach((s) => map.set(s.id, s));
    return map;
  }, [suppliers]);

  const ingredientMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    ingredients.forEach((i) => map.set(i.id, i));
    return map;
  }, [ingredients]);

  const recipeByProductId = useMemo(() => {
    const map = new Map<string, Recipe>();
    recipes.forEach((r) => map.set(r.productId, r));
    return map;
  }, [recipes]);

  const lowStockIngredients = useMemo(
    () => ingredients.filter((i) => i.stockQty <= i.lowStockThreshold),
    [ingredients]
  );

  const totalStockValue = useMemo(
    () =>
      ingredients.reduce(
        (sum, ing) => sum + Math.max(0, ing.stockQty) * ing.costPerUnit,
        0
      ),
    [ingredients]
  );

  const portionSummaries = useMemo(() => {
    return products
      .filter((p) => recipeByProductId.has(p.id) && (!isChef || isFoodProduct(p)))
      .map((product) => {
        const recipe = recipeByProductId.get(product.id)!;
        const summary = calculateRecipePortions(recipe, ingredientMap);
        return { product, recipe, summary };
      });
  }, [products, recipeByProductId, ingredientMap, isChef]);

  // ---------------------------------------------------------------------------
  // 1. SUPPLIER MODAL STATE (Add / Edit / Delete)
  // ---------------------------------------------------------------------------
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supError, setSupError] = useState('');
  const [confirmDeleteSupId, setConfirmDeleteSupId] = useState<string | null>(
    null
  );

  const openAddSupplierModal = () => {
    setEditingSupplier(null);
    setSupName('');
    setSupContact('');
    setSupPhone('');
    setSupEmail('');
    setSupAddress('');
    setSupError('');
    setSupplierModalOpen(true);
  };

  const openEditSupplierModal = (sup: Supplier) => {
    setEditingSupplier(sup);
    setSupName(sup.name);
    setSupContact(sup.contactName);
    setSupPhone(sup.phone);
    setSupEmail(sup.email);
    setSupAddress(sup.address);
    setSupError('');
    setSupplierModalOpen(true);
  };

  const handleSupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) {
      setSupError('Supplier name is required.');
      return;
    }
    setSupError('');
    const payload: Omit<Supplier, 'id'> = {
      name: supName.trim().slice(0, 80),
      contactName: supContact.trim().slice(0, 80),
      phone: supPhone.trim().slice(0, 32),
      email: supEmail.trim().slice(0, 120),
      address: supAddress.trim().slice(0, 240),
    };

    if (editingSupplier) {
      await onUpdateSupplier(editingSupplier.id, payload);
      showFeedback(`Updated supplier "${payload.name}".`);
    } else {
      await onAddSupplier(payload);
      showFeedback(`Added supplier "${payload.name}".`);
    }
    setSupplierModalOpen(false);
    setEditingSupplier(null);
  };

  // ---------------------------------------------------------------------------
  // 2. RAW INGREDIENT / PRODUCT MODAL STATE (Add / Edit / Delete)
  // ---------------------------------------------------------------------------
  const [stockSearch, setStockSearch] = useState('');
  const [showLowOnly, setShowLowOnly] = useState(false);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingIngredient, setEditingIngredient] =
    useState<Ingredient | null>(null);
  const [ingName, setIngName] = useState('');
  const [ingDescription, setIngDescription] = useState('');
  const [ingCategory, setIngCategory] = useState('');
  const [ingBaseUnit, setIngBaseUnit] = useState<IngredientBaseUnit>('kg');
  const [ingPrice, setIngPrice] = useState('');
  const [ingSupplierId, setIngSupplierId] = useState('');
  const [ingStockQty, setIngStockQty] = useState('0');
  const [ingLowThreshold, setIngLowThreshold] = useState('0');
  const [ingFormError, setIngFormError] = useState('');
  const [confirmDeleteIngId, setConfirmDeleteIngId] = useState<string | null>(
    null
  );

  const openAddProductModal = () => {
    setEditingIngredient(null);
    setIngName('');
    setIngDescription('');
    setIngCategory('');
    setIngBaseUnit('kg');
    setIngPrice('');
    setIngSupplierId(suppliers[0]?.id || '');
    setIngStockQty('0');
    setIngLowThreshold('0');
    setIngFormError('');
    setProductModalOpen(true);
  };

  const openEditProductModal = (ing: Ingredient) => {
    setEditingIngredient(ing);
    setIngName(ing.name);
    setIngDescription(ing.description);
    setIngCategory(ing.category);
    setIngBaseUnit(ing.baseUnit);
    setIngPrice(ing.costPerUnit.toFixed(2));
    setIngSupplierId(ing.supplierId);
    setIngStockQty(String(ing.stockQty));
    setIngLowThreshold(String(ing.lowStockThreshold));
    setIngFormError('');
    setProductModalOpen(true);
  };

  const handleIngSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = ingStockQty.trim() === '' ? 0 : parseFloat(ingStockQty);
    const threshold =
      ingLowThreshold.trim() === '' ? 0 : parseFloat(ingLowThreshold);
    const price = parseFloat(ingPrice);

    if (!ingName.trim()) {
      setIngFormError('Product name is required.');
      return;
    }
    if (!ingCategory.trim()) {
      setIngFormError('Category is required.');
      return;
    }
    if (Number.isNaN(price) || price < 0) {
      setIngFormError('Enter a valid price in Rand.');
      return;
    }
    if (Number.isNaN(qty) || qty < 0) {
      setIngFormError('Stock quantity must be 0 or greater.');
      return;
    }
    if (Number.isNaN(threshold) || threshold < 0) {
      setIngFormError('Low stock alert level must be 0 or greater.');
      return;
    }

    setIngFormError('');
    const payload: Omit<Ingredient, 'id'> = {
      name: ingName.trim().slice(0, 80),
      description: ingDescription.trim().slice(0, 200),
      category: ingCategory.trim().slice(0, 50),
      baseUnit: ingBaseUnit,
      stockQty: Number(qty.toFixed(4)),
      lowStockThreshold: Number(threshold.toFixed(4)),
      costPerUnit: Number(price.toFixed(2)),
      supplierId: ingSupplierId,
    };

    if (editingIngredient) {
      await onUpdateIngredient(editingIngredient.id, payload);
      showFeedback(`Updated product "${payload.name}".`);
    } else {
      await onAddIngredient(payload);
      showFeedback(`Added product "${payload.name}".`);
    }

    setProductModalOpen(false);
    setEditingIngredient(null);
  };

  const filteredIngredients = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    const baseList = isBarman && barStockOnly ? scopedIngredients : ingredients;
    return baseList.filter((ing) => {
      if (showLowOnly && ing.stockQty > ing.lowStockThreshold) return false;
      if (!q) return true;
      const supName = supplierMap.get(ing.supplierId)?.name || '';
      return (
        ing.name.toLowerCase().includes(q) ||
        ing.description.toLowerCase().includes(q) ||
        ing.category.toLowerCase().includes(q) ||
        supName.toLowerCase().includes(q)
      );
    });
  }, [ingredients, scopedIngredients, isBarman, barStockOnly, stockSearch, showLowOnly, supplierMap]);

  // ---------------------------------------------------------------------------
  // 3. GRV MODAL & HISTORY STATE (Uses ONLY User's Suppliers & Products)
  // ---------------------------------------------------------------------------
  const [grvModalOpen, setGrvModalOpen] = useState(false);
  const [grvSupplierId, setGrvSupplierId] = useState('');
  const [grvInvoiceNumber, setGrvInvoiceNumber] = useState('');
  const [grvReceivedDate, setGrvReceivedDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [grvNotes, setGrvNotes] = useState('');
  const [grvLines, setGrvLines] = useState<
    Array<{
      ingredientId: string;
      quantity: string;
      unit: MeasurementUnit;
      cost: string;
    }>
  >([]);
  const [grvError, setGrvError] = useState('');
  const [grvSubmitting, setGrvSubmitting] = useState(false);
  const [grvSearch, setGrvSearch] = useState('');

  const openCreateGrvModal = (preset?: {
    supplierId?: string;
    ingredient?: Ingredient;
  }) => {
    const chosenSupId =
      preset?.supplierId && supplierMap.has(preset.supplierId)
        ? preset.supplierId
        : preset?.ingredient?.supplierId &&
            supplierMap.has(preset.ingredient.supplierId)
          ? preset.ingredient.supplierId
          : suppliers[0]?.id || '';

    const chosenIng = preset?.ingredient || ingredients[0];

    setGrvSupplierId(chosenSupId);
    setGrvInvoiceNumber('');
    setGrvReceivedDate(new Date().toISOString().slice(0, 10));
    setGrvNotes('');
    setGrvError('');
    setGrvLines(
      chosenIng
        ? [
            {
              ingredientId: chosenIng.id,
              quantity: '1',
              unit: chosenIng.baseUnit,
              cost: chosenIng.costPerUnit.toFixed(2),
            },
          ]
        : []
    );
    setSubTab('grv');
    setGrvModalOpen(true);
  };

  const handleAddGrvLine = () => {
    if (ingredients.length === 0 || grvLines.length >= 30) return;
    const nextIng =
      ingredients.find(
        (ing) => !grvLines.some((l) => l.ingredientId === ing.id)
      ) || ingredients[0];
    setGrvLines((prev) => [
      ...prev,
      {
        ingredientId: nextIng.id,
        quantity: '1',
        unit: nextIng.baseUnit,
        cost: nextIng.costPerUnit.toFixed(2),
      },
    ]);
  };

  const handleGrvLineIngredientChange = (index: number, nextIngId: string) => {
    const ing = ingredientMap.get(nextIngId);
    setGrvLines((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line;
        const unit = ing ? ing.baseUnit : line.unit;
        const qtyNum = parseFloat(line.quantity) || 1;
        return {
          ...line,
          ingredientId: nextIngId,
          unit,
          cost: ing ? (ing.costPerUnit * qtyNum).toFixed(2) : line.cost,
        };
      })
    );
  };

  const handleGrvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grvSupplierId || !supplierMap.has(grvSupplierId)) {
      setGrvError('Select a supplier from your supplier list.');
      return;
    }
    if (!grvInvoiceNumber.trim()) {
      setGrvError('Enter the supplier invoice number.');
      return;
    }
    if (grvLines.length === 0) {
      setGrvError('Add at least one product from your product list.');
      return;
    }

    const parsedItems: GrvLineItem[] = [];
    for (const line of grvLines) {
      const ing = ingredientMap.get(line.ingredientId);
      const qty = parseFloat(line.quantity);
      const cost = parseFloat(line.cost);
      if (!ing) {
        setGrvError('Each line must select one of your products.');
        return;
      }
      if (Number.isNaN(qty) || qty <= 0) {
        setGrvError(`Enter a valid quantity greater than 0 for ${ing.name}.`);
        return;
      }
      if (Number.isNaN(cost) || cost < 0) {
        setGrvError(`Enter a valid cost in Rand for ${ing.name}.`);
        return;
      }
      parsedItems.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        quantity: Number(qty.toFixed(4)),
        unit: line.unit,
        cost: Number(cost.toFixed(2)),
      });
    }

    setGrvError('');
    setGrvSubmitting(true);
    try {
      await onRecordGrv({
        supplierId: grvSupplierId,
        invoiceNumber: grvInvoiceNumber.trim().slice(0, 60),
        receivedDate:
          grvReceivedDate || new Date().toISOString().slice(0, 10),
        notes: grvNotes.trim().slice(0, 240),
        items: parsedItems,
      });
      setGrvModalOpen(false);
      showFeedback(
        `GRV posted for invoice ${grvInvoiceNumber.trim()} — stock updated.`
      );
    } finally {
      setGrvSubmitting(false);
    }
  };

  const grvTotalDraft = useMemo(
    () =>
      grvLines.reduce((sum, l) => {
        const val = parseFloat(l.cost);
        return sum + (Number.isNaN(val) ? 0 : val);
      }, 0),
    [grvLines]
  );

  const filteredGrvs = useMemo(() => {
    const q = grvSearch.trim().toLowerCase();
    if (!q) return grvs;
    return grvs.filter(
      (g) =>
        g.grvNumber.toLowerCase().includes(q) ||
        g.invoiceNumber.toLowerCase().includes(q) ||
        g.supplierName.toLowerCase().includes(q) ||
        g.items.some((i) => i.ingredientName.toLowerCase().includes(q))
    );
  }, [grvs, grvSearch]);

  // ---------------------------------------------------------------------------
  // 4. RECIPES / BILL OF MATERIALS (BOM) STATE
  // ---------------------------------------------------------------------------
  const [recipeSearch, setRecipeSearch] = useState('');
  const [selectedRecipeProductId, setSelectedRecipeProductId] = useState<string>(
    () => products[0]?.id || ''
  );
  const [draftRecipeLines, setDraftRecipeLines] = useState<
    Array<{ ingredientId: string; quantity: string; unit: MeasurementUnit }>
  >([]);
  const [recipeDirty, setRecipeDirty] = useState(false);
  const [recipeError, setRecipeError] = useState('');
  const [confirmClearRecipe, setConfirmClearRecipe] = useState(false);

  const selectedProduct = useMemo(
    () =>
      products.find((p) => p.id === selectedRecipeProductId) || products[0],
    [products, selectedRecipeProductId]
  );

  React.useEffect(() => {
    if (!selectedProduct) return;
    const existing = recipeByProductId.get(selectedProduct.id);
    if (existing) {
      setDraftRecipeLines(
        existing.items.map((item) => ({
          ingredientId: item.ingredientId,
          quantity: String(item.quantity),
          unit: item.unit,
        }))
      );
    } else {
      setDraftRecipeLines([]);
    }
    setRecipeDirty(false);
    setRecipeError('');
    setConfirmClearRecipe(false);
  }, [selectedProduct?.id, recipeByProductId]);

  const draftRecipePreview = useMemo(() => {
    const parsedLines: RecipeIngredientLine[] = draftRecipeLines
      .map((l) => ({
        ingredientId: l.ingredientId,
        quantity: parseFloat(l.quantity) || 0,
        unit: l.unit,
      }))
      .filter((l) => l.quantity > 0 && ingredientMap.has(l.ingredientId));

    return calculateRecipePortions(
      {
        id: selectedProduct?.id || 'draft',
        productId: selectedProduct?.id || 'draft',
        productName: selectedProduct?.name || '',
        items: parsedLines,
      },
      ingredientMap
    );
  }, [draftRecipeLines, ingredientMap, selectedProduct]);

  const handleAddRecipeLine = () => {
    if (ingredients.length === 0 || draftRecipeLines.length >= 25) return;
    const unused =
      ingredients.find(
        (ing) => !draftRecipeLines.some((l) => l.ingredientId === ing.id)
      ) || ingredients[0];
    setDraftRecipeLines((prev) => [
      ...prev,
      {
        ingredientId: unused.id,
        quantity: '1',
        unit: getDefaultRecipeUnit(unused.baseUnit),
      },
    ]);
    setRecipeDirty(true);
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    if (draftRecipeLines.length === 0) {
      setRecipeError('Add at least 1 ingredient product to save this recipe.');
      return;
    }

    const cleanItems: RecipeIngredientLine[] = [];
    for (const line of draftRecipeLines) {
      const ing = ingredientMap.get(line.ingredientId);
      const qty = parseFloat(line.quantity);
      if (!ing) {
        setRecipeError('Choose a valid product for every recipe line.');
        return;
      }
      if (Number.isNaN(qty) || qty <= 0) {
        setRecipeError(`Quantity for ${ing.name} must be greater than 0.`);
        return;
      }
      cleanItems.push({
        ingredientId: ing.id,
        quantity: Number(qty.toFixed(4)),
        unit: line.unit,
      });
    }

    setRecipeError('');
    await onSaveRecipe(selectedProduct.id, selectedProduct.name, cleanItems);
    setRecipeDirty(false);
    showFeedback(
      `Saved recipe for "${selectedProduct.name}" (${cleanItems.length} ingredients).`
    );
  };

  const filteredRecipeProducts = useMemo(() => {
    const roleFiltered = isChef ? products.filter(isFoodProduct) : products;
    const q = recipeSearch.trim().toLowerCase();
    if (!q) return roleFiltered;
    return roleFiltered.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, recipeSearch, isChef]);

  const scopedStockRequests = useMemo(() => {
    if (isBarman) {
      return stockRequests.filter(
        (r) =>
          r.department.toLowerCase().includes('bar') ||
          r.requestedBy.toLowerCase() === staffName.toLowerCase()
      );
    }
    if (isChef) {
      return stockRequests.filter((r) => !r.department.toLowerCase().includes('bar'));
    }
    return stockRequests;
  }, [stockRequests, isBarman, isChef, staffName]);

  const scopedWastageEntries = useMemo(() => {
    if (isBarman) {
      const barIds = new Set(scopedIngredients.map((i) => i.id));
      return wastageEntries.filter(
        (w) =>
          barIds.has(w.ingredientId) ||
          w.reportedBy.toLowerCase() === staffName.toLowerCase()
      );
    }
    if (isChef) {
      const barIds = new Set(ingredients.filter(isBarIngredient).map((i) => i.id));
      return wastageEntries.filter((w) => !barIds.has(w.ingredientId));
    }
    return wastageEntries;
  }, [wastageEntries, scopedIngredients, ingredients, isBarman, isChef, staffName]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1E4636]">
            {inventoryRoleMode === 'receiving'
              ? 'Receiving Goods & Returns'
              : inventoryRoleMode === 'buyer'
                ? 'Buyer · Stock Requests, Suppliers & Ordering'
                : inventoryRoleMode === 'chef'
                  ? 'Chef · Recipes, Kitchen Stock Requests & Wastage'
                  : inventoryRoleMode === 'barman'
                    ? 'Barman · Bar Stock Count, Requests & Wastage'
                    : 'Inventory, Suppliers & GRV Receiving'}
          </h1>
          <p className="text-xs sm:text-sm text-[#4A5D54] mt-0.5">
            {inventoryRoleMode === 'receiving'
              ? 'Receive stock via Goods Received Vouchers (GRV) or process supplier returns.'
              : inventoryRoleMode === 'buyer'
                ? 'Approve kitchen & bar stock requests, place supplier orders, and manage stock items (HR & Till locked).'
                : inventoryRoleMode === 'chef'
                  ? 'Set food menu recipes (BOM), cooking portions, send Kitchen stock requests to Buyer, and log wastage.'
                  : inventoryRoleMode === 'barman'
                    ? 'Count bar beverages & garnishes, submit Bar stock requests to Buyer, and log bar wastage.'
                    : 'Create your own suppliers and raw ingredient products, receive GRVs into stock, and link recipes for automatic deduction on sale.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {canManageCatalog && (
            <>
              <button
                type="button"
                onClick={openAddSupplierModal}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#1E4636] bg-white hover:bg-[#FAF7F0] text-[#1E4636] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Supplier
              </button>
              <button
                type="button"
                onClick={openAddProductModal}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4AF37] bg-[#FBF3D5] hover:bg-[#F5E6B3] text-[#11291F] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            </>
          )}
          {canCreateGrv && (
            <button
              type="button"
              onClick={() => openCreateGrvModal()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <PackageCheck className="w-4 h-4" />
              Create GRV
            </button>
          )}
        </div>
      </div>

      {/* Transient Feedback */}
      {feedbackBanner && (
        <div className="bg-[#E7EFE9] border border-[#1E4636]/25 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#1E4636] flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {feedbackBanner}
          </span>
          <button
            type="button"
            onClick={() => setFeedbackBanner('')}
            aria-label="Dismiss notification"
            className="p-1 hover:bg-[#1E4636]/10 rounded-lg"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2D9C5] rounded-2xl p-4">
          <p className="text-xs font-medium text-[#4A5D54]">My Products</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#1E4636] tabular-nums">
            {ingredients.length}
          </p>
          <p className="mt-0.5 text-[11px] text-[#7A7467] tabular-nums">
            {suppliers.length} supplier{suppliers.length === 1 ? '' : 's'}
          </p>
        </div>

        <div
          className={`border rounded-2xl p-4 ${
            lowStockIngredients.length > 0
              ? 'bg-[#FBF3D5] border-[#D4AF37]'
              : 'bg-white border-[#E2D9C5]'
          }`}
        >
          <p className="text-xs font-medium text-[#4A5D54]">Low Stock Alerts</p>
          <p
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              lowStockIngredients.length > 0
                ? 'text-[#B42318]'
                : 'text-[#1E4636]'
            }`}
          >
            {lowStockIngredients.length}
          </p>
          <p className="mt-0.5 text-[11px] text-[#785A18]">
            {lowStockIngredients.length > 0
              ? 'Reorder via GRV'
              : 'No low stock items'}
          </p>
        </div>

        <div className="bg-white border border-[#E2D9C5] rounded-2xl p-4">
          <p className="text-xs font-medium text-[#4A5D54]">
            Stock Value On Hand
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#9A7412] tabular-nums">
            R{totalStockValue.toFixed(2)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#7A7467]">
            Based on product price
          </p>
        </div>

        <div className="bg-white border border-[#E2D9C5] rounded-2xl p-4">
          <p className="text-xs font-medium text-[#4A5D54]">
            GRVs &amp; Recipes
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#1E4636] tabular-nums">
            {grvs.length}
          </p>
          <p className="mt-0.5 text-[11px] text-[#7A7467] tabular-nums">
            {portionSummaries.length} recipe
            {portionSummaries.length === 1 ? '' : 's'} linked
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Inventory workspace sections"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {(
          [
            {
              id: 'stock' as const,
              label: isBarman
                ? 'Bar Stock Count'
                : lowStockIngredients.length > 0
                  ? `Products & Stock (${lowStockIngredients.length} low)`
                  : 'Products & Stock',
              icon: ClipboardList,
            },
            { id: 'suppliers' as const, label: `Suppliers (${suppliers.length})`, icon: Truck },
            {
              id: 'grv' as const,
              label: `Receiving Goods / GRV (${grvs.length})`,
              icon: PackageCheck,
            },
            {
              id: 'returns' as const,
              label: `Return Goods (${goodsReturns.length})`,
              icon: RotateCcw,
            },
            { id: 'recipes' as const, label: 'Food Recipes (BOM)', icon: BookOpen },
            {
              id: 'requests' as const,
              label: `${
                canApproveRequests
                  ? 'Buyer Requests'
                  : isBarman
                    ? 'Bar Stock Requests'
                    : isChef
                      ? 'Kitchen Stock Requests'
                      : 'Stock Requests'
              } (${scopedStockRequests.filter((r) => r.status !== 'Received').length})`,
              icon: ShoppingCart,
            },
            {
              id: 'wastage' as const,
              label: `${isBarman ? 'Bar Wastage' : 'Wastage'} (${scopedWastageEntries.length})`,
              icon: AlertTriangle,
            },
          ]
        )
          .filter((tab) => allowedTabs.includes(tab.id))
          .map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#C9A227] text-[#0B3D2E] font-bold shadow-xs'
                    : 'bg-white border border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: PRODUCTS / RAW INGREDIENTS & STOCK LEVELS                      */}
      {/* ===================================================================== */}
      {subTab === 'stock' && (
        <div className="space-y-6">
          {/* Low Stock Alert Banner */}
          {lowStockIngredients.length > 0 && (
            <section
              aria-label="Low stock alerts"
              className="bg-[#FBF3D5] border border-[#D4AF37] rounded-2xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#B42318] shrink-0" />
                <div>
                  <h2 className="text-sm font-bold text-[#11291F]">
                    Low Stock Alert ({lowStockIngredients.length}{' '}
                    {lowStockIngredients.length === 1 ? 'product' : 'products'}{' '}
                    at or below minimum)
                  </h2>
                  <p className="text-xs text-[#785A18]">
                    Create a GRV from your supplier to replenish stock.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {lowStockIngredients.map((ing) => {
                  const sup = supplierMap.get(ing.supplierId);
                  return (
                    <div
                      key={ing.id}
                      className="bg-white border border-[#E2D9C5] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#111A16] truncate">
                          {ing.name}
                        </p>
                        <p className="text-[11px] text-[#B42318] font-mono font-semibold tabular-nums mt-0.5">
                          {formatBaseQuantity(ing.stockQty, ing.baseUnit)} left
                          {' · '}min{' '}
                          {formatBaseQuantity(
                            ing.lowStockThreshold,
                            ing.baseUnit
                          )}
                        </p>
                        {sup && (
                          <p className="text-[11px] text-[#4A5D54] truncate">
                            Supplier: {sup.name}
                          </p>
                        )}
                      </div>
                      {canCreateGrv && (
                        <button
                          type="button"
                          onClick={() =>
                            openCreateGrvModal({
                              supplierId: ing.supplierId,
                              ingredient: ing,
                            })
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-[11px] font-semibold whitespace-nowrap shrink-0"
                        >
                          Create GRV
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Products / Raw Ingredients Table */}
          <section className="bg-white border border-[#E2D9C5] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2D9C5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1E4636]">
                  {isBarman
                    ? `Bar Stock Count (${filteredIngredients.length})`
                    : `My Products / Raw Ingredients (${filteredIngredients.length})`}
                </h2>
                <p className="text-xs text-[#4A5D54] mt-0.5">
                  {isBarman
                    ? 'Update physical bar beverage & garnish counts directly and request low items from Buyer.'
                    : 'Manage your own raw stock products in KG, Litre, Grams, ml, or Units.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#4A5D54] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder={isBarman ? 'Search bar stock...' : 'Search products...'}
                    aria-label="Search products"
                    className="min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-[#E2D9C5] text-xs text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
                {isBarman && (
                  <button
                    type="button"
                    onClick={() => setBarStockOnly((v) => !v)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                      barStockOnly
                        ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                        : 'bg-[#FAF7F0] border-[#E2D9C5] text-[#1E4636]'
                    }`}
                  >
                    {barStockOnly ? 'Bar Items Only' : 'All Store Stock'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowLowOnly((v) => !v)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                    showLowOnly
                      ? 'bg-[#D4AF37] border-[#D4AF37] text-[#11291F]'
                      : 'bg-[#FAF7F0] border-[#E2D9C5] text-[#1E4636]'
                  }`}
                >
                  Low Stock Only
                </button>
                {canManageCatalog && (
                  <button
                    type="button"
                    onClick={openAddProductModal}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Product
                  </button>
                )}
              </div>
            </div>

            {ingredients.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-3">
                <p className="text-sm font-bold text-[#1E4636]">
                  No products or raw ingredients added yet
                </p>
                <p className="text-xs text-[#4A5D54] max-w-md mx-auto">
                  Start by adding your own suppliers and raw ingredient products
                  with your chosen unit (KG, Litre, Grams, ml, or Units) and
                  price in Rand.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={openAddSupplierModal}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#1E4636] bg-white text-[#1E4636] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Add Supplier
                  </button>
                  <button
                    type="button"
                    onClick={openAddProductModal}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1E4636] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Add Product
                  </button>
                </div>
              </div>
            ) : filteredIngredients.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <p className="text-sm font-semibold text-[#111A16]">
                  No products match your search
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FAF7F0] border-b border-[#E2D9C5] text-[11px] font-semibold uppercase tracking-wide text-[#4A5D54]">
                      <th className="py-2.5 px-4">Product</th>
                      <th className="py-2.5 px-3">Category &amp; Supplier</th>
                      <th className="py-2.5 px-3 text-right">
                        Remaining Stock
                      </th>
                      <th className="py-2.5 px-3 text-right">Price / Unit</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DA] text-xs">
                    {filteredIngredients.map((ing) => {
                      const isLow = ing.stockQty <= ing.lowStockThreshold;
                      const sup = supplierMap.get(ing.supplierId);
                      const isConfirming = confirmDeleteIngId === ing.id;
                      return (
                        <tr
                          key={ing.id}
                          className={
                            isLow
                              ? 'bg-[#FBF3D5]/55 hover:bg-[#FBF3D5]'
                              : 'hover:bg-[#FAF7F0]'
                          }
                        >
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#111A16] text-sm">
                              {ing.name}
                            </p>
                            {ing.description && (
                              <p className="text-[11px] text-[#4A5D54] line-clamp-1">
                                {ing.description}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-medium text-[#111A16]">
                              {ing.category}
                            </p>
                            <p className="text-[11px] text-[#4A5D54]">
                              {sup ? sup.name : 'No supplier assigned'}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <p className="font-mono font-bold text-sm text-[#1E4636] tabular-nums">
                              {formatBaseQuantity(ing.stockQty, ing.baseUnit)}
                            </p>
                            {ing.baseUnit !== 'units' && (
                              <p className="font-mono text-[11px] text-[#7A7467] tabular-nums">
                                {formatSubQuantity(ing.stockQty, ing.baseUnit)}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-[#9A7412] tabular-nums">
                            R{ing.costPerUnit.toFixed(2)} /{' '}
                            {formatUnitLabel(ing.baseUnit)}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`font-semibold ${
                                isLow ? 'text-[#B42318]' : 'text-[#1E4636]'
                              }`}
                            >
                              {isLow ? 'Low Stock' : 'In Stock'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isBarman && onQuickAdjustStock && (
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.1"
                                    aria-label={`Physical stock count for ${ing.name}`}
                                    value={barCountDrafts[ing.id] ?? String(ing.stockQty)}
                                    onChange={(e) =>
                                      setBarCountDrafts((prev) => ({
                                        ...prev,
                                        [ing.id]: e.target.value,
                                      }))
                                    }
                                    className="w-20 min-h-[34px] px-2 py-1 rounded-lg border border-[#D4C8AA] font-mono text-xs text-[#0B3D2E] bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const parsed = parseFloat(
                                        barCountDrafts[ing.id] ?? String(ing.stockQty)
                                      );
                                      if (Number.isNaN(parsed) || parsed < 0) return;
                                      void onQuickAdjustStock(ing.id, Number(parsed.toFixed(4)));
                                      showFeedback(
                                        `Updated ${ing.name} count to ${formatBaseQuantity(parsed, ing.baseUnit)}.`
                                      );
                                    }}
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-[11px] font-bold whitespace-nowrap"
                                  >
                                    Save Count
                                  </button>
                                </div>
                              )}
                              {isBarman && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReqDepartment('Bar & Drinks');
                                    setReqIngId(ing.id);
                                    setReqUnit(ing.baseUnit);
                                    setSubTab('requests');
                                  }}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#C9A227] bg-[#FBF3D5] text-[#0B3D2E] text-[11px] font-bold whitespace-nowrap"
                                >
                                  Request
                                </button>
                              )}
                              {canCreateGrv && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCreateGrvModal({
                                      supplierId: ing.supplierId,
                                      ingredient: ing,
                                    })
                                  }
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-[11px] font-semibold whitespace-nowrap"
                                >
                                  + GRV
                                </button>
                              )}
                              {canManageCatalog && (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Edit ${ing.name}`}
                                    onClick={() => openEditProductModal(ing)}
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2D9C5] bg-white hover:bg-[#F5F0E6] text-[#1E4636] text-[11px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Edit
                                  </button>
                                  {isConfirming ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void onDeleteIngredient(ing.id);
                                        setConfirmDeleteIngId(null);
                                      }}
                                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold"
                                    >
                                      Confirm
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`Delete ${ing.name}`}
                                      onClick={() => setConfirmDeleteIngId(ing.id)}
                                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#E2D9C5] text-[#8C8577] hover:text-red-700 hover:bg-red-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Portions Capacity Report */}
          {portionSummaries.length > 0 && !isBarman && (
            <section className="bg-white border border-[#E2D9C5] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2D9C5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#1E4636]">
                    Portions You Can Make From Current Stock
                  </h2>
                  <p className="text-xs text-[#4A5D54] mt-0.5">
                    Calculated automatically from your recipes and remaining raw
                    stock.
                  </p>
                </div>
                {allowedTabs.includes('recipes') && (
                  <button
                    type="button"
                    onClick={() => setSubTab('recipes')}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D4AF37] bg-[#FBF6E3] hover:bg-[#F5E6B3] text-[#1E4636] text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
                  >
                    Manage Recipes
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FAF7F0] border-b border-[#E2D9C5] text-[11px] font-semibold uppercase tracking-wide text-[#4A5D54]">
                      <th className="py-2.5 px-4">Menu Product</th>
                      <th className="py-2.5 px-3 text-right">Recipe Cost</th>
                      <th className="py-2.5 px-3 text-right">Menu Price</th>
                      <th className="py-2.5 px-3 text-right">
                        Portions Can Make
                      </th>
                      <th className="py-2.5 px-4">Limiting Product</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DA] text-xs">
                    {portionSummaries.map(({ product, recipe, summary }) => {
                      const lowPortions = summary.portionsAvailable <= 5;
                      return (
                        <tr key={product.id} className="hover:bg-[#FAF7F0]">
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRecipeProductId(product.id);
                                setSubTab('recipes');
                              }}
                              className="font-semibold text-sm text-[#1E4636] hover:underline text-left"
                            >
                              {product.name}
                            </button>
                            <p className="text-[11px] text-[#4A5D54] mt-0.5">
                              {recipe.items
                                .map((line) => {
                                  const ing = ingredientMap.get(
                                    line.ingredientId
                                  );
                                  return `${line.quantity}${line.unit} ${
                                    ing?.name || 'Missing'
                                  }`;
                                })
                                .join(' · ')}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-[#4A5D54] tabular-nums">
                            R{summary.recipeCost.toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-[#9A7412] tabular-nums">
                            R{product.price.toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <span
                              className={`font-mono font-bold text-sm tabular-nums ${
                                summary.portionsAvailable === 0
                                  ? 'text-[#B42318]'
                                  : lowPortions
                                    ? 'text-[#9A7412]'
                                    : 'text-[#1E4636]'
                              }`}
                            >
                              {summary.portionsAvailable} portions
                            </span>
                          </td>
                          <td className="py-3 px-4 text-[#4A5D54]">
                            {summary.limitingIngredientName || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: SUPPLIERS DIRECTORY                                             */}
      {/* ===================================================================== */}
      {subTab === 'suppliers' && (
        <section className="bg-white border border-[#E2D9C5] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2D9C5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1E4636]">
                My Suppliers ({suppliers.length})
              </h2>
              <p className="text-xs text-[#4A5D54] mt-0.5">
                Add, edit, or delete your suppliers. GRVs pull directly from
                this list.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddSupplierModal}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Supplier
            </button>
          </div>

          {suppliers.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <p className="text-sm font-bold text-[#1E4636]">
                No suppliers created yet
              </p>
              <p className="text-xs text-[#4A5D54] max-w-md mx-auto">
                Click Add Supplier to enter your supplier name, contact person,
                phone, email, and address.
              </p>
              <button
                type="button"
                onClick={openAddSupplierModal}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1E4636] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add Supplier
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DA]">
              {suppliers.map((sup) => {
                const linkedCount = ingredients.filter(
                  (i) => i.supplierId === sup.id
                ).length;
                const isConfirming = confirmDeleteSupId === sup.id;
                return (
                  <div
                    key={sup.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF7F0]"
                  >
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-sm font-bold text-[#111A16]">
                        {sup.name}
                      </h3>
                      <p className="text-xs text-[#4A5D54]">
                        {sup.contactName || 'No contact person'}
                        {sup.phone ? ` · ${sup.phone}` : ''}
                        {sup.email ? ` · ${sup.email}` : ''}
                      </p>
                      <p className="text-[11px] text-[#7A7467]">
                        {sup.address || 'No address recorded'} · {linkedCount}{' '}
                        linked product{linkedCount === 1 ? '' : 's'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          openCreateGrvModal({ supplierId: sup.id })
                        }
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-semibold whitespace-nowrap"
                      >
                        Create GRV
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit ${sup.name}`}
                        onClick={() => openEditSupplierModal(sup)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#E2D9C5] bg-white hover:bg-[#F5F0E6] text-[#1E4636] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      {isConfirming ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteSupplier(sup.id);
                              setConfirmDeleteSupId(null);
                            }}
                            className="min-h-[36px] px-2.5 py-1 rounded-xl bg-red-600 text-white text-xs font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSupId(null)}
                            className="min-h-[36px] px-2 py-1 rounded-xl border border-[#E2D9C5] text-xs text-[#4A5D54]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete ${sup.name}`}
                          onClick={() => setConfirmDeleteSupId(sup.id)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-[#E2D9C5] text-[#8C8577] hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: GRV RECEIVING LEDGER                                            */}
      {/* ===================================================================== */}
      {subTab === 'grv' && (
        <section className="bg-white border border-[#E2D9C5] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2D9C5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1E4636]">
                Goods Received Vouchers ({filteredGrvs.length})
              </h2>
              <p className="text-xs text-[#4A5D54] mt-0.5">
                Every GRV pulls strictly from your own suppliers and products
                and increases stock on hand.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#4A5D54] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={grvSearch}
                  onChange={(e) => setGrvSearch(e.target.value)}
                  placeholder="Search GRV, invoice..."
                  aria-label="Search GRV history"
                  className="min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-[#E2D9C5] text-xs text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>
              {canCreateGrv && (
                <button
                  type="button"
                  onClick={() => openCreateGrvModal()}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <PackageCheck className="w-4 h-4" />
                  Create GRV
                </button>
              )}
            </div>
          </div>

          {filteredGrvs.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <p className="text-sm font-bold text-[#1E4636]">
                No GRVs recorded yet
              </p>
              <p className="text-xs text-[#4A5D54] max-w-md mx-auto">
                {canCreateGrv
                  ? 'Add at least one supplier and one product, then click Create GRV to receive stock against a supplier invoice.'
                  : 'Goods received by the Receiving desk will appear here for Buyer verification.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {canManageCatalog && suppliers.length === 0 && (
                  <button
                    type="button"
                    onClick={openAddSupplierModal}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#1E4636] bg-white text-[#1E4636] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Add Supplier
                  </button>
                )}
                {canManageCatalog && ingredients.length === 0 && (
                  <button
                    type="button"
                    onClick={openAddProductModal}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4AF37] bg-[#FBF3D5] text-[#11291F] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Add Product
                  </button>
                )}
                {canCreateGrv && (
                  <button
                    type="button"
                    onClick={() => openCreateGrvModal()}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1E4636] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <PackageCheck className="w-4 h-4" />
                    Create GRV
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DA]">
              {filteredGrvs.map((grv) => (
                <div
                  key={grv.id}
                  className="p-4 sm:px-5 space-y-2 hover:bg-[#FAF7F0]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-sm font-bold text-[#1E4636]">
                        {grv.grvNumber}
                      </span>
                      <span className="mx-2 text-[#C8BEAA]">·</span>
                      <span className="text-xs font-semibold text-[#111A16]">
                        {grv.supplierName}
                      </span>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#9A7412] tabular-nums">
                      R{grv.totalCost.toFixed(2)}
                    </span>
                  </div>

                  <p className="text-xs text-[#4A5D54] font-mono tabular-nums">
                    Invoice: {grv.invoiceNumber} · Date: {grv.receivedDate}
                  </p>

                  <div className="bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl p-2.5 divide-y divide-[#EFE8DA]">
                    {grv.items.map((item, idx) => (
                      <div
                        key={`${grv.id}-${item.ingredientId}-${idx}`}
                        className="py-1 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-[#111A16]">
                          {item.ingredientName}
                        </span>
                        <span className="font-mono text-[#4A5D54] tabular-nums">
                          +{item.quantity} {formatUnitLabel(item.unit)} ·{' '}
                          <span className="font-semibold text-[#9A7412]">
                            R{item.cost.toFixed(2)}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>

                  {grv.notes && (
                    <p className="text-[11px] text-[#7A7467]">
                      Note: {grv.notes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: RECIPES / BILL OF MATERIALS (BOM)                              */}
      {/* ===================================================================== */}
      {subTab === 'recipes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Menu Product Selector */}
          <section className="lg:col-span-5 bg-white border border-[#E2D9C5] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2D9C5] space-y-2.5">
              <div>
                <h2 className="text-base font-bold text-[#1E4636]">
                  POS Menu Items ({filteredRecipeProducts.length})
                </h2>
                <p className="text-xs text-[#4A5D54] mt-0.5">
                  Select a menu item to link your raw ingredient products for
                  automatic stock deduction on sale.
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#4A5D54] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={recipeSearch}
                  onChange={(e) => setRecipeSearch(e.target.value)}
                  placeholder="Search menu items..."
                  aria-label="Search menu items for recipe"
                  className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-[#E2D9C5] text-xs text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>
            </div>

            <div className="divide-y divide-[#EFE8DA] max-h-[540px] overflow-y-auto">
              {filteredRecipeProducts.map((prod) => {
                const rec = recipeByProductId.get(prod.id);
                const summary = rec
                  ? calculateRecipePortions(rec, ingredientMap)
                  : null;
                const isSelected = selectedProduct?.id === prod.id;
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => setSelectedRecipeProductId(prod.id)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-[#FBF3D5] text-[#11291F]'
                        : 'hover:bg-[#FAF7F0] text-[#111A16]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {prod.name}
                      </p>
                      <p className="text-[11px] text-[#4A5D54] mt-0.5">
                        {prod.category} ·{' '}
                        <span className="font-mono font-semibold text-[#9A7412]">
                          R{prod.price.toFixed(2)}
                        </span>{' '}
                        · {prod.prepMinutes}m
                        {prod.portionSize ? ` · ${prod.portionSize}` : ''}
                        {!prod.available && (
                          <span className="ml-1.5 text-[#B42318] font-bold">· OFF</span>
                        )}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {summary ? (
                        <>
                          <p
                            className={`font-mono text-xs font-bold tabular-nums ${
                              summary.portionsAvailable === 0
                                ? 'text-[#B42318]'
                                : 'text-[#1E4636]'
                            }`}
                          >
                            {summary.portionsAvailable} portions
                          </p>
                          <p className="text-[10px] text-[#4A5D54]">
                            {rec?.items.length} ingredients
                          </p>
                        </>
                      ) : (
                        <span className="text-[11px] text-[#7A7467]">
                          No recipe
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Selected Product Recipe Editor */}
          <section className="lg:col-span-7 bg-white border border-[#E2D9C5] rounded-2xl p-5">
            {!selectedProduct ? (
              <p className="text-sm text-[#4A5D54]">
                Add menu items in Admin / Settings to configure recipes.
              </p>
            ) : ingredients.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-3">
                <p className="text-sm font-bold text-[#1E4636]">
                  Add your raw ingredient products first
                </p>
                <p className="text-xs text-[#4A5D54] max-w-md mx-auto">
                  Recipes link menu dishes to your own Products &amp; Stock
                  list. Create your raw ingredients first, then build recipes
                  for {selectedProduct.name}.
                </p>
                <button
                  type="button"
                  onClick={openAddProductModal}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1E4636] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Add Product
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveRecipe} className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFE8DA]">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9A7412]">
                      Bill of Materials (Recipe)
                    </p>
                    <h2 className="text-lg font-bold text-[#1E4636]">
                      {selectedProduct.name}
                    </h2>
                    <p className="text-xs text-[#4A5D54]">
                      Selling price:{' '}
                      <span className="font-mono font-semibold text-[#9A7412]">
                        R{selectedProduct.price.toFixed(2)}
                      </span>{' '}
                      · Deducted automatically from stock on each sale.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddRecipeLine}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4AF37] bg-[#FBF6E3] hover:bg-[#F5E6B3] text-[#1E4636] text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    Add Ingredient
                  </button>
                </div>

                {/* Live Portion Capacity & Cost Summary */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl p-3">
                    <p className="text-[11px] text-[#4A5D54] font-medium">
                      Can Still Make
                    </p>
                    <p
                      className={`mt-0.5 font-mono text-xl font-bold tabular-nums ${
                        draftRecipeLines.length === 0
                          ? 'text-[#7A7467]'
                          : draftRecipePreview.portionsAvailable === 0
                            ? 'text-[#B42318]'
                            : 'text-[#1E4636]'
                      }`}
                    >
                      {draftRecipeLines.length === 0
                        ? '—'
                        : `${draftRecipePreview.portionsAvailable}`}
                    </p>
                    <p className="text-[10px] text-[#7A7467] truncate">
                      {draftRecipePreview.limitingIngredientName
                        ? `Limit: ${draftRecipePreview.limitingIngredientName}`
                        : 'portions'}
                    </p>
                  </div>

                  <div className="bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl p-3">
                    <p className="text-[11px] text-[#4A5D54] font-medium">
                      Recipe Cost
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold text-[#1E4636] tabular-nums">
                      R{draftRecipePreview.recipeCost.toFixed(2)}
                    </p>
                    <p className="text-[10px] text-[#7A7467]">per 1 portion</p>
                  </div>

                  <div className="bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl p-3">
                    <p className="text-[11px] text-[#4A5D54] font-medium">
                      Gross Margin
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold text-[#9A7412] tabular-nums">
                      R
                      {(
                        selectedProduct.price - draftRecipePreview.recipeCost
                      ).toFixed(2)}
                    </p>
                    <p className="text-[10px] text-[#7A7467]">
                      profit per sale
                    </p>
                  </div>
                </div>

                {/* Recipe Lines */}
                {draftRecipeLines.length === 0 ? (
                  <div className="bg-[#FAF7F0] border border-dashed border-[#D6CCB4] rounded-xl py-8 px-4 text-center">
                    <p className="text-sm font-semibold text-[#1E4636]">
                      No ingredients linked to {selectedProduct.name} yet
                    </p>
                    <p className="text-xs text-[#4A5D54] mt-1">
                      Click &ldquo;Add Ingredient&rdquo; above to pick from your
                      own raw ingredient products.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {draftRecipeLines.map((line, index) => {
                      const ing = ingredientMap.get(line.ingredientId);
                      const compatibleUnits = ing
                        ? getCompatibleUnits(ing.baseUnit)
                        : UNIT_OPTIONS.map((u) => u.value);
                      const qtyNum = parseFloat(line.quantity) || 0;
                      const reqInBase = ing
                        ? convertToBaseUnit(qtyNum, line.unit, ing.baseUnit)
                        : 0;
                      const lineCost = ing ? reqInBase * ing.costPerUnit : 0;
                      const maxPortionsForLine =
                        ing && reqInBase > 0
                          ? Math.floor((ing.stockQty + 1e-9) / reqInBase)
                          : 0;

                      return (
                        <div
                          key={`${line.ingredientId}-${index}`}
                          className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] flex flex-col sm:flex-row sm:items-center gap-2.5"
                        >
                          <div className="flex-1 min-w-0">
                            <select
                              aria-label={`Recipe product ${index + 1}`}
                              value={line.ingredientId}
                              onChange={(e) => {
                                const nextIng = ingredientMap.get(
                                  e.target.value
                                );
                                setDraftRecipeLines((prev) =>
                                  prev.map((l, i) =>
                                    i === index
                                      ? {
                                          ...l,
                                          ingredientId: e.target.value,
                                          unit: nextIng
                                            ? getDefaultRecipeUnit(
                                                nextIng.baseUnit
                                              )
                                            : l.unit,
                                        }
                                      : l
                                  )
                                );
                                setRecipeDirty(true);
                              }}
                              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2D9C5] bg-white text-xs font-semibold text-[#111A16]"
                            >
                              {ingredients.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.name} (
                                  {formatBaseQuantity(
                                    opt.stockQty,
                                    opt.baseUnit
                                  )}{' '}
                                  in stock)
                                </option>
                              ))}
                            </select>
                            {ing && (
                              <p className="text-[11px] text-[#4A5D54] mt-1 font-mono tabular-nums">
                                Cost: R{lineCost.toFixed(2)} · Stock allows{' '}
                                <span className="font-bold text-[#1E4636]">
                                  {maxPortionsForLine}
                                </span>{' '}
                                portions
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              aria-label="Ingredient quantity per portion"
                              value={line.quantity}
                              onChange={(e) => {
                                setDraftRecipeLines((prev) =>
                                  prev.map((l, i) =>
                                    i === index
                                      ? { ...l, quantity: e.target.value }
                                      : l
                                  )
                                );
                                setRecipeDirty(true);
                              }}
                              className="w-24 min-h-[40px] px-2.5 py-1.5 rounded-lg border border-[#E2D9C5] bg-white font-mono text-xs text-[#111A16]"
                            />
                            <select
                              aria-label="Measurement unit"
                              value={line.unit}
                              onChange={(e) => {
                                setDraftRecipeLines((prev) =>
                                  prev.map((l, i) =>
                                    i === index
                                      ? {
                                          ...l,
                                          unit: e.target
                                            .value as MeasurementUnit,
                                        }
                                      : l
                                  )
                                );
                                setRecipeDirty(true);
                              }}
                              className="w-24 min-h-[40px] px-2 py-1.5 rounded-lg border border-[#E2D9C5] bg-white text-xs text-[#111A16]"
                            >
                              {compatibleUnits.map((u) => (
                                <option key={u} value={u}>
                                  {formatUnitLabel(u)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              aria-label="Remove recipe ingredient"
                              onClick={() => {
                                setDraftRecipeLines((prev) =>
                                  prev.filter((_, i) => i !== index)
                                );
                                setRecipeDirty(true);
                              }}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#E2D9C5] bg-white text-[#8C8577] hover:text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {recipeError && (
                  <p className="text-xs font-medium text-[#B42318]">
                    {recipeError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE8DA]">
                  <div>
                    {recipeByProductId.has(selectedProduct.id) &&
                      (confirmClearRecipe ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const rec = recipeByProductId.get(
                                selectedProduct.id
                              );
                              if (rec) void onDeleteRecipe(rec.id);
                              setConfirmClearRecipe(false);
                              showFeedback(
                                `Removed recipe from "${selectedProduct.name}".`
                              );
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold"
                          >
                            Confirm Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearRecipe(false)}
                            className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E2D9C5] text-xs text-[#4A5D54]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearRecipe(true)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2D9C5] text-xs font-semibold text-[#4A5D54] hover:text-red-700 hover:bg-red-50"
                        >
                          Clear Recipe
                        </button>
                      ))}
                  </div>

                  <button
                    type="submit"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-sm font-bold inline-flex items-center gap-2 transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    {recipeDirty ? 'Save Recipe Changes' : 'Save Recipe'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: BUYER ROLE — DEPARTMENT STOCK REQUESTS                          */}
      {/* ===================================================================== */}
      {subTab === 'requests' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Submit Department Stock Request */}
          <section className="lg:col-span-4 bg-white border border-[#D4C8AA] rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#0B3D2E]">
                {isBarman
                  ? 'Send Bar Stock Request'
                  : isChef
                    ? 'Send Kitchen Stock Request'
                    : 'Send Department Stock Request'}
              </h2>
              <p className="text-xs text-[#4A5D54] mt-0.5">
                {isBarman
                  ? 'Submit needed bar drinks, spirits & garnishes directly to Buyer.'
                  : isChef
                    ? 'Submit kitchen, braai & bakery ingredients directly to Buyer.'
                    : 'Kitchen, Braai, Bar, or Bakery submits needed stock to Buyer.'}
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const ing =
                  ingredientMap.get(reqIngId) || scopedIngredients[0] || ingredients[0];
                if (!ing || !onAddStockRequest) return;
                const qty = Math.max(0.01, parseFloat(reqQty) || 1);
                const estBase = convertToBaseUnit(qty, reqUnit, ing.baseUnit);
                onAddStockRequest({
                  department: isBarman ? 'Bar & Drinks' : reqDepartment,
                  requestedBy: staffName,
                  ingredientId: ing.id,
                  ingredientName: ing.name,
                  quantity: qty,
                  unit: reqUnit,
                  notes: reqNotes.trim(),
                  estimatedCost: Number((estBase * ing.costPerUnit).toFixed(2)),
                });
                setReqNotes('');
                showFeedback(`Stock request sent to Buyer for ${ing.name}.`);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Department
                </label>
                <select
                  value={isBarman ? 'Bar & Drinks' : reqDepartment}
                  onChange={(e) => setReqDepartment(e.target.value)}
                  disabled={isBarman}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E] disabled:bg-[#FAF4E6]"
                >
                  {isBarman ? (
                    <option value="Bar & Drinks">Bar &amp; Drinks</option>
                  ) : (
                    <>
                      <option value="Kitchen">Hot Kitchen</option>
                      <option value="Braai Station">Braai Station</option>
                      <option value="Wood-Fired Pizza">Wood-Fired Pizza</option>
                      <option value="Bakery & Pastry">Bakery &amp; Pastry</option>
                      {!isChef && <option value="Bar & Drinks">Bar &amp; Drinks</option>}
                      {!isChef && <option value="BNB Housekeeping">BNB &amp; Pantry</option>}
                    </>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  {isBarman ? 'Bar Drink / Garnish Item' : 'Raw Ingredient / Stock Item'}
                </label>
                <select
                  value={reqIngId || scopedIngredients[0]?.id || ingredients[0]?.id || ''}
                  onChange={(e) => {
                    const next = ingredientMap.get(e.target.value);
                    setReqIngId(e.target.value);
                    if (next) setReqUnit(next.baseUnit);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {scopedIngredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({formatBaseQuantity(i.stockQty, i.baseUnit)} left)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Quantity Needed
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={reqQty}
                    onChange={(e) => setReqQty(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Unit
                  </label>
                  <select
                    value={reqUnit}
                    onChange={(e) => setReqUnit(e.target.value as MeasurementUnit)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                  >
                    {(ingredientMap.get(reqIngId)
                      ? getCompatibleUnits(ingredientMap.get(reqIngId)!.baseUnit)
                      : UNIT_OPTIONS.map((u) => u.value)
                    ).map((u) => (
                      <option key={u} value={u}>
                        {formatUnitLabel(u)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  placeholder="Urgent for weekend rush..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <button
                type="submit"
                disabled={ingredients.length === 0 || !onAddStockRequest}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Submit Request to Buyer
              </button>
            </form>
          </section>

          {/* Buyer Queue: Pending / Approved / Ordered / Received */}
          <section className="lg:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  {isBarman
                    ? `Bar Stock Requests (${scopedStockRequests.length})`
                    : isChef
                      ? `Kitchen Stock Requests (${scopedStockRequests.length})`
                      : `Buyer Purchasing Queue (${scopedStockRequests.length})`}
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  {canApproveRequests
                    ? 'Approve, mark Ordered with supplier, or Receive directly into stock.'
                    : 'Live status from Buyer for your department requests.'}
                </p>
              </div>
            </div>
            {scopedStockRequests.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#4A5D54]">
                No department stock requests yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {scopedStockRequests.map((req) => (
                  <div
                    key={req.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold">
                          {req.department}
                        </span>
                        <p className="text-sm font-bold text-[#0B3D2E]">
                          {req.quantity} {req.unit} · {req.ingredientName}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                            req.status === 'Received'
                              ? 'bg-[#16A34A] text-white'
                              : req.status === 'Ordered'
                                ? 'bg-[#2563EB] text-white'
                                : req.status === 'Approved'
                                  ? 'bg-[#C9A227] text-[#0B3D2E]'
                                  : 'bg-[#EA580C] text-white'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#4A5D54]">
                        Requested by {req.requestedBy}
                        {req.estimatedCost ? ` · Est. ${formatRandComma(req.estimatedCost)}` : ''}
                        {req.notes ? ` · "${req.notes}"` : ''}
                      </p>
                    </div>

                    {onUpdateStockRequestStatus && canApproveRequests && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {req.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStockRequestStatus(req.id, 'Approved')}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#C9A227] text-[#0B3D2E] text-xs font-bold"
                          >
                            Approve
                          </button>
                        )}
                        {(req.status === 'Pending' || req.status === 'Approved') && (
                          <button
                            type="button"
                            onClick={() => onUpdateStockRequestStatus(req.id, 'Ordered')}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#2563EB] text-white text-xs font-bold"
                          >
                            Mark Ordered
                          </button>
                        )}
                        {req.status !== 'Received' && (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateStockRequestStatus(req.id, 'Received');
                              showFeedback(`Received ${req.quantity} ${req.unit} of ${req.ingredientName} into stock.`);
                            }}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-xs font-bold"
                          >
                            Receive Stock
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: RECEIVING — RETURN GOODS TO SUPPLIER (RTV)                     */}
      {/* ===================================================================== */}
      {subTab === 'returns' && canReturnGoods && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-[#D4C8AA] rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#0B3D2E]">
                Return Goods to Supplier
              </h2>
              <p className="text-xs text-[#4A5D54] mt-0.5">
                Deducts returned items from raw stock and records supplier credit in Rand.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const sup = suppliers.find((s) => s.id === retSupplierId) || suppliers[0];
                const ing = ingredientMap.get(retIngId) || ingredients[0];
                if (!sup || !ing || !onRecordGoodsReturn) return;
                const qty = Math.max(0.01, parseFloat(retQty) || 1);
                const baseUsed = convertToBaseUnit(qty, retUnit, ing.baseUnit);
                const creditAmount =
                  retCredit.trim() !== ''
                    ? Math.max(0, parseFloat(retCredit) || 0)
                    : Number((baseUsed * ing.costPerUnit).toFixed(2));
                onRecordGoodsReturn({
                  supplierId: sup.id,
                  grvNumber: retGrvNumber.trim() || undefined,
                  reason: retReason.trim() || 'Returned to Supplier',
                  items: [
                    {
                      ingredientId: ing.id,
                      ingredientName: ing.name,
                      quantity: qty,
                      unit: retUnit,
                      creditAmount,
                    },
                  ],
                });
                setRetGrvNumber('');
                setRetCredit('');
                showFeedback(
                  `Returned ${qty} ${retUnit} of ${ing.name} to ${sup.name} (${formatRandComma(creditAmount)}).`
                );
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Supplier
                </label>
                <select
                  value={retSupplierId || suppliers[0]?.id || ''}
                  onChange={(e) => setRetSupplierId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {suppliers.length === 0 ? (
                    <option value="">No suppliers added</option>
                  ) : (
                    suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  GRV / Invoice Reference (optional)
                </label>
                <input
                  type="text"
                  value={retGrvNumber}
                  onChange={(e) => setRetGrvNumber(e.target.value)}
                  placeholder="e.g. GRV-1001"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Product / Raw Ingredient
                </label>
                <select
                  value={retIngId || ingredients[0]?.id || ''}
                  onChange={(e) => {
                    const next = ingredientMap.get(e.target.value);
                    setRetIngId(e.target.value);
                    if (next) setRetUnit(next.baseUnit);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({formatBaseQuantity(i.stockQty, i.baseUnit)} in stock)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Return Qty
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Unit
                  </label>
                  <select
                    value={retUnit}
                    onChange={(e) => setRetUnit(e.target.value as MeasurementUnit)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                  >
                    {(ingredientMap.get(retIngId)
                      ? getCompatibleUnits(ingredientMap.get(retIngId)!.baseUnit)
                      : UNIT_OPTIONS.map((u) => u.value)
                    ).map((u) => (
                      <option key={u} value={u}>
                        {formatUnitLabel(u)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Reason
                  </label>
                  <input
                    type="text"
                    value={retReason}
                    onChange={(e) => setRetReason(e.target.value)}
                    placeholder="Damaged / Expired / Wrong"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Credit (R, auto if blank)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={retCredit}
                    onChange={(e) => setRetCredit(e.target.value)}
                    placeholder="Auto"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={suppliers.length === 0 || ingredients.length === 0 || !onRecordGoodsReturn}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] disabled:bg-[#D4C8AA] text-[#C9A227] text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Record Return Goods
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  Supplier Goods Returned ({goodsReturns.length})
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  Credit notes &amp; stock deductions returned to suppliers
                </p>
              </div>
              <span className="font-mono text-base font-extrabold text-[#9A7412]">
                Total Credit: {formatRandComma(goodsReturns.reduce((s, r) => s + r.totalCredit, 0))}
              </span>
            </div>
            {goodsReturns.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#4A5D54]">
                No goods returned yet. Use the form on the left to log a return to supplier.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {goodsReturns.map((ret) => (
                  <div key={ret.id} className="p-4 sm:px-5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-[#0B3D2E]">
                          {ret.returnNumber}
                        </span>
                        <span className="mx-2 text-[#D4C8AA]">·</span>
                        <span className="font-bold text-[#0B3D2E]">
                          {ret.supplierName}
                        </span>
                        {ret.grvNumber && (
                          <span className="ml-2 text-[#4A5D54] font-mono">
                            (Ref: {ret.grvNumber})
                          </span>
                        )}
                      </div>
                      <span className="font-mono font-extrabold text-[#9A7412]">
                        Credit {formatRandComma(ret.totalCredit)}
                      </span>
                    </div>
                    <p className="text-[#4A5D54]">
                      Reason: {ret.reason} · Returned by {ret.returnedBy} ·{' '}
                      {new Date(ret.createdAtIso).toLocaleDateString('en-ZA')}
                    </p>
                    <div className="bg-[#FAF7F0] rounded-lg px-3 py-1.5 border border-[#E2D9C5]">
                      {ret.items.map((item, idx) => (
                        <div key={`${ret.id}-${idx}`} className="flex justify-between">
                          <span>{item.ingredientName}</span>
                          <span className="font-mono font-semibold text-[#B42318]">
                            -{item.quantity} {formatUnitLabel(item.unit)} ({formatRandComma(item.creditAmount)})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: CHEF WASTAGE REPORT & RAND LOSS                                 */}
      {/* ===================================================================== */}
      {subTab === 'wastage' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-[#D4C8AA] rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#0B3D2E]">
                {isBarman ? 'Log Bar Wastage' : 'Log Kitchen Wastage'}
              </h2>
              <p className="text-xs text-[#4A5D54] mt-0.5">
                Deducts from stock &amp; tracks Rand loss automatically.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const ing =
                  ingredientMap.get(wasteIngId) || scopedIngredients[0] || ingredients[0];
                if (!ing || !onRecordWastage) return;
                const qty = Math.max(0.01, parseFloat(wasteQty) || 0.1);
                const baseUsed = convertToBaseUnit(qty, wasteUnit, ing.baseUnit);
                const randLoss = Number((baseUsed * ing.costPerUnit).toFixed(2));
                onRecordWastage({
                  ingredientId: ing.id,
                  ingredientName: ing.name,
                  quantity: qty,
                  unit: wasteUnit,
                  randLoss,
                  reason: wasteReason.trim() || 'Wastage',
                  reportedBy: staffName,
                });
                showFeedback(`Logged ${qty}${wasteUnit} wastage (${formatRandComma(randLoss)} loss).`);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  {isBarman ? 'Bar Item' : 'Ingredient'}
                </label>
                <select
                  value={wasteIngId || scopedIngredients[0]?.id || ingredients[0]?.id || ''}
                  onChange={(e) => {
                    const next = ingredientMap.get(e.target.value);
                    setWasteIngId(e.target.value);
                    if (next) setWasteUnit(next.baseUnit);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                >
                  {scopedIngredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({formatRandComma(i.costPerUnit)}/{i.baseUnit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Wasted Qty
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={wasteQty}
                    onChange={(e) => setWasteQty(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] font-mono text-sm text-[#0B3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                    Unit
                  </label>
                  <select
                    value={wasteUnit}
                    onChange={(e) => setWasteUnit(e.target.value as MeasurementUnit)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm text-[#0B3D2E]"
                  >
                    {(ingredientMap.get(wasteIngId)
                      ? getCompatibleUnits(ingredientMap.get(wasteIngId)!.baseUnit)
                      : UNIT_OPTIONS.map((u) => u.value)
                    ).map((u) => (
                      <option key={u} value={u}>
                        {formatUnitLabel(u)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3D2E] mb-1">
                  Reason
                </label>
                <input
                  type="text"
                  value={wasteReason}
                  onChange={(e) => setWasteReason(e.target.value)}
                  placeholder="Overcooked, spoiled, trim..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] text-sm text-[#0B3D2E]"
                />
              </div>
              <button
                type="submit"
                disabled={ingredients.length === 0 || !onRecordWastage}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#B42318] hover:bg-[#991B1B] text-white text-sm font-bold"
              >
                Record Wastage &amp; Deduct Stock
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-[#D4C8AA] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D4C8AA] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  Wastage Report &amp; Rand Loss
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  Total recorded wastage value
                </p>
              </div>
              <span className="font-mono text-lg font-extrabold text-[#B42318] tabular-nums">
                -{formatRandComma(scopedWastageEntries.reduce((s, w) => s + w.randLoss, 0))}
              </span>
            </div>
            {scopedWastageEntries.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#4A5D54]">
                No wastage incidents recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EFE8DA]">
                {scopedWastageEntries.map((w) => (
                  <div
                    key={w.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#0B3D2E]">
                        {w.ingredientName} ·{' '}
                        <span className="font-mono">
                          {w.quantity} {w.unit}
                        </span>
                      </p>
                      <p className="text-xs text-[#4A5D54]">
                        {w.reason} · Logged by {w.reportedBy} ·{' '}
                        {new Date(w.createdAtIso).toLocaleDateString('en-ZA')}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-extrabold text-[#B42318] tabular-nums">
                      -{formatRandComma(w.randLoss)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: ADD / EDIT SUPPLIER                                           */}
      {/* ===================================================================== */}
      {supplierModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#11291F]/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="supplier-modal-heading"
        >
          <div className="bg-white border border-[#E2D9C5] rounded-2xl max-w-md w-full shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-[#1E4636] border-b border-[#153327] flex items-center justify-between">
              <h2
                id="supplier-modal-heading"
                className="text-base font-bold text-[#E8C33A]"
              >
                {editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
              </h2>
              <button
                type="button"
                aria-label="Close supplier modal"
                onClick={() => setSupplierModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-[#153327]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSupplierSubmit}
              className="p-5 space-y-3.5 overflow-y-auto"
            >
              <div>
                <label
                  htmlFor="modal-sup-name"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Supplier Name
                </label>
                <input
                  id="modal-sup-name"
                  type="text"
                  maxLength={80}
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="Enter supplier name"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-sup-contact"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Contact Person
                </label>
                <input
                  id="modal-sup-contact"
                  type="text"
                  maxLength={80}
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                  placeholder="Enter contact person"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="modal-sup-phone"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Phone
                  </label>
                  <input
                    id="modal-sup-phone"
                    type="text"
                    maxLength={32}
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    placeholder="Enter phone number"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-sup-email"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="modal-sup-email"
                    type="email"
                    maxLength={120}
                    value={supEmail}
                    onChange={(e) => setSupEmail(e.target.value)}
                    placeholder="Enter email address"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="modal-sup-address"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Address
                </label>
                <textarea
                  id="modal-sup-address"
                  rows={2}
                  maxLength={240}
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  placeholder="Enter street or delivery address"
                  className="w-full px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              {supError && (
                <p className="text-xs font-medium text-[#B42318]">{supError}</p>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSupplierModalOpen(false)}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-[#E2D9C5] bg-white hover:bg-[#F5F0E6] text-[#1E4636] text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-sm font-bold"
                >
                  {editingSupplier ? 'Save Supplier' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: ADD / EDIT PRODUCT (RAW INGREDIENT)                           */}
      {/* ===================================================================== */}
      {productModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#11291F]/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-heading"
        >
          <div className="bg-white border border-[#E2D9C5] rounded-2xl max-w-md w-full shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-[#1E4636] border-b border-[#153327] flex items-center justify-between">
              <h2
                id="product-modal-heading"
                className="text-base font-bold text-[#E8C33A]"
              >
                {editingIngredient ? 'Edit Product' : 'Add Product'}
              </h2>
              <button
                type="button"
                aria-label="Close product modal"
                onClick={() => setProductModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-[#153327]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleIngSubmit}
              className="p-5 space-y-3.5 overflow-y-auto"
            >
              <div>
                <label
                  htmlFor="modal-ing-name"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Product Name
                </label>
                <input
                  id="modal-ing-name"
                  type="text"
                  maxLength={80}
                  value={ingName}
                  onChange={(e) => setIngName(e.target.value)}
                  placeholder="Enter product name"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-ing-desc"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Description
                </label>
                <input
                  id="modal-ing-desc"
                  type="text"
                  maxLength={200}
                  value={ingDescription}
                  onChange={(e) => setIngDescription(e.target.value)}
                  placeholder="Enter description"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="modal-ing-category"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Category
                  </label>
                  <input
                    id="modal-ing-category"
                    type="text"
                    maxLength={50}
                    value={ingCategory}
                    onChange={(e) => setIngCategory(e.target.value)}
                    placeholder="Enter category"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-ing-unit"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Unit
                  </label>
                  <select
                    id="modal-ing-unit"
                    value={ingBaseUnit}
                    onChange={(e) =>
                      setIngBaseUnit(e.target.value as IngredientBaseUnit)
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-white text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  >
                    {UNIT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="modal-ing-price"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Price (R per {formatUnitLabel(ingBaseUnit)})
                  </label>
                  <input
                    id="modal-ing-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={ingPrice}
                    onChange={(e) => setIngPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-ing-supplier"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Supplier
                  </label>
                  <select
                    id="modal-ing-supplier"
                    value={ingSupplierId}
                    onChange={(e) => setIngSupplierId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-white text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  >
                    <option value="">
                      {suppliers.length === 0
                        ? 'No suppliers added yet'
                        : 'Select supplier'}
                    </option>
                    {suppliers.map((sup) => (
                      <option key={sup.id} value={sup.id}>
                        {sup.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="modal-ing-stock"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Opening Stock ({formatUnitLabel(ingBaseUnit)})
                  </label>
                  <input
                    id="modal-ing-stock"
                    type="number"
                    min="0"
                    step="0.01"
                    value={ingStockQty}
                    onChange={(e) => setIngStockQty(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-ing-alert"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Low Stock Alert ({formatUnitLabel(ingBaseUnit)})
                  </label>
                  <input
                    id="modal-ing-alert"
                    type="number"
                    min="0"
                    step="0.01"
                    value={ingLowThreshold}
                    onChange={(e) => setIngLowThreshold(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
              </div>

              {ingFormError && (
                <p className="text-xs font-medium text-[#B42318]">
                  {ingFormError}
                </p>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-[#E2D9C5] bg-white hover:bg-[#F5F0E6] text-[#1E4636] text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-sm font-bold"
                >
                  {editingIngredient ? 'Save Product' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: CREATE GRV (ONLY USER'S SUPPLIERS & USER'S PRODUCTS)          */}
      {/* ===================================================================== */}
      {grvModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#11291F]/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grv-modal-heading"
        >
          <div className="bg-white border border-[#E2D9C5] rounded-2xl max-w-lg w-full shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-[#1E4636] border-b border-[#153327] flex items-center justify-between">
              <h2
                id="grv-modal-heading"
                className="text-base font-bold text-[#E8C33A]"
              >
                Create Goods Received Voucher (GRV)
              </h2>
              <button
                type="button"
                aria-label="Close GRV modal"
                onClick={() => setGrvModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-[#153327]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {suppliers.length === 0 || ingredients.length === 0 ? (
              <div className="p-6 text-center space-y-4">
                <p className="text-sm font-bold text-[#1E4636]">
                  {suppliers.length === 0 && ingredients.length === 0
                    ? 'Create your suppliers and products first'
                    : suppliers.length === 0
                      ? 'Add a supplier first'
                      : 'Add a product first'}
                </p>
                <p className="text-xs text-[#4A5D54]">
                  GRVs can only be created using suppliers from your Suppliers
                  list and products from your Products list.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {suppliers.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setGrvModalOpen(false);
                        openAddSupplierModal();
                      }}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1E4636] text-[#E8C33A] text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Add Supplier
                    </button>
                  )}
                  {ingredients.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setGrvModalOpen(false);
                        openAddProductModal();
                      }}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D4AF37] bg-[#FBF3D5] text-[#11291F] text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Add Product
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleGrvSubmit}
                className="p-5 space-y-3.5 overflow-y-auto"
              >
                <div>
                  <label
                    htmlFor="modal-grv-supplier"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Supplier (From My Suppliers)
                  </label>
                  <select
                    id="modal-grv-supplier"
                    value={grvSupplierId}
                    onChange={(e) => setGrvSupplierId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-white text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  >
                    <option value="">Select supplier</option>
                    {suppliers.map((sup) => (
                      <option key={sup.id} value={sup.id}>
                        {sup.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="modal-grv-invoice"
                      className="block text-xs font-semibold text-[#1E4636] mb-1"
                    >
                      Invoice Number
                    </label>
                    <input
                      id="modal-grv-invoice"
                      type="text"
                      maxLength={60}
                      value={grvInvoiceNumber}
                      onChange={(e) => setGrvInvoiceNumber(e.target.value)}
                      placeholder="Enter invoice number"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="modal-grv-date"
                      className="block text-xs font-semibold text-[#1E4636] mb-1"
                    >
                      Received Date
                    </label>
                    <input
                      id="modal-grv-date"
                      type="date"
                      value={grvReceivedDate}
                      onChange={(e) => setGrvReceivedDate(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#1E4636]">
                      Received Products (From My Products)
                    </span>
                    <button
                      type="button"
                      onClick={handleAddGrvLine}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4AF37] bg-[#FBF6E3] hover:bg-[#F5E6B3] text-[#1E4636] text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Item
                    </button>
                  </div>

                  <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-0.5">
                    {grvLines.map((line, index) => {
                      const ing = ingredientMap.get(line.ingredientId);
                      const compatibleUnits = ing
                        ? getCompatibleUnits(ing.baseUnit)
                        : UNIT_OPTIONS.map((u) => u.value);
                      const qtyNum = parseFloat(line.quantity) || 0;
                      const addedBase = ing
                        ? convertToBaseUnit(qtyNum, line.unit, ing.baseUnit)
                        : 0;

                      return (
                        <div
                          key={`${line.ingredientId}-${index}`}
                          className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2"
                        >
                          <div className="flex items-center gap-2">
                            <select
                              aria-label={`GRV item ${index + 1} product`}
                              value={line.ingredientId}
                              onChange={(e) =>
                                handleGrvLineIngredientChange(
                                  index,
                                  e.target.value
                                )
                              }
                              className="flex-1 min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E2D9C5] bg-white text-xs font-semibold text-[#111A16]"
                            >
                              {ingredients.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.name} ({formatUnitLabel(opt.baseUnit)})
                                </option>
                              ))}
                            </select>
                            {grvLines.length > 1 && (
                              <button
                                type="button"
                                aria-label="Remove GRV line"
                                onClick={() =>
                                  setGrvLines((prev) =>
                                    prev.filter((_, i) => i !== index)
                                  )
                                }
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#8C8577] hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[11px] font-medium text-[#4A5D54] mb-0.5">
                                Quantity
                              </label>
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={line.quantity}
                                onChange={(e) =>
                                  setGrvLines((prev) =>
                                    prev.map((l, i) =>
                                      i === index
                                        ? { ...l, quantity: e.target.value }
                                        : l
                                    )
                                  )
                                }
                                className="w-full min-h-[36px] px-2 py-1 rounded-lg border border-[#E2D9C5] bg-white font-mono text-xs text-[#111A16]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-[#4A5D54] mb-0.5">
                                Unit
                              </label>
                              <select
                                value={line.unit}
                                onChange={(e) =>
                                  setGrvLines((prev) =>
                                    prev.map((l, i) =>
                                      i === index
                                        ? {
                                            ...l,
                                            unit: e.target
                                              .value as MeasurementUnit,
                                          }
                                        : l
                                    )
                                  )
                                }
                                className="w-full min-h-[36px] px-2 py-1 rounded-lg border border-[#E2D9C5] bg-white text-xs text-[#111A16]"
                              >
                                {compatibleUnits.map((u) => (
                                  <option key={u} value={u}>
                                    {formatUnitLabel(u)}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-[#4A5D54] mb-0.5">
                                Cost (R)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={line.cost}
                                onChange={(e) =>
                                  setGrvLines((prev) =>
                                    prev.map((l, i) =>
                                      i === index
                                        ? { ...l, cost: e.target.value }
                                        : l
                                    )
                                  )
                                }
                                className="w-full min-h-[36px] px-2 py-1 rounded-lg border border-[#E2D9C5] bg-white font-mono text-xs text-[#111A16]"
                              />
                            </div>
                          </div>

                          {ing && (
                            <p className="text-[11px] text-[#4A5D54] font-mono tabular-nums">
                              Current:{' '}
                              {formatBaseQuantity(ing.stockQty, ing.baseUnit)} →{' '}
                              <span className="font-bold text-[#1E4636]">
                                New:{' '}
                                {formatBaseQuantity(
                                  ing.stockQty + addedBase,
                                  ing.baseUnit
                                )}
                              </span>
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="modal-grv-notes"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Notes
                  </label>
                  <input
                    id="modal-grv-notes"
                    type="text"
                    maxLength={240}
                    value={grvNotes}
                    onChange={(e) => setGrvNotes(e.target.value)}
                    placeholder="Optional delivery notes"
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-xs text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>

                <div className="pt-2 border-t border-[#EFE8DA] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#4A5D54]">
                    Total Voucher Cost
                  </span>
                  <span className="font-mono text-lg font-bold text-[#9A7412] tabular-nums">
                    R{grvTotalDraft.toFixed(2)}
                  </span>
                </div>

                {grvError && (
                  <p className="text-xs font-medium text-[#B42318]">
                    {grvError}
                  </p>
                )}

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setGrvModalOpen(false)}
                    className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-[#E2D9C5] bg-white hover:bg-[#F5F0E6] text-[#1E4636] text-sm font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={grvSubmitting}
                    className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#1E4636] hover:bg-[#153327] disabled:opacity-50 text-[#E8C33A] text-sm font-bold"
                  >
                    {grvSubmitting ? 'Posting GRV...' : 'Post GRV'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

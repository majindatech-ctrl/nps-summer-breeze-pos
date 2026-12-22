import React, { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  FolderPlus,
  HardDrive,
  ImagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import {
  PRESET_FOOD_PHOTOS,
  SUGGESTED_CATEGORIES,
} from '../data/defaultMenu';
import {
  DRINK_SUGGESTED_CATEGORIES,
  FOOD_SUGGESTED_CATEGORIES,
  isDrinkCategory,
  isDrinkProduct,
  isFoodCategory,
  isFoodProduct,
} from '../utils/menuClassification';
import {
  MenuCategory,
  MenuSpecial,
  Product,
  ProductComboItem,
  SyncMode,
  UniversalDisplayConfig,
} from '../types/pos';
import { ProductVisual } from './ProductVisual';
import { DisplaysManagerView } from './DisplaysManagerView';

interface MenuManagerViewProps {
  products: Product[];
  categories: MenuCategory[];
  restaurantName: string;
  taxRate: number;
  menuScope?: 'all' | 'food' | 'drinks';
  syncMode?: SyncMode;
  onUpdateSyncMode?: (mode: SyncMode) => void;
  onExportUsbBackup?: () => void;
  onOpenReports?: () => void;
  onOpenRecipesTab?: () => void;
  onUpdateRestaurantName: (name: string) => void;
  onUpdateTaxRate: (nextRate: number) => void;
  onToggleAvailability: (productId: string) => void;
  onAddProduct: (
    product: Omit<Product, 'id' | 'imageKey'>,
    localPhotoDataUrl?: string
  ) => void;
  onUpdateProduct: (
    productId: string,
    updates: {
      name: string;
      price: number;
      category: MenuCategory;
      description: string;
      barcode?: string;
      comboItems?: ProductComboItem[];
      imageUrl?: string;
      prepMinutes: number;
      portionSize?: string;
      portionsYield?: number;
    },
    localPhotoDataUrl?: string | null
  ) => void;
  onDeleteProduct: (productId: string) => void;
  onAddCategory: (categoryName: string) => void;
  onDeleteCategory: (categoryName: string) => void;
  onRestoreExampleMenu: () => void;
  displays?: UniversalDisplayConfig[];
  specials?: MenuSpecial[];
  onCreateDisplay?: (display: Omit<UniversalDisplayConfig, 'id' | 'updatedAtIso'>) => void;
  onUpdateDisplay?: (displayId: string, updates: Partial<UniversalDisplayConfig>) => void;
  onDeleteDisplay?: (displayId: string) => void;
  onOpenDisplayPreview?: (slug: string) => void;
  onAddSpecial?: (special: Omit<MenuSpecial, 'id' | 'createdAtIso'>) => void;
  onToggleSpecial?: (specialId: string) => void;
  onDeleteSpecial?: (specialId: string) => void;
}

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 640;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Unable to process image'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export const MenuManagerView: React.FC<MenuManagerViewProps> = ({
  products,
  categories,
  restaurantName,
  taxRate,
  menuScope = 'all',
  syncMode = 'cloud_hybrid',
  onUpdateSyncMode,
  onExportUsbBackup,
  onOpenReports,
  onOpenRecipesTab,
  onUpdateRestaurantName,
  onUpdateTaxRate,
  onToggleAvailability,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onAddCategory,
  onDeleteCategory,
  onRestoreExampleMenu,
  displays = [],
  specials = [],
  onCreateDisplay,
  onUpdateDisplay,
  onDeleteDisplay,
  onOpenDisplayPreview,
  onAddSpecial,
  onToggleSpecial,
  onDeleteSpecial,
}) => {
  const [adminSubTab, setAdminSubTab] = useState<'menu' | 'displays'>('menu');
  const scopedCategories = React.useMemo(() => {
    if (menuScope === 'food') {
      const filtered = categories.filter(isFoodCategory);
      return filtered.length > 0 ? filtered : ['Burgers', 'Bakery', 'Desserts'];
    }
    if (menuScope === 'drinks') {
      const filtered = categories.filter(isDrinkCategory);
      return filtered.length > 0 ? filtered : ['Drinks', 'Cocktails'];
    }
    return categories;
  }, [categories, menuScope]);

  const scopedProducts = React.useMemo(() => {
    if (menuScope === 'food') return products.filter(isFoodProduct);
    if (menuScope === 'drinks') return products.filter(isDrinkProduct);
    return products;
  }, [products, menuScope]);

  // Add Product Form State
  const [name, setName] = useState('');
  const [category, setCategory] = useState<MenuCategory>(
    scopedCategories[0] || 'Burgers'
  );
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [prepMinutes, setPrepMinutes] = useState(menuScope === 'drinks' ? '4' : '12');
  const [portionSize, setPortionSize] = useState('');
  const [barcode, setBarcode] = useState('');
  const [comboItems, setComboItems] = useState<ProductComboItem[]>([]);
  const [comboPickId, setComboPickId] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadedPhotoPreview, setUploadedPhotoPreview] = useState<string>('');
  const [formError, setFormError] = useState('');
  const addFileInputRef = useRef<HTMLInputElement>(null);

  // Category Management State
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState('');

  // Store Settings State
  const [storeNameInput, setStoreNameInput] = useState(restaurantName);
  const [taxInput, setTaxInput] = useState((taxRate * 100).toFixed(2));
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Product List Filter + Inline Edit Modal State
  const [listFilterCategory, setListFilterCategory] = useState<string>('All');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrepMinutes, setEditPrepMinutes] = useState('10');
  const [editPortionSize, setEditPortionSize] = useState('');
  const [editBarcode, setEditBarcode] = useState('');
  const [editComboItems, setEditComboItems] = useState<ProductComboItem[]>([]);
  const [editComboPickId, setEditComboPickId] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editLocalPhoto, setEditLocalPhoto] = useState<string | null | undefined>(
    undefined
  );
  const [editError, setEditError] = useState('');
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedAddCategory = scopedCategories.includes(category)
    ? category
    : scopedCategories[0] || 'Burgers';

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'add' | 'edit'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      if (target === 'add') {
        setUploadedPhotoPreview(compressed);
        setImageUrl('');
      } else {
        setEditLocalPhoto(compressed);
        setEditImageUrl('');
      }
    } catch {
      if (target === 'add') {
        setFormError('Could not load that image file. Try another photo.');
      } else {
        setEditError('Could not load that image file. Try another photo.');
      }
    }
    e.target.value = '';
  };

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseFloat(price);
    const parsedPrep = parseInt(prepMinutes, 10);

    if (!name.trim()) {
      setFormError('Enter a product name.');
      return;
    }
    if (Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      setFormError('Enter a valid price in Rand greater than 0.');
      return;
    }

    setFormError('');
    const cleanUrl = imageUrl.trim().slice(0, 1024);
    const cleanBarcode = barcode.trim().slice(0, 64);
    const cleanCombo = comboItems.filter((c) => c.productId && c.quantity > 0);
    onAddProduct(
      {
        name: name.trim().slice(0, 80),
        description:
          description.trim().slice(0, 200) ||
          'Prepared fresh to order at NPS SUMMERBREEZE.',
        category: selectedAddCategory,
        price: Number(parsedPrice.toFixed(2)),
        available: true,
        barcode: cleanBarcode || undefined,
        comboItems: cleanCombo.length > 0 ? cleanCombo : undefined,
        imageUrl: cleanUrl || undefined,
        prepMinutes: Number.isNaN(parsedPrep) ? 10 : Math.max(1, parsedPrep),
        portionSize: portionSize.trim().slice(0, 60) || undefined,
        isCustom: true,
      },
      uploadedPhotoPreview || undefined
    );

    setName('');
    setPrice('');
    setDescription('');
    setPortionSize('');
    setBarcode('');
    setComboItems([]);
    setComboPickId('');
    setImageUrl('');
    setUploadedPhotoPreview('');
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setEditName(product.name);
    setEditPrice(product.price.toFixed(2));
    setEditCategory(
      scopedCategories.includes(product.category)
        ? product.category
        : scopedCategories[0] || product.category
    );
    setEditDescription(product.description);
    setEditPrepMinutes(String(product.prepMinutes ?? 10));
    setEditPortionSize(product.portionSize || '');
    setEditBarcode(product.barcode || '');
    setEditComboItems(product.comboItems ? [...product.comboItems] : []);
    setEditComboPickId('');
    setEditImageUrl(
      product.imageUrl && !product.imageUrl.startsWith('data:')
        ? product.imageUrl
        : ''
    );
    setEditLocalPhoto(
      product.imageUrl && product.imageUrl.startsWith('data:')
        ? product.imageUrl
        : undefined
    );
    setEditError('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const parsedPrice = parseFloat(editPrice);
    const parsedPrep = parseInt(editPrepMinutes, 10);
    if (!editName.trim()) {
      setEditError('Product name cannot be empty.');
      return;
    }
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setEditError('Enter a valid price in Rand.');
      return;
    }

    const cleanEditBarcode = editBarcode.trim().slice(0, 64);
    const cleanEditCombo = editComboItems.filter(
      (c) => c.productId && c.productId !== editingProduct.id && c.quantity > 0
    );

    onUpdateProduct(
      editingProduct.id,
      {
        name: editName.trim().slice(0, 80),
        price: Number(parsedPrice.toFixed(2)),
        category: editCategory || editingProduct.category,
        description: editDescription.trim().slice(0, 200),
        barcode: cleanEditBarcode || undefined,
        comboItems: cleanEditCombo.length > 0 ? cleanEditCombo : [],
        imageUrl: editImageUrl.trim().slice(0, 1024) || undefined,
        prepMinutes: Number.isNaN(parsedPrep)
          ? editingProduct.prepMinutes
          : Math.max(1, Math.min(180, parsedPrep)),
        portionSize: editPortionSize.trim().slice(0, 60) || undefined,
      },
      editLocalPhoto
    );
    setEditingProduct(null);
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCategoryName.trim().slice(0, 40);
    if (!cleaned) {
      setCategoryError('Enter a category name.');
      return;
    }
    if (menuScope === 'food' && isDrinkCategory(cleaned)) {
      setCategoryError('Drinks & Cocktails belong to the Barman menu.');
      return;
    }
    if (menuScope === 'drinks' && !isDrinkCategory(cleaned)) {
      setCategoryError('Food & Bakery categories belong to the Chef menu.');
      return;
    }
    if (categories.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      setCategoryError('That category already exists.');
      return;
    }
    setCategoryError('');
    onAddCategory(cleaned);
    setNewCategoryName('');
  };

  const handleSaveSettings = () => {
    const parsedTax = parseFloat(taxInput);
    if (!Number.isNaN(parsedTax) && parsedTax >= 0 && parsedTax <= 30) {
      onUpdateTaxRate(Number((parsedTax / 100).toFixed(4)));
    }
    if (storeNameInput.trim()) {
      onUpdateRestaurantName(storeNameInput.trim().slice(0, 80));
    }
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2000);
  };

  const suggestedPool =
    menuScope === 'food'
      ? FOOD_SUGGESTED_CATEGORIES
      : menuScope === 'drinks'
        ? DRINK_SUGGESTED_CATEGORIES
        : SUGGESTED_CATEGORIES;

  const availableSuggested = suggestedPool.filter(
    (s) => !categories.some((c) => c.toLowerCase() === s.toLowerCase())
  );

  const visibleProducts =
    listFilterCategory === 'All'
      ? scopedProducts
      : scopedProducts.filter((p) => p.category === listFilterCategory);

  const previewUrl = uploadedPhotoPreview || imageUrl.trim() || undefined;
  const editPreviewUrl =
    editLocalPhoto === null
      ? undefined
      : editLocalPhoto || editImageUrl.trim() || undefined;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B3D2E]">
            {menuScope === 'food'
              ? 'Chef Food, Bakery & Desserts Menu'
              : menuScope === 'drinks'
                ? 'Bar Cocktails & Drinks Menu'
                : 'Admin & Security Settings'}
          </h1>
          <p className="text-xs sm:text-sm text-[#4A5D54] mt-0.5">
            {menuScope === 'food'
              ? 'Create & edit food dishes, bakery & desserts, portion sizes, cooking times, and stock availability (Drinks excluded).'
              : menuScope === 'drinks'
                ? 'Create & edit cocktails, mocktails, wines, coffees & bar drinks only (Food menu excluded).'
                : 'Add menu items, edit Rand prices, set 15% VAT, configure USB Offline / Cloud Sync mode, and review reports.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {menuScope === 'food' && onOpenRecipesTab && (
            <button
              type="button"
              onClick={onOpenRecipesTab}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold whitespace-nowrap"
            >
              Open Recipes, Portions &amp; Stock Requests
            </button>
          )}
          {menuScope === 'all' && onOpenReports && (
            <button
              type="button"
              onClick={onOpenReports}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold whitespace-nowrap"
            >
              Open Full Sales &amp; Delivery Reports
            </button>
          )}
          {menuScope === 'all' && (
            <button
              type="button"
              onClick={onRestoreExampleMenu}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4C8AA] bg-white hover:bg-[#FAF4E6] text-[#0B3D2E] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Default Menu
            </button>
          )}
        </div>
      </div>

      {/* Admin Sub-Tab Switcher: Menu & Security vs Displays & TVs */}
      {menuScope === 'all' && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#D4C8AA] pb-3">
          <button
            type="button"
            onClick={() => setAdminSubTab('menu')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
              adminSubTab === 'menu'
                ? 'bg-[#0B3D2E] text-[#C9A227] shadow-xs'
                : 'bg-white border border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
            }`}
          >
            <Settings className="w-4 h-4" />
            Menu, Categories &amp; Sync
          </button>
          <button
            type="button"
            onClick={() => setAdminSubTab('displays')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
              adminSubTab === 'displays'
                ? 'bg-[#0B3D2E] text-[#C9A227] shadow-xs'
                : 'bg-white border border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
            }`}
          >
            <Tv className="w-4 h-4" />
            Displays &amp; TVs ({displays.length})
          </button>
        </div>
      )}

      {menuScope === 'all' && adminSubTab === 'displays' && onCreateDisplay && onUpdateDisplay && onDeleteDisplay && onOpenDisplayPreview && onAddSpecial && onToggleSpecial && onDeleteSpecial ? (
        <DisplaysManagerView
          displays={displays}
          specials={specials}
          products={products}
          categories={categories}
          restaurantName={restaurantName}
          onCreateDisplay={onCreateDisplay}
          onUpdateDisplay={onUpdateDisplay}
          onDeleteDisplay={onDeleteDisplay}
          onOpenDisplayPreview={onOpenDisplayPreview}
          onAddSpecial={onAddSpecial}
          onToggleSpecial={onToggleSpecial}
          onDeleteSpecial={onDeleteSpecial}
        />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Add Product, Categories, Store Settings */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-6">
          {/* 1. Add New Product Card */}
          <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5">
            <h2 className="text-base font-bold text-[#1E4636]">
              Add New Product
            </h2>
            <p className="mt-0.5 text-xs text-[#4A5D54]">
              Include name, price in Rand (R), category, and photo.
            </p>

            <form onSubmit={handleCreateProduct} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="product-name"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Product Name
                </label>
                <input
                  id="product-name"
                  type="text"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Classic Cheese Burger"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="product-price"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Price (R)
                  </label>
                  <input
                    id="product-price"
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="85.00"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="product-category"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="product-category"
                    value={selectedAddCategory}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-white text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  >
                    {scopedCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label
                    htmlFor="product-portion"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Portion Size
                  </label>
                  <input
                    id="product-portion"
                    type="text"
                    maxLength={60}
                    value={portionSize}
                    onChange={(e) => setPortionSize(e.target.value)}
                    placeholder={menuScope === 'drinks' ? 'e.g. 300ml Glass' : 'e.g. 350g / 1 Plate'}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="product-prep"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Cook Time (m)
                  </label>
                  <input
                    id="product-prep"
                    type="number"
                    min="1"
                    max="180"
                    value={prepMinutes}
                    onChange={(e) => setPrepMinutes(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="product-desc"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Description
                </label>
                <input
                  id="product-desc"
                  type="text"
                  maxLength={200}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ingredients or serving notes"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div>
                <label
                  htmlFor="product-barcode"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Barcode / Scan Code (Optional)
                </label>
                <input
                  id="product-barcode"
                  type="text"
                  maxLength={64}
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Scan or type barcode (e.g. 6001234567890)"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-xs text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2">
                <span className="block text-xs font-semibold text-[#1E4636]">
                  Combo / Meal Components (Optional — deducts all linked item recipes)
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={comboPickId}
                    onChange={(e) => setComboPickId(e.target.value)}
                    className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border border-[#E2D9C5] bg-white text-xs text-[#111A16]"
                  >
                    <option value="">Select item to include in combo...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.category})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!comboPickId}
                    onClick={() => {
                      if (!comboPickId) return;
                      setComboItems((prev) => {
                        const existing = prev.find((c) => c.productId === comboPickId);
                        if (existing) {
                          return prev.map((c) =>
                            c.productId === comboPickId
                              ? { ...c, quantity: c.quantity + 1 }
                              : c
                          );
                        }
                        return [...prev, { productId: comboPickId, quantity: 1 }];
                      });
                      setComboPickId('');
                    }}
                    className="min-h-[38px] px-3 rounded-lg bg-[#1E4636] disabled:opacity-40 text-[#E8C33A] text-xs font-bold shrink-0"
                  >
                    Add
                  </button>
                </div>
                {comboItems.length > 0 && (
                  <div className="space-y-1">
                    {comboItems.map((ci) => {
                      const refProd = products.find((p) => p.id === ci.productId);
                      return (
                        <div
                          key={ci.productId}
                          className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-white border border-[#E2D9C5] text-xs"
                        >
                          <span className="truncate font-semibold text-[#0B3D2E]">
                            {ci.quantity}x {refProd?.name || ci.productId}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setComboItems((prev) =>
                                prev.filter((x) => x.productId !== ci.productId)
                              )
                            }
                            className="text-red-700 font-bold text-[11px]"
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Photo Picker: Upload, URL, or Quick Preset */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1E4636]">
                    Product Photo
                  </span>
                  {(uploadedPhotoPreview || imageUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedPhotoPreview('');
                        setImageUrl('');
                      }}
                      className="text-xs text-[#4A5D54] hover:text-red-700"
                    >
                      Clear Photo
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={addFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleFileUpload(e, 'add')}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => addFileInputRef.current?.click()}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D4AF37] bg-[#FBF6E3] hover:bg-[#F5E6B3] text-[#1E4636] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ImagePlus className="w-4 h-4" />
                    Upload Photo
                  </button>
                  <input
                    type="url"
                    maxLength={1024}
                    value={imageUrl}
                    onChange={(e) => {
                      setImageUrl(e.target.value);
                      if (e.target.value) setUploadedPhotoPreview('');
                    }}
                    placeholder="or paste image URL..."
                    aria-label="Product photo URL"
                    className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-xs text-[#111A16] placeholder:text-[#7A7467] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>

                {/* Preset Photo Thumbnails */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {PRESET_FOOD_PHOTOS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => {
                        setImageUrl(preset.url);
                        setUploadedPhotoPreview('');
                      }}
                      title={preset.label}
                      className={`w-11 h-9 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                        imageUrl === preset.url
                          ? 'border-[#D4AF37] scale-105'
                          : 'border-[#E2D9C5] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>

                {previewUrl && (
                  <div className="w-28 rounded-xl overflow-hidden border border-[#E2D9C5]">
                    <ProductVisual
                      name={name || 'New product preview'}
                      category={selectedAddCategory}
                      imageUrl={previewUrl}
                      imageKey="svg_main"
                      available={true}
                    />
                  </div>
                )}
              </div>

              {formError && (
                <p className="text-xs font-medium text-red-700">{formError}</p>
              )}

              <button
                type="submit"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add Product to Menu
              </button>
            </form>
          </section>

          {/* 2. Categories Management */}
          <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#1E4636]">
                {menuScope === 'food'
                  ? 'Food & Bakery Categories'
                  : menuScope === 'drinks'
                    ? 'Cocktail & Drink Categories'
                    : 'Categories'}
              </h2>
              <p className="mt-0.5 text-xs text-[#4A5D54]">
                {menuScope === 'food'
                  ? 'Manage Burgers, Braai, Bakery, Desserts & hot kitchen categories.'
                  : menuScope === 'drinks'
                    ? 'Manage Drinks, Cocktails, Mocktails, Wine & Beer, or Hot Drinks.'
                    : 'Create categories like Burgers, Pizzas, Drinks, Breakfast, or Bakery.'}
              </p>
            </div>

            <form onSubmit={handleCreateCategory} className="flex gap-2">
              <input
                type="text"
                maxLength={40}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="New category name..."
                aria-label="New category name"
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <FolderPlus className="w-4 h-4" />
                Create
              </button>
            </form>

            {categoryError && (
              <p className="text-xs font-medium text-red-700">
                {categoryError}
              </p>
            )}

            {availableSuggested.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#4A5D54]">
                  Quick add suggested:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {availableSuggested.map((suggested) => (
                    <button
                      key={suggested}
                      type="button"
                      onClick={() => onAddCategory(suggested)}
                      className="min-h-[34px] px-3 py-1 rounded-lg border border-[#D4AF37] bg-[#FBF6E3] hover:bg-[#F5E6B3] text-[#1E4636] text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      {suggested}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="divide-y divide-[#EFE8DA] border-t border-[#EFE8DA] pt-2">
              {scopedCategories.map((cat) => {
                const count = scopedProducts.filter((p) => p.category === cat).length;
                return (
                  <div
                    key={cat}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-sm font-medium text-[#111A16] truncate">
                        {cat}
                      </span>
                      <span className="ml-2 text-xs text-[#7A7467] tabular-nums">
                        {count} {count === 1 ? 'item' : 'items'}
                      </span>
                    </div>

                    {scopedCategories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCategory(cat)}
                        disabled={count > 0}
                        title={
                          count > 0
                            ? 'Move or delete items in this category first'
                            : `Remove ${cat}`
                        }
                        className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium text-[#4A5D54] hover:text-red-700 hover:bg-red-50 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#4A5D54] transition-colors"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Store & Tax Settings (Admin Only) */}
          {menuScope === 'all' && (
          <section className="bg-white border border-[#E2D9C5] rounded-2xl p-5 space-y-3.5">
            <div>
              <h2 className="text-base font-bold text-[#1E4636]">
                Store &amp; Register Settings
              </h2>
              <p className="mt-0.5 text-xs text-[#4A5D54]">
                Receipt heading and default sales tax / VAT percentage.
              </p>
            </div>

            <div>
              <label
                htmlFor="store-name"
                className="block text-xs font-semibold text-[#1E4636] mb-1"
              >
                Restaurant Name
              </label>
              <input
                id="store-name"
                type="text"
                maxLength={80}
                value={storeNameInput}
                onChange={(e) => setStoreNameInput(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
              />
            </div>

            <div>
              <label
                htmlFor="tax-rate"
                className="block text-xs font-semibold text-[#1E4636] mb-1"
              >
                Tax / VAT Rate (%)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="tax-rate"
                  type="number"
                  min="0"
                  max="30"
                  step="0.25"
                  value={taxInput}
                  onChange={(e) => setTaxInput(e.target.value)}
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  {settingsSaved ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Saved
                    </>
                  ) : (
                    'Save Settings'
                  )}
                </button>
              </div>
            </div>
          </section>
          )}

          {/* 4. Offline & Cloud Sync Mode Settings (Admin Only) */}
          {menuScope === 'all' && (
          <section className="bg-white border border-[#D4C8AA] rounded-2xl p-5 space-y-3.5">
            <div>
              <h2 className="text-base font-bold text-[#0B3D2E] flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#C9A227]" />
                Storage &amp; Cloud Sync Mode
              </h2>
              <p className="mt-0.5 text-xs text-[#4A5D54]">
                Switch how NPS SUMMERBREEZE stores orders and backups during load-shedding or internet drops.
              </p>
            </div>

            <div className="space-y-2">
              {(
                [
                  {
                    id: 'usb_offline',
                    title: 'USB Offline Only',
                    desc: 'Local terminal storage only + downloadable USB JSON backup.',
                  },
                  {
                    id: 'cloud_hybrid',
                    title: 'Cloud + Offline (Recommended)',
                    desc: 'Works offline in local storage and syncs to Cloud when online.',
                  },
                  {
                    id: 'cloud_only',
                    title: 'Cloud Only',
                    desc: 'Live Firebase Cloud database primary sync across devices.',
                  },
                ] as const
              ).map((opt) => {
                const active = syncMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSyncMode?.(opt.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-all ${
                      active
                        ? 'bg-[#0B3D2E] border-[#C9A227] text-[#F5EEDD]'
                        : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                    }`}
                  >
                    <p className={`text-xs font-bold flex items-center gap-1.5 ${active ? 'text-[#C9A227]' : 'text-[#0B3D2E]'}`}>
                      <Cloud className="w-3.5 h-3.5" />
                      {opt.title}
                    </p>
                    <p className={`text-[11px] mt-0.5 ${active ? 'text-[#F5EEDD]/85' : 'text-[#4A5D54]'}`}>
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {onExportUsbBackup && (
              <button
                type="button"
                onClick={onExportUsbBackup}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#C9A227] bg-[#FAF4E6] hover:bg-[#EFE2BF] text-[#0B3D2E] text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                Export USB Offline Backup (.json)
              </button>
            )}
          </section>
          )}
        </div>

        {/* Right Column: Full Product Catalog Management */}
        <section className="lg:col-span-7 xl:col-span-8 bg-white border border-[#E2D9C5] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2D9C5] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#1E4636]">
                  {menuScope === 'food'
                    ? `Food & Bakery Catalog (${visibleProducts.length})`
                    : menuScope === 'drinks'
                      ? `Cocktails & Drinks Catalog (${visibleProducts.length})`
                      : `Product Catalog (${visibleProducts.length})`}
                </h2>
                <p className="text-xs text-[#4A5D54] mt-0.5">
                  Edit prices, cooking time, portion sizes, or toggle ON/OFF for availability.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {['All', ...scopedCategories].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setListFilterCategory(cat)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    listFilterCategory === cat
                      ? 'bg-[#D4AF37] text-[#11291F] font-bold'
                      : 'bg-[#F5F0E6] text-[#1E4636] hover:bg-[#EFE8DA]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {visibleProducts.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <p className="text-sm font-semibold text-[#111A16]">
                No products in this category yet
              </p>
              <p className="mt-1 text-xs text-[#4A5D54]">
                Use the Add New Product form to create a dish in{' '}
                {listFilterCategory}.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DA]">
              {visibleProducts.map((item) => {
                const isConfirmingDelete = confirmDeleteId === item.id;
                return (
                  <div
                    key={item.id}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF7F0]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-16 shrink-0">
                        <ProductVisual
                          name={item.name}
                          category={item.category}
                          imageUrl={item.imageUrl}
                          imageKey={item.imageKey}
                          available={item.available}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111A16] truncate">
                          {item.name}
                        </p>
                        <p className="text-xs text-[#4A5D54] mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{item.category} ·</span>
                          <span className="font-mono font-bold text-[#9A7412] tabular-nums">
                            R{item.price.toFixed(2)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#FAF4E6] border border-[#E2D9C5] font-mono text-[10px] font-semibold text-[#0B3D2E]">
                            {item.prepMinutes}m prep
                          </span>
                          {item.portionSize && (
                            <span className="px-1.5 py-0.5 rounded bg-[#E7EFE9] text-[10px] font-semibold text-[#1E4636]">
                              {item.portionSize}
                            </span>
                          )}
                          {item.barcode && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F5F0E6] border border-[#D4C8AA] font-mono text-[10px] font-semibold text-[#0B3D2E]">
                              Barcode: {item.barcode}
                            </span>
                          )}
                          {item.comboItems && item.comboItems.length > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FEF3C7] border border-[#C9A227]/60 text-[10px] font-bold text-[#78350F]">
                              Combo ({item.comboItems.length} items)
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 shrink-0">
                      {/* Stock ON/OFF Toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.available}
                        aria-label={`Toggle ${item.name} stock status`}
                        onClick={() => onToggleAvailability(item.id)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                          item.available
                            ? 'border-[#1E4636]/30 bg-[#E7EFE9] text-[#1E4636] hover:bg-[#D5E5DA]'
                            : 'border-[#D4AF37] bg-[#FBF3D5] text-[#785A18] hover:bg-[#F5E6B3]'
                        }`}
                      >
                        <span
                          className={`w-7 h-4 rounded-full relative transition-colors ${
                            item.available ? 'bg-[#1E4636]' : 'bg-[#D4AF37]'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
                              item.available ? 'left-3.5' : 'left-0.5'
                            }`}
                          />
                        </span>
                        <span>{item.available ? 'ON' : 'OFF'}</span>
                      </button>

                      {/* Edit Button */}
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2D9C5] bg-white hover:bg-[#F5F0E6] text-[#1E4636] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>

                      {/* Delete Button (2-tap safe delete) */}
                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteProduct(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E2D9C5] text-[#4A5D54] hover:bg-[#F5F0E6] text-xs font-medium"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete ${item.name}`}
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#E2D9C5] text-[#8C8577] hover:text-red-700 hover:border-red-300 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <div
          className="fixed inset-0 z-50 bg-[#11291F]/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-product-heading"
        >
          <div className="bg-white border border-[#E2D9C5] rounded-2xl max-w-md w-full shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-[#1E4636] border-b border-[#153327] flex items-center justify-between">
              <h2
                id="edit-product-heading"
                className="text-base font-bold text-[#E8C33A]"
              >
                Edit Product
              </h2>
              <button
                type="button"
                aria-label="Close edit modal"
                onClick={() => setEditingProduct(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-[#153327]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              className="p-5 space-y-4 overflow-y-auto"
            >
              <div>
                <label
                  htmlFor="edit-name"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Product Name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  maxLength={80}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="edit-price"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Price (R)
                  </label>
                  <input
                    id="edit-price"
                    type="number"
                    min="0"
                    step="0.5"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-category"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="edit-category"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-white text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  >
                    {(scopedCategories.includes(editCategory)
                      ? scopedCategories
                      : [editCategory, ...scopedCategories].filter(Boolean)
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label
                    htmlFor="edit-portion"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Portion Size
                  </label>
                  <input
                    id="edit-portion"
                    type="text"
                    maxLength={60}
                    value={editPortionSize}
                    onChange={(e) => setEditPortionSize(e.target.value)}
                    placeholder="e.g. 350g / 1 Plate"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-prep"
                    className="block text-xs font-semibold text-[#1E4636] mb-1"
                  >
                    Cook Time (m)
                  </label>
                  <input
                    id="edit-prep"
                    type="number"
                    min="1"
                    max="180"
                    value={editPrepMinutes}
                    onChange={(e) => setEditPrepMinutes(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-desc"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Description
                </label>
                <input
                  id="edit-desc"
                  type="text"
                  maxLength={200}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-sm text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-barcode"
                  className="block text-xs font-semibold text-[#1E4636] mb-1"
                >
                  Barcode / Scan Code (Optional)
                </label>
                <input
                  id="edit-barcode"
                  type="text"
                  maxLength={64}
                  value={editBarcode}
                  onChange={(e) => setEditBarcode(e.target.value)}
                  placeholder="Scan or enter barcode"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2D9C5] font-mono text-xs text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2">
                <span className="block text-xs font-semibold text-[#1E4636]">
                  Combo Components (Optional)
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={editComboPickId}
                    onChange={(e) => setEditComboPickId(e.target.value)}
                    className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border border-[#E2D9C5] bg-white text-xs text-[#111A16]"
                  >
                    <option value="">Add component item...</option>
                    {products
                      .filter((p) => p.id !== editingProduct.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.category})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!editComboPickId}
                    onClick={() => {
                      if (!editComboPickId) return;
                      setEditComboItems((prev) => {
                        const existing = prev.find((c) => c.productId === editComboPickId);
                        if (existing) {
                          return prev.map((c) =>
                            c.productId === editComboPickId
                              ? { ...c, quantity: c.quantity + 1 }
                              : c
                          );
                        }
                        return [...prev, { productId: editComboPickId, quantity: 1 }];
                      });
                      setEditComboPickId('');
                    }}
                    className="min-h-[38px] px-3 rounded-lg bg-[#1E4636] disabled:opacity-40 text-[#E8C33A] text-xs font-bold shrink-0"
                  >
                    Add
                  </button>
                </div>
                {editComboItems.length > 0 && (
                  <div className="space-y-1">
                    {editComboItems.map((ci) => {
                      const refProd = products.find((p) => p.id === ci.productId);
                      return (
                        <div
                          key={ci.productId}
                          className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-white border border-[#E2D9C5] text-xs"
                        >
                          <span className="truncate font-semibold text-[#0B3D2E]">
                            {ci.quantity}x {refProd?.name || ci.productId}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEditComboItems((prev) =>
                                prev.filter((x) => x.productId !== ci.productId)
                              )
                            }
                            className="text-red-700 font-bold text-[11px]"
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1E4636]">
                    Photo
                  </span>
                  {(editLocalPhoto || editImageUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditLocalPhoto(null);
                        setEditImageUrl('');
                      }}
                      className="text-xs text-[#4A5D54] hover:text-red-700"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={editFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleFileUpload(e, 'edit')}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => editFileInputRef.current?.click()}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D4AF37] bg-[#FBF6E3] hover:bg-[#F5E6B3] text-[#1E4636] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <ImagePlus className="w-4 h-4" />
                    Upload
                  </button>
                  <input
                    type="url"
                    maxLength={1024}
                    value={editImageUrl}
                    onChange={(e) => {
                      setEditImageUrl(e.target.value);
                      if (e.target.value) setEditLocalPhoto(null);
                    }}
                    placeholder="or paste image URL..."
                    aria-label="Edit photo URL"
                    className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-[#E2D9C5] text-xs text-[#111A16] focus:outline-none focus:border-[#1E4636]"
                  />
                </div>

                <div className="w-32 rounded-xl overflow-hidden border border-[#E2D9C5]">
                  <ProductVisual
                    name={editName || editingProduct.name}
                    category={editCategory || editingProduct.category}
                    imageUrl={editPreviewUrl}
                    imageKey={editingProduct.imageKey}
                    available={editingProduct.available}
                  />
                </div>
              </div>

              {editError && (
                <p className="text-xs font-medium text-red-700">{editError}</p>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-[#E2D9C5] bg-white hover:bg-[#F5F0E6] text-[#1E4636] text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-sm font-bold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

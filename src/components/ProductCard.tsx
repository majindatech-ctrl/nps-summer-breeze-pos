import React, { useState } from 'react';
import { MessageSquarePlus, Minus, Plus, X } from 'lucide-react';
import { Product } from '../types/pos';
import { formatRandComma } from '../utils/rand';
import { getQuickChoicesForProduct } from '../utils/orderPreferences';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: Product;
  quantityInCart: number;
  portionsAvailable?: number;
  viewOnly?: boolean;
  onAdd: (product: Product) => void;
  onDecrement: (productId: string) => void;
  onAddWithOptions?: (
    product: Product,
    prefs: { quickChoices?: string[]; itemNote?: string }
  ) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  quantityInCart,
  portionsAvailable,
  viewOnly = false,
  onAdd,
  onDecrement,
  onAddWithOptions,
}) => {
  const [optionsModalOpen, setOptionsModalOpen] = useState(false);
  const [selectedChoices, setSelectedChoices] = useState<string[]>([]);
  const [customNote, setCustomNote] = useState('');

  const isInCart = quantityInCart > 0;
  const remainingAfterCart =
    portionsAvailable !== undefined
      ? Math.max(0, portionsAvailable - quantityInCart)
      : undefined;

  const choiceConfig = getQuickChoicesForProduct(product.category, product.name);

  const toggleChoice = (choice: string) => {
    setSelectedChoices((prev) =>
      prev.includes(choice) ? prev.filter((c) => c !== choice) : [...prev, choice]
    );
  };

  const handleOpenOptions = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!product.available) return;
    setSelectedChoices([]);
    setCustomNote('');
    setOptionsModalOpen(true);
  };

  const handleConfirmAddWithOptions = (e: React.FormEvent) => {
    e.preventDefault();
    if (onAddWithOptions) {
      onAddWithOptions(product, {
        quickChoices: selectedChoices,
        itemNote: customNote.trim() || undefined,
      });
    } else {
      onAdd(product);
    }
    setOptionsModalOpen(false);
  };

  return (
    <>
      <article
        className={`group relative flex flex-col bg-[#F5EEDD] rounded-2xl p-3 border transition-all duration-150 ${
          viewOnly
            ? 'border-[#C8C2B4] opacity-75'
            : isInCart
              ? 'border-[#C9A227] ring-2 ring-[#C9A227]/70 shadow-md'
              : 'border-[#D4C8AA] hover:border-[#C9A227] hover:-translate-y-0.5 hover:shadow-md'
        }`}
      >
        {/* 1x Badge when added */}
        {isInCart && (
          <span className="absolute top-5 left-5 z-10 px-2.5 py-1 rounded-lg bg-[#0B3D2E] border border-[#C9A227] text-[#C9A227] font-mono text-xs font-extrabold tabular-nums shadow-sm">
            {quantityInCart}x
          </span>
        )}

        <div
          onClick={() => product.available && onAdd(product)}
          className={viewOnly || !product.available ? 'cursor-not-allowed' : 'cursor-pointer'}
        >
          <ProductVisual
            name={product.name}
            category={product.category}
            imageUrl={product.imageUrl}
            imageKey={product.imageKey}
            available={product.available}
          />
        </div>

        <div className="mt-2.5 flex-1 flex flex-col">
          <div className="flex items-center gap-1.5 text-[11px] text-[#4A5D54]">
            <span className="truncate font-medium">{product.category}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0 tabular-nums">{product.prepMinutes}m</span>
            {remainingAfterCart !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`shrink-0 font-mono font-semibold tabular-nums ${
                    remainingAfterCart === 0
                      ? 'text-red-700'
                      : remainingAfterCart <= 5
                        ? 'text-[#9F7C17]'
                        : 'text-[#0B3D2E]'
                  }`}
                >
                  {remainingAfterCart} left
                </span>
              </>
            )}
          </div>

          <h3 className="mt-1 text-sm sm:text-[15px] font-bold text-[#0B3D2E] leading-snug line-clamp-1">
            {product.name}
          </h3>

          <p className="mt-0.5 text-xs text-[#4A5D54] leading-relaxed line-clamp-2 min-h-[32px]">
            {product.description}
          </p>

          <div className="mt-3 pt-2.5 border-t border-[#DFD4BC] flex items-center justify-between gap-1.5">
            <span className="font-mono text-sm sm:text-base font-extrabold text-[#0B3D2E] tabular-nums">
              {formatRandComma(product.price)}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              {product.available && onAddWithOptions && (
                <button
                  type="button"
                  title={
                    viewOnly
                      ? 'View only permission. Contact Developer.'
                      : `Add note / preference for ${product.name}`
                  }
                  aria-label={`Add note or preference for ${product.name}`}
                  onClick={(e) => {
                    if (viewOnly) {
                      e.stopPropagation();
                      onAdd(product);
                      return;
                    }
                    handleOpenOptions(e);
                  }}
                  className={`min-h-[36px] min-w-[34px] px-2 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center ${
                    viewOnly
                      ? 'bg-[#E5E2DA] border-[#C8C2B4] text-[#8C8370] cursor-not-allowed'
                      : 'border-[#D4C8AA] bg-white hover:border-[#C9A227] text-[#0B3D2E]'
                  }`}
                >
                  <MessageSquarePlus className="w-3.5 h-3.5 text-[#9F7C17]" />
                </button>
              )}

              {!product.available ? (
                <button
                  type="button"
                  disabled
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#E7DEC7] text-[#7B725D] text-xs font-semibold cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  Out
                </button>
              ) : viewOnly ? (
                <button
                  type="button"
                  onClick={() => onAdd(product)}
                  title="View only permission. Contact Developer."
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#D6D3CB] text-[#6B6559] text-[11px] font-bold cursor-not-allowed inline-flex items-center justify-center whitespace-nowrap shrink-0"
                >
                  Add
                </button>
              ) : isInCart ? (
                <div className="flex items-center gap-1 bg-white border border-[#C9A227] rounded-xl p-0.5">
                  <button
                    type="button"
                    aria-label={`Remove one ${product.name}`}
                    onClick={() => onDecrement(product.id)}
                    className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg text-[#0B3D2E] hover:bg-[#F5EEDD] active:scale-95 transition-transform"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="min-w-[20px] text-center font-mono text-xs font-extrabold text-[#0B3D2E] tabular-nums">
                    {quantityInCart}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add one more ${product.name}`}
                    onClick={() => onAdd(product)}
                    className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg bg-[#0B3D2E] text-[#C9A227] hover:bg-[#072A1F] active:scale-95 transition-transform"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label={`Add ${product.name}`}
                  onClick={() => onAdd(product)}
                  className="min-h-[38px] min-w-[42px] px-3 py-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] active:scale-95 text-[#C9A227] text-sm font-bold inline-flex items-center justify-center transition-all shrink-0 shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </article>

      {optionsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Customize ${product.name}`}
        >
          <form
            onSubmit={handleConfirmAddWithOptions}
            className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-3xl max-w-md w-full overflow-hidden shadow-2xl text-[#0B3D2E]"
          >
            <div className="px-5 py-3.5 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#C9A227]">
                  Item Preparation &amp; Note
                </p>
                <h3 className="text-sm font-extrabold text-white truncate">{product.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setOptionsModalOpen(false)}
                className="p-1.5 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 bg-white space-y-3 text-xs">
              {choiceConfig.primaryChoices && choiceConfig.primaryChoices.length > 0 && (
                <div>
                  <p className="font-bold text-[#0B3D2E] mb-1.5">{choiceConfig.primaryLabel}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {choiceConfig.primaryChoices.map((choice) => {
                      const active = selectedChoices.includes(choice);
                      return (
                        <button
                          key={choice}
                          type="button"
                          onClick={() => toggleChoice(choice)}
                          className={`min-h-[32px] px-2.5 py-1 rounded-xl border text-xs font-bold transition-colors ${
                            active
                              ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                              : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                          }`}
                        >
                          {choice}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <p className="font-bold text-[#0B3D2E] mb-1.5">Quick Preferences &amp; Allergies</p>
                <div className="flex flex-wrap gap-1.5">
                  {choiceConfig.secondaryChoices.map((choice) => {
                    const active = selectedChoices.includes(choice);
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => toggleChoice(choice)}
                        className={`min-h-[30px] px-2.5 py-1 rounded-xl border text-[11px] font-bold transition-colors ${
                          active
                            ? 'bg-[#C9A227] border-[#9F7C17] text-[#0B3D2E]'
                            : 'bg-[#FAF4E6] border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                        }`}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#0B3D2E] mb-1">
                  Special Kitchen / Bar / Customer Note
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="e.g. No onions, extra hot, nut allergy, ice on side..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#D4C8AA] text-xs text-[#0B3D2E]"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F5EEDD] border-t border-[#D4C8AA] flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOptionsModalOpen(false)}
                className="flex-1 min-h-[40px] rounded-xl border border-[#D4C8AA] bg-white text-xs font-bold text-[#0B3D2E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[40px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold"
              >
                Add to Order · {formatRandComma(product.price)}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

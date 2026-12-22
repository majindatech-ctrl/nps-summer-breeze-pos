import React from 'react';
import { CartItem, OrderType, PosOrder, UniversalDisplaySyncBundle } from '../types/pos';
import { DEFAULT_CATEGORIES, DEFAULT_PRODUCTS } from '../data/defaultMenu';
import { DEFAULT_MENU_SPECIALS, DEFAULT_UNIVERSAL_DISPLAYS } from '../data/defaultDisplays';
import { UniversalDisplayView } from './UniversalDisplayView';

interface CustomerDisplayViewProps {
  restaurantName: string;
  cart: CartItem[];
  orderType: OrderType;
  tableOrCustomer: string;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  lastCompletedOrder: PosOrder | null;
  onExitCustomerView: () => void;
}

export const CustomerDisplayView: React.FC<CustomerDisplayViewProps> = ({
  restaurantName,
  cart,
  orderType,
  tableOrCustomer,
  subtotal,
  discountPercent,
  discountAmount,
  taxRate,
  taxAmount,
  total,
  lastCompletedOrder,
  onExitCustomerView,
}) => {
  const nowIso = new Date().toISOString();
  const fallbackBundle: UniversalDisplaySyncBundle = {
    version: 1,
    updatedAtIso: nowIso,
    restaurantName,
    taxRate,
    products: DEFAULT_PRODUCTS,
    categories: DEFAULT_CATEGORIES,
    recipes: [],
    ingredients: [],
    specials: DEFAULT_MENU_SPECIALS,
    displays: DEFAULT_UNIVERSAL_DISPLAYS,
    maxTipPercent: 20,
    liveTill: {
      activeTargetSlug: 'customer1',
      customerDisplayEnabled: true,
      stage: cart.length > 0 ? 'ordering' : lastCompletedOrder ? 'thank_you' : 'idle',
      stationLabel: 'Main Till',
      staffName: 'Cashier',
      orderType,
      tableOrCustomer,
      cart,
      subtotal,
      discountPercent,
      discountAmount,
      taxRate,
      taxAmount,
      total,
      selectedTipPercent: 0,
      selectedPaymentChoice: 'Card',
      lastCompletedOrder,
      updatedAtIso: nowIso,
    },
  };

  return (
    <UniversalDisplayView
      displaySlug="customer1"
      initialBundle={fallbackBundle}
      isStaffPreview={true}
      onExitPreview={onExitCustomerView}
    />
  );
};

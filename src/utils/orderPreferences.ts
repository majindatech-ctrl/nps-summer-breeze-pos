import { OrderLineItem, OrderType, PosOrder, Product, RoomServiceDetails } from '../types/pos';

export interface ProductQuickChoiceConfig {
  primaryLabel?: string;
  primaryChoices?: string[];
  secondaryChoices: string[];
}

export const ORDER_QUICK_CHOICES: string[] = [
  'Allergy Alert',
  'Drinks First',
  'Serve All Together',
  'Sauce on Side',
  'Pack Takeaway',
  'Need Cutlery & Napkins',
];

export const ROOM_SERVICE_LOCATIONS: string[] = [
  'Serve Inside Room',
  'Leave at Door',
  'Serve on Balcony',
  'Serve at Table',
  'Poolside',
];

export const ROOM_CLEANING_TIMES: string[] = [
  'Now / ASAP',
  '10:00 AM',
  '12:00 PM',
  '14:00 PM',
  'After 16:00',
];

export const ROOM_WAKEUP_TIMES: string[] = [
  '06:00 AM',
  '06:30 AM',
  '07:00 AM',
  '07:30 AM',
  '08:00 AM',
];

export const ETA_ADJUST_PRESETS: number[] = [10, 15, 20, 25, 30, 45];

export function getQuickChoicesForProduct(category: string, name: string): ProductQuickChoiceConfig {
  const cat = (category || '').toLowerCase();
  const title = (name || '').toLowerCase();

  const isDrink =
    cat.includes('drink') ||
    cat.includes('bar') ||
    cat.includes('beverage') ||
    cat.includes('wine') ||
    cat.includes('cocktail') ||
    cat.includes('beer') ||
    cat.includes('cider') ||
    cat.includes('coffee') ||
    cat.includes('tea') ||
    cat.includes('smoothie') ||
    cat.includes('shake') ||
    cat.includes('juice') ||
    cat.includes('spirit');

  const isHotDrink =
    cat.includes('coffee') ||
    cat.includes('tea') ||
    title.includes('coffee') ||
    title.includes('latte') ||
    title.includes('cappuccino') ||
    title.includes('americano') ||
    title.includes('espresso') ||
    title.includes('tea') ||
    title.includes('hot chocolate');

  if (isHotDrink) {
    return {
      primaryLabel: 'Temperature',
      primaryChoices: ['Hot', 'Extra Hot', 'Warm', 'Iced'],
      secondaryChoices: ['Oat Milk', 'Almond Milk', 'Skim Milk', 'Decaf', 'No Sugar', 'Extra Shot'],
    };
  }

  if (isDrink) {
    return {
      primaryLabel: 'Ice & Serve',
      primaryChoices: ['With Ice', 'Light Ice', 'No Ice', 'Chilled'],
      secondaryChoices: ['With Lemon', 'With Lime', 'No Garnish', 'Mixer on Side', 'Tall Glass', 'Double Tot'],
    };
  }

  const isSteakOrGrill =
    title.includes('steak') ||
    title.includes('sirloin') ||
    title.includes('ribeye') ||
    title.includes('fillet') ||
    title.includes('rump') ||
    title.includes('t-bone') ||
    title.includes('lamb') ||
    title.includes('chops') ||
    title.includes('burger') ||
    cat.includes('grill') ||
    cat.includes('steak') ||
    cat.includes('braai');

  if (isSteakOrGrill) {
    return {
      primaryLabel: 'Cooking Preference',
      primaryChoices: ['Rare', 'Medium-Rare', 'Medium', 'Medium-Well', 'Well Done'],
      secondaryChoices: ['Sauce on Side', 'Pepper Sauce', 'Mushroom Sauce', 'No Onions', 'Extra Hot', 'Allergy Alert'],
    };
  }

  const isDessert = cat.includes('dessert') || cat.includes('cake') || cat.includes('sweet') || cat.includes('pastry');
  if (isDessert) {
    return {
      primaryLabel: 'Serving Temp',
      primaryChoices: ['Warm', 'Cold / Chilled', 'Room Temp'],
      secondaryChoices: ['With Ice Cream', 'With Cream', 'Sauce on Side', 'No Nuts', 'Allergy Alert', 'Gluten-Free'],
    };
  }

  const isBreakfast = cat.includes('breakfast') || title.includes('egg') || title.includes('omelette') || title.includes('benedict');
  if (isBreakfast) {
    return {
      primaryLabel: 'Eggs / Prep',
      primaryChoices: ['Soft / Runny', 'Medium', 'Well Done', 'Scrambled'],
      secondaryChoices: ['Extra Hot', 'Crispy Bacon', 'No Tomato', 'Gluten-Free Toast', 'Butter on Side', 'Allergy Alert'],
    };
  }

  return {
    primaryLabel: 'Heat & Prep',
    primaryChoices: ['Mild', 'Medium Spice', 'Spicy / Hot', 'Extra Hot'],
    secondaryChoices: ['Sauce on Side', 'No Onions', 'No Garlic', 'No Salt', 'Crispy', 'Allergy Alert', 'Gluten-Free', 'Dairy-Free'],
  };
}

export function formatOptionsLabel(quickChoices?: string[], note?: string): string | undefined {
  const cleanedChoices = (quickChoices || []).map((c) => c.trim()).filter(Boolean);
  const cleanedNote = (note || '').trim();
  const parts: string[] = [];
  if (cleanedChoices.length > 0) {
    parts.push(cleanedChoices.join(' • '));
  }
  if (cleanedNote) {
    parts.push(cleanedNote);
  }
  return parts.length > 0 ? parts.join(' | ') : undefined;
}

export function hasRoomServiceDetails(details?: RoomServiceDetails): boolean {
  if (!details) return false;
  return Boolean(
    details.serveLocation?.trim() ||
    details.extraTowels ||
    details.cleaningTime?.trim() ||
    details.wakeUpTime?.trim() ||
    details.customNote?.trim()
  );
}

export function formatRoomServiceSummary(details?: RoomServiceDetails): string {
  if (!details) return '';
  const parts: string[] = [];
  if (details.serveLocation?.trim()) parts.push(details.serveLocation.trim());
  if (details.extraTowels) {
    const count = details.towelsCount && details.towelsCount > 1 ? ` (${details.towelsCount})` : '';
    parts.push(`Extra Towels${count}`);
  }
  if (details.cleaningTime?.trim()) parts.push(`Cleaning: ${details.cleaningTime.trim()}`);
  if (details.wakeUpTime?.trim()) parts.push(`Wake-Up: ${details.wakeUpTime.trim()}`);
  if (details.customNote?.trim()) parts.push(details.customNote.trim());
  return parts.join(' • ');
}

export function calculateQueueEstimatedMinutes({
  items,
  products,
  activeOrders,
  orderType,
}: {
  items: Pick<OrderLineItem, 'productId' | 'baseProductId' | 'quantity'>[];
  products: Product[];
  activeOrders: PosOrder[];
  orderType?: OrderType | string;
}): number {
  const productMap = new Map<string, Product>();
  products.forEach((p) => productMap.set(p.id, p));

  let maxItemPrep = 10;
  let totalItemQty = 0;

  items.forEach((item) => {
    totalItemQty += Math.max(1, item.quantity || 1);
    const baseId = item.baseProductId || item.productId.split('::')[0];
    const prod = productMap.get(baseId);
    const prep = prod?.prepMinutes ?? 12;
    if (prep > maxItemPrep) maxItemPrep = prep;
  });

  if (items.length === 0) {
    maxItemPrep = 12;
  }

  const busyOrders = activeOrders.filter(
    (o) =>
      o.status === 'Preparing' ||
      o.kitchenStage === 'New' ||
      o.kitchenStage === 'Accepted' ||
      o.kitchenStage === 'Preparing'
  );
  const activeOrderCount = busyOrders.length;
  const activeQueueItems = busyOrders.reduce(
    (sum, o) => sum + o.items.reduce((s, i) => s + (i.quantity || 1), 0),
    0
  );

  // Queue pressure adjustment: each active order adds ~2 mins, large item backlog adds extra mins
  const queuePenalty = Math.min(25, activeOrderCount * 2 + Math.floor(activeQueueItems / 6) * 2);
  const batchPenalty = totalItemQty > 6 ? Math.min(10, Math.floor((totalItemQty - 5) / 2)) : 0;

  let serviceBuffer = 0;
  const typeLower = (orderType || '').toLowerCase();
  if (typeLower.includes('room')) {
    serviceBuffer = 4;
  } else if (
    typeLower.includes('delivery') ||
    typeLower.includes('uber') ||
    typeLower.includes('mr d') ||
    typeLower.includes('bolt')
  ) {
    serviceBuffer = 12;
  }

  const rawMinutes = maxItemPrep + queuePenalty + batchPenalty + serviceBuffer;
  return Math.max(5, Math.min(75, Math.round(rawMinutes)));
}

export function buildCustomerReadyLabel(minutes?: number): string {
  if (!minutes || minutes <= 0) return 'Ready in ~15 mins';
  return `Ready in ~${Math.round(minutes)} mins`;
}

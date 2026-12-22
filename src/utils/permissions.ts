import { DepartmentPermission, StaffMember, StaffRole } from '../types/pos';

export interface PermissionMeta {
  key: DepartmentPermission;
  label: string;
  description: string;
  group: 'Front of House' | 'Kitchen & Bar' | 'Stock & Supply' | 'Rooms & Delivery' | 'HR & Admin';
}

export const ALL_PERMISSIONS: PermissionMeta[] = [
  {
    key: 'menu_till',
    label: 'Full Menu & Orders',
    description: 'Browse full restaurant menu and place Dine-In / Table / BNB orders',
    group: 'Front of House',
  },
  {
    key: 'till_payment',
    label: 'Till Payments & Receipts',
    description: 'Take Cash/Card/EFT payments, apply discounts, view receipts',
    group: 'Front of House',
  },
  {
    key: 'bar_till',
    label: 'Bar Till (Drinks & Cocktails Sales)',
    description: 'Direct Cash, Card & Bar Tab sales for cocktails and drinks only',
    group: 'Front of House',
  },
  {
    key: 'table_map',
    label: 'Table Map & Bookings',
    description: 'View floor plan, seat tables, manage reservations',
    group: 'Front of House',
  },
  {
    key: 'qr_menu',
    label: 'QR Menu & Tracking',
    description: 'Configure QR ordering modes and view customer order status',
    group: 'Front of House',
  },
  {
    key: 'kitchen_bumper',
    label: 'Kitchen Bumper (Food Only)',
    description: 'Accept, prepare, and bump live food tickets only',
    group: 'Kitchen & Bar',
  },
  {
    key: 'food_menu',
    label: 'Food & Bakery Menu Editor',
    description: 'Create/edit food dishes, bakery & desserts, portions, cooking time & stock ON/OFF',
    group: 'Kitchen & Bar',
  },
  {
    key: 'kitchen_stock',
    label: 'Recipes, Portions & Kitchen Stock',
    description: 'Manage food recipes (BOM), send kitchen stock requests & log wastage',
    group: 'Kitchen & Bar',
  },
  {
    key: 'bar_bumper',
    label: 'Bar Bumper & Food Ready View',
    description: 'Bump live bar drink tickets & view read-only Kitchen Food Ready status',
    group: 'Kitchen & Bar',
  },
  {
    key: 'drinks_menu',
    label: 'Cocktails & Drinks Menu Editor',
    description: 'Create/edit cocktail and drinks menu items only',
    group: 'Kitchen & Bar',
  },
  {
    key: 'bar_stock',
    label: 'Bar Stock Count & Requests',
    description: 'Count bar beverages, send bar stock requests to Buyer & log bar wastage',
    group: 'Kitchen & Bar',
  },
  {
    key: 'buyer_ordering',
    label: 'Buyer (Requests, Suppliers & Ordering)',
    description: 'Approve requests, order stock, manage suppliers (no HR)',
    group: 'Stock & Supply',
  },
  {
    key: 'receiving_goods',
    label: 'Receiving & Return Goods',
    description: 'Receive stock via GRV and process supplier returns only',
    group: 'Stock & Supply',
  },
  {
    key: 'bnb_rooms',
    label: 'BNB Rooms & Guest Billing',
    description: 'Check guests in/out, manage folios, post room charges',
    group: 'Rooms & Delivery',
  },
  {
    key: 'housekeeping',
    label: 'Housekeeping (Cleaner)',
    description: 'Manage room cleaning status, towels & room services',
    group: 'Rooms & Delivery',
  },
  {
    key: 'delivery_all',
    label: 'Delivery Dispatch (All Orders)',
    description: 'View all delivery orders, assign drivers & view delivery reports',
    group: 'Rooms & Delivery',
  },
  {
    key: 'delivery_assigned',
    label: 'Driver (Assigned Orders Only)',
    description: 'View & complete only delivery orders assigned to this driver',
    group: 'Rooms & Delivery',
  },
  {
    key: 'hr_management',
    label: 'HR (Employ, Hours, Contracts, Leave, Warnings, Payroll)',
    description: 'Employ staff, contracts, roster/overtime, grievances, warnings & payroll summary',
    group: 'HR & Admin',
  },
  {
    key: 'admin_security',
    label: 'Admin & Security (Full Control)',
    description: 'Create/edit/delete users, permissions, reports & system security',
    group: 'HR & Admin',
  },
];

export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, DepartmentPermission[]> = {
  Admin: ALL_PERMISSIONS.map((p) => p.key),
  Manager: [
    'menu_till',
    'till_payment',
    'table_map',
    'bnb_rooms',
    'housekeeping',
    'delivery_all',
    'kitchen_bumper',
    'food_menu',
    'kitchen_stock',
    'bar_bumper',
    'drinks_menu',
    'bar_stock',
    'buyer_ordering',
    'receiving_goods',
    'qr_menu',
    'hr_management',
  ],
  Supervisor: [
    'menu_till',
    'till_payment',
    'bar_till',
    'table_map',
    'bnb_rooms',
    'delivery_all',
    'kitchen_bumper',
    'bar_bumper',
    'qr_menu',
  ],
  Cashier: ['menu_till', 'till_payment', 'table_map', 'bnb_rooms', 'delivery_all'],
  Waiter: ['menu_till', 'table_map', 'bnb_rooms'],
  Chef: ['kitchen_bumper', 'food_menu', 'kitchen_stock'],
  Kitchen: ['kitchen_bumper', 'food_menu', 'kitchen_stock'],
  Barman: ['bar_till', 'drinks_menu', 'bar_bumper', 'bar_stock'],
  Reception: ['bnb_rooms', 'housekeeping', 'till_payment', 'table_map'],
  Gate: ['menu_till', 'till_payment'],
  HR: ['hr_management'],
  Buyer: ['buyer_ordering'],
  Cleaner: ['housekeeping'],
  Driver: ['delivery_assigned'],
  Receiving: ['receiving_goods'],
};

export type AppTabId =
  | 'register'
  | 'tables'
  | 'bnb'
  | 'delivery'
  | 'kitchen'
  | 'menu'
  | 'inventory'
  | 'qrmenu'
  | 'customer'
  | 'staff'
  | 'admin';

export function getEffectivePermissions(staff: StaffMember | null | undefined): DepartmentPermission[] {
  if (!staff) return [];
  if (staff.role === 'Admin') {
    return staff.permissions && staff.permissions.length > 0
      ? staff.permissions
      : ROLE_DEFAULT_PERMISSIONS.Admin;
  }
  if (staff.permissions && staff.permissions.length > 0) {
    return staff.permissions;
  }
  return ROLE_DEFAULT_PERMISSIONS[staff.role] ?? [];
}

export function hasPermission(
  staff: StaffMember | null | undefined,
  permission: DepartmentPermission,
): boolean {
  if (!staff) return false;
  if (staff.role === 'Admin' && (!staff.permissions || staff.permissions.length === 0)) {
    return true;
  }
  return getEffectivePermissions(staff).includes(permission);
}

export function hasAnyPermission(
  staff: StaffMember | null | undefined,
  permissions: DepartmentPermission[],
): boolean {
  return permissions.some((p) => hasPermission(staff, p));
}

export function canStaffAccessTab(
  staff: StaffMember | null | undefined,
  tab: AppTabId,
): boolean {
  if (!staff) return false;
  if (staff.role === 'Admin' && hasPermission(staff, 'admin_security')) return true;

  switch (tab) {
    case 'register':
      return hasAnyPermission(staff, ['menu_till', 'bar_till']);
    case 'tables':
      return hasPermission(staff, 'table_map');
    case 'bnb':
      return hasAnyPermission(staff, ['bnb_rooms', 'housekeeping']);
    case 'delivery':
      return hasAnyPermission(staff, ['delivery_all', 'delivery_assigned']);
    case 'kitchen':
      return hasAnyPermission(staff, ['kitchen_bumper', 'bar_bumper']);
    case 'menu':
      return hasAnyPermission(staff, ['food_menu', 'drinks_menu']);
    case 'inventory':
      return hasAnyPermission(staff, [
        'kitchen_stock',
        'bar_stock',
        'recipes_stock_req',
        'buyer_ordering',
        'receiving_goods',
      ]);
    case 'qrmenu':
    case 'customer':
      return hasPermission(staff, 'qr_menu');
    case 'staff':
      return hasAnyPermission(staff, ['hr_management', 'admin_security']);
    case 'admin':
      return hasPermission(staff, 'admin_security');
    default:
      return false;
  }
}

export function getDefaultTabForStaff(staff: StaffMember | null | undefined): AppTabId {
  if (!staff) return 'register';
  const priority: AppTabId[] = [
    'register',
    'kitchen',
    'menu',
    'delivery',
    'bnb',
    'inventory',
    'staff',
    'tables',
    'qrmenu',
    'admin',
  ];
  for (const tab of priority) {
    if (canStaffAccessTab(staff, tab)) return tab;
  }
  return 'register';
}

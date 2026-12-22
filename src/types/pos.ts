export type MenuCategory = string;

export type OrderType =
  | 'In-Store'
  | 'Takeaway'
  | 'Own Delivery'
  | 'Uber Eats'
  | 'Bolt Food'
  | 'Mr D'
  | 'Room Service'
  | 'Dine-In'
  | 'Patio';

export type PaymentMethod =
  | 'Cash'
  | 'Card'
  | 'EFT'
  | 'Split'
  | 'Tab'
  | 'Already Paid Online'
  | 'Room Folio'
  | 'SnapScan';

export type OrderStatus = 'Preparing' | 'Completed' | 'Voided';
export type KitchenTicketStage = 'New' | 'Accepted' | 'Preparing' | 'Ready';

export type DeliveryStage =
  | 'New'
  | 'Preparing'
  | 'Ready'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Rejected';

export type DeliveryZoneId =
  | 'hartenbos'
  | 'mossel_bay'
  | 'summerstrand'
  | 'app_fee';

export interface DriverInfo {
  id?: string;
  name: string;
  vehicle: 'Bike' | 'Car';
  phone: string;
}

export type StaffRole =
  | 'Admin'
  | 'Manager'
  | 'Supervisor'
  | 'Cashier'
  | 'Waiter'
  | 'Chef'
  | 'Kitchen'
  | 'Barman'
  | 'Reception'
  | 'Gate'
  | 'HR'
  | 'Buyer'
  | 'Cleaner'
  | 'Driver'
  | 'Receiving';

export type DepartmentPermission =
  | 'menu_till'
  | 'till_payment'
  | 'bar_till'
  | 'food_menu'
  | 'drinks_menu'
  | 'table_map'
  | 'bnb_rooms'
  | 'housekeeping'
  | 'delivery_all'
  | 'delivery_assigned'
  | 'kitchen_bumper'
  | 'bar_bumper'
  | 'kitchen_stock'
  | 'bar_stock'
  | 'recipes_stock_req'
  | 'buyer_ordering'
  | 'receiving_goods'
  | 'qr_menu'
  | 'hr_management'
  | 'admin_security';

export interface StaffMember {
  id: string;
  name: string;
  title?: string;
  role: StaffRole;
  department?: string;
  permissions?: DepartmentPermission[];
  pinHash: string;
  active: boolean;
  clockedIn?: boolean;
  lastClockInIso?: string;
}

export interface PinResetRequest {
  id: string;
  username: string;
  note?: string;
  status: 'Pending' | 'Resolved';
  createdAtIso: string;
}

export interface StaffClockEntry {
  id: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  clockInIso: string;
  clockOutIso?: string;
  overtimeHours?: number;
}

export interface StaffRosterShift {
  id: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  shiftDate: string;
  startTime: string;
  endTime: string;
  station: string;
  scheduledHours: number;
  overtimeHours: number;
  notes?: string;
}

export interface StaffContract {
  id: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  contractType: 'Full-Time' | 'Part-Time' | 'Casual' | 'Fixed-Term';
  hourlyRate: number;
  monthlySalary: number;
  weeklyHours: number;
  startDate: string;
  status: 'Active' | 'Probation' | 'Ended';
  notes?: string;
}

export interface StaffLeaveRequest {
  id: string;
  staffId: string;
  staffName: string;
  leaveType: 'Annual' | 'Sick' | 'Family Responsibility' | 'Unpaid';
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Declined';
  createdAtIso: string;
}

export interface StaffGrievance {
  id: string;
  staffId: string;
  staffName: string;
  category:
    | 'Workplace Conduct'
    | 'Scheduling & Hours'
    | 'Pay & Overtime Query'
    | 'Safety & Hygiene'
    | 'Dispute / Harassment'
    | 'Other';
  priority: 'Standard' | 'Urgent';
  description: string;
  status: 'Open' | 'Under Review' | 'Resolved';
  resolutionNotes?: string;
  loggedBy: string;
  createdAtIso: string;
}

export type WarningLevel = 'Verbal' | 'Written' | 'Final';

export interface StaffWarning {
  id: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  level: WarningLevel;
  reason: string;
  actionPlan?: string;
  issuedDate: string;
  expiryDate?: string;
  issuedBy: string;
  status: 'Active' | 'Acknowledged' | 'Expired';
  createdAtIso: string;
}

export interface PayrollRecord {
  id: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  periodLabel: string;
  hoursWorked: number;
  overtimeHours?: number;
  hourlyRate: number;
  grossPay: number;
  deductions: number;
  netPay: number;
  status: 'Draft' | 'Paid';
  paidAtIso?: string;
}

export interface ProductComboItem {
  productId: string;
  quantity: number;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category: MenuCategory;
  price: number;
  available: boolean;
  barcode?: string;
  comboItems?: ProductComboItem[];
  imageUrl?: string;
  imageKey: string;
  prepMinutes: number;
  portionSize?: string;
  portionsYield?: number;
  isCustom?: boolean;
}

export interface RoomServiceDetails {
  serveLocation?: string;
  extraTowels?: boolean;
  towelsCount?: number;
  cleaningTime?: string;
  wakeUpTime?: string;
  customNote?: string;
}

export interface CartItem {
  productId: string;
  baseProductId?: string;
  name: string;
  price: number;
  quantity: number;
  category: MenuCategory;
  optionsLabel?: string;
  quickChoices?: string[];
  itemNote?: string;
  imageUrl?: string;
  imageKey?: string;
}

export interface OrderLineItem {
  productId: string;
  baseProductId?: string;
  name: string;
  price: number;
  quantity: number;
  optionsLabel?: string;
  quickChoices?: string[];
  itemNote?: string;
  sentAtIso?: string;
  itemStatus?: KitchenTicketStage;
  round?: number;
  roundLabel?: string;
}

export type SettlementMode =
  | 'pay_now'
  | 'open_tab'
  | 'split_equal'
  | 'split_by_item'
  | 'split_by_person'
  | 'charge_to_room'
  | 'deposit_balance';

export interface SplitBillEntry {
  id: string;
  label: string;
  amount: number;
  tipAmount?: number;
  method: 'Card' | 'Cash' | 'Card+Cash' | 'EFT' | 'Room Folio' | 'Deposit' | 'Pending';
  cashAmount?: number;
  cardAmount?: number;
  paid: boolean;
  itemNames?: string[];
  paidAtIso?: string;
}

export type TipCategory = 'cash' | 'card' | 'qr' | 'split' | 'bar' | 'room';

export interface TabHandoverRecord {
  fromStaff: string;
  toStaff: string;
  atIso: string;
  note?: string;
}

export interface PosOrder {
  id: string;
  orderNumber: string;
  tableOrCustomer: string;
  orderType: OrderType;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  kitchenStage?: KitchenTicketStage;
  tabSettled?: boolean;
  isOpenTab?: boolean;
  settlementMode?: SettlementMode;
  currentRound?: number;
  customerApproved?: boolean;
  approvedAtIso?: string;
  bookingId?: string;
  waiterName?: string;
  handoverHistory?: TabHandoverRecord[];
  items: OrderLineItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  notes: string;
  orderQuickChoices?: string[];
  roomServiceDetails?: RoomServiceDetails;
  cashTendered?: number;
  splitCashAmount?: number;
  splitCardAmount?: number;
  depositDeducted?: number;
  depositPaid?: number;
  balanceDue?: number;
  tipAmount?: number;
  tipPercent?: number;
  tipType?: TipCategory;
  tipRecipient?: string;
  splitEntries?: SplitBillEntry[];
  feedbackSubmitted?: boolean;
  feedbackId?: string;
  cashierName?: string;
  // Delivery fields
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryArea?: string;
  deliveryFee?: number;
  appFee?: number;
  deliveryStatus?: DeliveryStage;
  driver?: DriverInfo;
  etaMinutes?: number;
  estimatedMinutes?: number;
  estimatedReadyAtIso?: string;
  etaUpdatedAtIso?: string;
  etaUpdatedBy?: string;
  sentToKitchen?: boolean;
  sentToBar?: boolean;
  sentToRoomService?: boolean;
  sentAtIso?: string;
  // BNB / QR fields
  roomId?: string;
  roomNumber?: string;
  qrOrderMode?: 'pay_before' | 'pay_after' | 'hybrid_deposit';
  createdAtIso: string;
  synced?: boolean;
  syncStatus?: RecordSyncStatus;
}

export type MeasurementUnit = 'kg' | 'g' | 'L' | 'ml' | 'units';
export type IngredientBaseUnit = MeasurementUnit;

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
}

export interface Ingredient {
  id: string;
  name: string;
  description: string;
  category: string;
  baseUnit: IngredientBaseUnit;
  stockQty: number;
  lowStockThreshold: number;
  costPerUnit: number;
  supplierId: string;
}

export interface RecipeIngredientLine {
  ingredientId: string;
  quantity: number;
  unit: MeasurementUnit;
}

export interface Recipe {
  id: string;
  productId: string;
  productName: string;
  items: RecipeIngredientLine[];
}

export interface GrvLineItem {
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: MeasurementUnit;
  cost: number;
}

export interface GrvRecord {
  id: string;
  grvNumber: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber: string;
  receivedDate: string;
  notes: string;
  items: GrvLineItem[];
  totalCost: number;
  createdAtIso: string;
  synced?: boolean;
  syncStatus?: RecordSyncStatus;
}

export interface GoodsReturnLineItem {
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: MeasurementUnit;
  creditAmount: number;
}

export interface GoodsReturnRecord {
  id: string;
  returnNumber: string;
  supplierId: string;
  supplierName: string;
  grvNumber?: string;
  reason: string;
  returnedBy: string;
  items: GoodsReturnLineItem[];
  totalCredit: number;
  createdAtIso: string;
}

export type StockRequestStatus = 'Pending' | 'Approved' | 'Ordered' | 'Received';

export interface StockRequest {
  id: string;
  department: string;
  requestedBy: string;
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: MeasurementUnit;
  notes: string;
  status: StockRequestStatus;
  estimatedCost?: number;
  createdAtIso: string;
}

export interface WastageEntry {
  id: string;
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: MeasurementUnit;
  randLoss: number;
  reason: string;
  reportedBy: string;
  createdAtIso: string;
}

export type FloorArea = string;

export interface FloorAreaConfig {
  id: string;
  name: string;
  subtitle: string;
  iconKey?: 'patio' | 'coffee' | 'bar' | 'conference' | 'vip' | 'default';
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number };
}

export type TableStatus =
  | 'Available'
  | 'Reserved'
  | 'Occupied'
  | 'Pending Payment'
  | 'Cleaning'
  | 'Out of Service';

export interface RestaurantTable {
  id: string;
  tableNumber: string;
  area: FloorArea;
  seats: number;
  status: TableStatus;
  locationNote: string;
  photoUrl?: string;
  waiterName?: string;
  x: number;
  y: number;
  occupiedSinceIso?: string;
  activeOrderId?: string;
  activeOrderTotal?: number;
}

export type BookingStatus =
  | 'Pending Payment'
  | 'Reserved'
  | 'Confirmed'
  | 'Arrived'
  | 'Seated'
  | 'Completed'
  | 'Cancelled'
  | 'No-show';

export type ReservationChannel = 'online' | 'qr' | 'staff';

export type ReservationPaymentStatus =
  | 'not_required'
  | 'pending'
  | 'verified_paid'
  | 'failed'
  | 'expired'
  | 'refunded'
  | 'partially_refunded';

export type DepositCalculationMode = 'per_person' | 'fixed_per_table' | 'none';

export type DepositRefundability = 'refundable' | 'partially_refundable' | 'non_refundable';

export interface ReservationSpecialRule {
  id: string;
  label: string;
  date: string; // YYYY-MM-DD (empty if recurring weekend peak rule)
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  category: 'public_holiday' | 'peak_period' | 'special_event' | 'private_function';
  depositMode: DepositCalculationMode;
  depositAmount: number;
  compulsory: boolean;
  blockOnlineBookings?: boolean;
  notes?: string;
}

export interface ReservationPolicyConfig {
  defaultDepositMode: DepositCalculationMode;
  defaultDepositAmount: number; // e.g., R per person or fixed per table
  defaultDepositCompulsory: boolean;
  vipAreaKeywords: string[]; // e.g., ['vip', 'booth']
  vipDepositMode: DepositCalculationMode;
  vipDepositAmount: number;
  vipDepositCompulsory: boolean;
  depositCoverageText: string;
  refundability: DepositRefundability;
  partialRefundPercent: number; // 0..100
  cancellationDeadlineHours: number; // e.g., 24
  noShowPolicyText: string;
  gracePeriodMinutes: number; // default 15
  bookingDurationMinutes: number; // default 120
  cleaningBufferMinutes: number; // default 15
  holdTimeoutMinutes: number; // default 15
  openingTime: string; // HH:mm
  closingTime: string; // HH:mm
  slotIntervalMinutes: number; // default 30
  maxOnlinePartySize: number; // default 10
  allowCustomerTableSelection: boolean;
  reminderHoursBefore: number; // default 3
  specialRules: ReservationSpecialRule[];
  updatedAtIso?: string;
  updatedBy?: string;
}

export interface ReservationPolicySnapshot {
  ruleLabel: string;
  depositMode: DepositCalculationMode;
  unitAmount: number;
  compulsory: boolean;
  refundability: DepositRefundability;
  partialRefundPercent: number;
  cancellationDeadlineHours: number;
  noShowPolicyText: string;
  coverageText: string;
  gracePeriodMinutes: number;
  isVipTable: boolean;
}

export interface ReservationPaymentTransaction {
  id: string;
  provider: 'payfast' | 'manual_staff' | 'deposit_waived';
  reference: string;
  providerPaymentId?: string;
  amount: number;
  currency: string;
  status: 'initiated' | 'pending' | 'verified_paid' | 'failed' | 'expired';
  verifiedServerSide: boolean;
  recordedAtIso: string;
  note?: string;
}

export interface ReservationRefundRecord {
  id: string;
  amount: number;
  reason: string;
  decision: 'full_refund' | 'partial_refund' | 'forfeited' | 'waived' | 'credit_kept';
  authorizedBy: string;
  authorizedRole: string;
  reference?: string;
  recordedAtIso: string;
}

export interface ReservationModificationEntry {
  id: string;
  changedAtIso: string;
  changedBy: string;
  summary: string;
  previousDate?: string;
  previousTime?: string;
  previousPartySize?: number;
  previousTableNumber?: string;
}

export interface ReservationNotificationRecord {
  id: string;
  channel: 'screen' | 'email' | 'whatsapp';
  event: 'confirmation' | 'reminder' | 'modification' | 'cancellation' | 'payment_verified';
  recipient: string;
  status: 'shown' | 'queued' | 'sent' | 'not_configured' | 'failed';
  detail?: string;
  createdAtIso: string;
}

export interface TableBooking {
  id: string;
  referenceCode?: string;
  channel?: ReservationChannel;
  tableId: string;
  tableNumber: string;
  area: FloorArea;
  customerName: string;
  phone: string;
  email?: string;
  date: string;
  time: string;
  durationMinutes?: number;
  bufferMinutes?: number;
  partySize: number;
  bookedBy?: string;
  notes?: string;
  internalNotes?: string;
  cancelReason?: string;
  cancelledBy?: string;
  cancelledAtIso?: string;
  moveReason?: string;
  movedFromTableNumber?: string;
  depositAmount?: number;
  depositRequired?: number;
  depositPaid?: number;
  depositApplied?: boolean;
  depositPolicySnapshot?: ReservationPolicySnapshot;
  paymentStatus?: ReservationPaymentStatus;
  paymentReference?: string;
  paymentProvider?: 'payfast' | 'manual_staff' | 'deposit_waived';
  holdExpiresAtIso?: string;
  graceExtendedMinutes?: number;
  actualArrivedAtIso?: string;
  noShowMarkedBy?: string;
  noShowMarkedAtIso?: string;
  noShowDecision?: 'forfeited' | 'partial_refund' | 'full_refund' | 'waived' | 'pending_review';
  paymentTransactions?: ReservationPaymentTransaction[];
  refundAudit?: ReservationRefundRecord[];
  modificationHistory?: ReservationModificationEntry[];
  notificationLog?: ReservationNotificationRecord[];
  status: BookingStatus;
  createdAtIso: string;
  updatedAtIso?: string;
}

export interface BnbFolioCharge {
  id: string;
  description: string;
  amount: number;
  createdAtIso: string;
}

export interface BnbRoom {
  id: string;
  roomNumber: string;
  name: string;
  ratePerNight: number;
  capacity?: number;
  beds?: string;
  photoUrl?: string;
  status: 'Vacant' | 'Reserved' | 'Occupied' | 'Cleaning';
  guestName?: string;
  guestPhone?: string;
  guestCount?: number;
  checkInDate?: string;
  checkOutDate?: string;
  nights: number;
  depositPaid?: number;
  notes?: string;
  tipAmount?: number;
  tipType?: TipCategory;
  tipRecipient?: string;
  splitEntries?: SplitBillEntry[];
  folioCharges: BnbFolioCharge[];
  towelsFresh?: number;
  towelsUsed?: number;
  servicesRequested?: string[];
  housekeepingNotes?: string;
  lastCleanedIso?: string;
  cleanedBy?: string;
}

export interface CustomerFeedback {
  id: string;
  orderId: string;
  orderNumber: string;
  tableOrCustomer: string;
  staffId?: string;
  staffName: string;
  staffRole?: StaffRole;
  serviceRating: number;
  foodRating: number;
  comment: string;
  createdAtIso: string;
}

export type QrPaymentMode = 'pay_before' | 'pay_after' | 'hybrid_deposit';
export type QrDistributionMode = 'per_table' | 'single_qr';
export type QrRoundingRule = 'none' | 'nearest_0_50' | 'nearest_1' | 'nearest_5';

export interface QrMenuSettings {
  qrEnabled?: boolean;
  orderingMode?: 'order' | 'view_only';
  paymentMode: QrPaymentMode;
  distributionMode: QrDistributionMode;
  rememberLastOrder: boolean;
  depositAmount: number;
  areaPriceAdjustments?: Record<string, number>;
  tablePriceAdjustments?: Record<string, number>;
  priceRoundingRule?: QrRoundingRule;
  serviceChargePercent?: number;
  qrTokens?: Record<string, string>;
  revokedQrKeys?: string[];
}

export interface RememberedCustomerOrder {
  cell: string;
  customerName: string;
  tableNumber: string;
  items: OrderLineItem[];
  updatedAtIso: string;
}

export type SyncMode = 'usb_offline' | 'cloud_hybrid' | 'cloud_only';

export type UniversalDisplayType = 'customer_display' | 'tv_menu';

export type UniversalDisplayContentMode =
  | 'food_menu'
  | 'bar_menu'
  | 'specials'
  | 'all_scrolling'
  | 'welcome_logo';

export type DisplayScrollSpeed = 'slow' | 'medium' | 'fast';

export interface UniversalDisplayConfig {
  id: string;
  name: string;
  slug: string;
  type: UniversalDisplayType;
  contentMode: UniversalDisplayContentMode;
  scrollSpeed: DisplayScrollSpeed;
  pushMessage: string;
  pushMessageActive: boolean;
  enabled: boolean;
  activeStation?: string;
  updatedAtIso: string;
}

export interface MenuSpecial {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  productId?: string;
  price: number;
  originalPrice?: number;
  imageUrl?: string;
  imageKey?: string;
  category: string;
  active: boolean;
  createdAtIso: string;
}

export type CustomerDisplayStage = 'idle' | 'ordering' | 'paying' | 'thank_you';

export interface LiveTillBroadcastState {
  activeTargetSlug: string;
  customerDisplayEnabled: boolean;
  stage: CustomerDisplayStage;
  stationLabel: string;
  staffName: string;
  orderType: OrderType;
  tableOrCustomer: string;
  cart: CartItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  selectedTipPercent: number;
  selectedPaymentChoice: 'Card' | 'Cash';
  estimatedMinutes?: number;
  notes?: string;
  orderQuickChoices?: string[];
  roomServiceDetails?: RoomServiceDetails;
  lastCompletedOrder: PosOrder | null;
  updatedAtIso: string;
}

export interface UniversalDisplaySyncBundle {
  version: number;
  updatedAtIso: string;
  restaurantName: string;
  taxRate: number;
  products: Product[];
  categories: MenuCategory[];
  recipes: Recipe[];
  ingredients: Ingredient[];
  specials: MenuSpecial[];
  displays: UniversalDisplayConfig[];
  liveTill: LiveTillBroadcastState;
  maxTipPercent: number;
}

export type CashUpDepartment = 'cashier' | 'waiter' | 'barman' | 'rooms' | 'gate';

export interface CashUpAmounts {
  cash: number;
  card: number;
  eft: number;
  room: number;
  tips: number;
}

export interface CashUpSubmission {
  id: string;
  businessDate: string; // YYYY-MM-DD
  department: CashUpDepartment;
  staffName: string;
  staffRole: StaffRole;
  supervisorName: string;
  managerName: string;
  shiftLabel: string;
  shiftStartTime: string; // HH:MM
  shiftEndTime: string; // HH:MM
  expected: CashUpAmounts;
  counted: CashUpAmounts;
  differences: CashUpAmounts & { total: number };
  payouts: number;
  notes: string;
  status: 'Pending' | 'Cleared';
  submittedAtIso: string;
  clearedBy?: string;
  clearedAtIso?: string;
  syncStatus?: RecordSyncStatus;
}

export type RecordSyncStatus = 'Pending' | 'Synced';

export type DeviceRoleType = 'Server/Back Office' | 'POS Till' | 'Tablet Till';

export interface EndDayLockRecord {
  businessDate: string; // YYYY-MM-DD
  lockedBy: string;
  lockedAtIso: string;
  grandTotal: CashUpAmounts & { revenue: number };
}

export type DeviceMode =
  | 'unrestricted'
  | 'till'
  | 'waiter'
  | 'bar'
  | 'kitchen'
  | 'reception'
  | 'back_office';

export interface DeviceConfigRecord {
  deviceId: string;
  deviceName: string;
  mode: DeviceMode;
  lockedBy: string;
  lastStaffName?: string;
  updatedAtIso: string;
}

export interface ActiveSessionRecord {
  staffId: string;
  staffName: string;
  staffRole: StaffRole;
  sessionId: string;
  deviceId: string;
  deviceName: string;
  loginAtIso: string;
}

export type AuditActionType =
  | 'login'
  | 'logout'
  | 'session_replaced'
  | 'sale'
  | 'void'
  | 'discount'
  | 'cash_up'
  | 'stock'
  | 'override'
  | 'device';

export interface AuditLogEntry {
  id: string;
  actionType: AuditActionType;
  actorName: string;
  actorRole: string;
  approvedBy?: string;
  deviceId: string;
  deviceName: string;
  deviceMode: DeviceMode;
  summary: string;
  amount?: number;
  createdAtIso: string;
}

export interface OfflineQueueItem {
  id: string;
  collection:
    | 'orders'
    | 'tables'
    | 'rooms'
    | 'cashUps'
    | 'lockedDays'
    | 'devices'
    | 'sessions'
    | 'auditLogs'
    | 'ingredients'
    | 'grvs';
  docId: string;
  op: 'set' | 'update' | 'delete';
  dataJson: string;
  createdAtIso: string;
  attempts?: number;
}

export type LicensePlan = 'Trial' | 'Monthly' | 'Annual';

export type LicenseStatus = 'Active' | 'Grace' | 'Expired' | 'Suspended';

export type LicenseDeviceType = 'Back Office' | 'Till' | 'Bar' | 'Waiter Tablet';

export type LicenseModuleType = 'Restaurant' | 'Bar' | 'Rooms' | 'Stock' | 'Reports';

export interface LicenseRecord {
  businessName: string;
  licenseKey: string;
  plan: LicensePlan;
  startDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  suspended?: boolean;
  devicesAllowed: LicenseDeviceType[];
  modulesAllowed: LicenseModuleType[];
  activatedAtIso: string;
  updatedBy?: string;
}

export interface LicenseEvaluation {
  status: LicenseStatus;
  daysRemaining: number; // negative if past expiry
  graceDaysLeft: number; // 0..7 when in grace
  warningLevel: 'none' | '14d' | '7d' | '1d' | 'grace' | 'expired' | 'suspended';
  isBlocked: boolean; // true when Expired (>7 days past expiry) or Suspended
  isGrace: boolean;
  isWarning: boolean;
}

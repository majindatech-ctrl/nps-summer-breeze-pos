import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Printer, Star, X } from 'lucide-react';
import { CustomerFeedback, PosOrder, StaffMember } from '../types/pos';
import {
  formatOptionsLabel,
  formatRoomServiceSummary,
  hasRoomServiceDetails,
} from '../utils/orderPreferences';
import { formatRandComma } from '../utils/rand';
import {
  formatTipCategoryLabel,
  resolveOrderTipCategory,
} from '../utils/settlementUtils';

interface ReceiptModalProps {
  order: PosOrder | null;
  restaurantName?: string;
  staffList?: StaffMember[];
  onSubmitFeedback?: (fb: Omit<CustomerFeedback, 'id' | 'createdAtIso'>) => void;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  order,
  restaurantName = 'NPS SUMMERBREEZE',
  staffList = [],
  onSubmitFeedback,
  onClose,
}) => {
  const [serviceRating, setServiceRating] = useState(5);
  const [foodRating, setFoodRating] = useState(5);
  const [comment, setComment] = useState('');
  const [selectedStaffName, setSelectedStaffName] = useState('');
  const [submittedLocal, setSubmittedLocal] = useState(false);

  useEffect(() => {
    if (order) {
      setServiceRating(5);
      setFoodRating(5);
      setComment('');
      setSubmittedLocal(Boolean(order.feedbackSubmitted));
      setSelectedStaffName(
        order.waiterName || order.tipRecipient || order.cashierName || staffList[0]?.name || 'Staff'
      );
    }
  }, [order, staffList]);

  if (!order) return null;

  const formattedDate = new Date(order.createdAtIso).toLocaleString('en-ZA', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const changeDue =
    order.paymentMethod === 'Cash' && order.cashTendered !== undefined
      ? Math.max(0, order.cashTendered - order.total)
      : null;

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitFeedback) return;
    const matchedStaff = staffList.find(
      (s) => s.name.toLowerCase() === selectedStaffName.trim().toLowerCase()
    );
    onSubmitFeedback({
      orderId: order.id,
      orderNumber: order.orderNumber,
      tableOrCustomer: order.tableOrCustomer,
      staffId: matchedStaff?.id,
      staffName: matchedStaff?.name || selectedStaffName || order.cashierName || 'Staff',
      staffRole: matchedStaff?.role,
      serviceRating,
      foodRating,
      comment: comment.trim() || 'Rated at till receipt',
    });
    setSubmittedLocal(true);
  };

  const resolvedSyncStatus =
    order.syncStatus ?? (order.synced ? 'Synced' : 'Pending');

  const handleSaveReceiptFile = () => {
    const lines: string[] = [
      restaurantName,
      '7, 11th Avenue, Summerstrand, Gqeberha',
      '----------------------------------------',
      `Receipt #: ${order.orderNumber}`,
      `Unique ID: ${order.id}`,
      `Sync Status: ${resolvedSyncStatus}`,
      `Date: ${formattedDate}`,
      `Type: ${order.orderType} | ${order.tableOrCustomer}`,
      `Payment: ${order.paymentMethod} | Status: ${order.status}`,
      '----------------------------------------',
      ...order.items.map(
        (i) =>
          `${i.quantity}x ${i.name} - ${formatRandComma(i.price * i.quantity)}${
            i.optionsLabel ? ` (${i.optionsLabel})` : ''
          }`
      ),
      '----------------------------------------',
      `Subtotal: ${formatRandComma(order.subtotal)}`,
      ...(order.discount > 0
        ? [`Discount: -${formatRandComma(order.discount)}`]
        : []),
      `VAT Incl: ${formatRandComma(order.tax)}`,
      `TOTAL: ${formatRandComma(order.total)}`,
      ...(order.notes ? [`Notes: ${order.notes}`] : []),
      '----------------------------------------',
      'Thank you for dining with us!',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `receipt-${order.orderNumber}-${order.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#072A1F]/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-heading"
    >
      <div className="bg-white border-2 border-[#C9A227] rounded-2xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 bg-[#0B3D2E] border-b border-[#072A1F] flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#F5EEDD]">
            <CheckCircle2 className="w-5 h-5 text-[#C9A227] shrink-0" />
            <h2 id="receipt-heading" className="text-base font-bold text-[#F5EEDD]">
              Tax Invoice &amp; Receipt
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close receipt"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#F5EEDD]/80 hover:bg-[#072A1F]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div id="printable-receipt" className="p-5 overflow-y-auto space-y-4">
          <div className="text-center pb-4 border-b border-dashed border-[#D4C8AA]">
            <p className="font-serif-brand text-2xl font-bold tracking-wider text-[#C9A227]">
              NPS
            </p>
            <p className="text-xs font-bold tracking-[0.22em] text-[#0B3D2E] uppercase">
              {restaurantName === 'NPS SUMMERBREEZE' ? 'SUMMERBREEZE' : restaurantName}
            </p>
            <p className="text-[11px] text-[#4A5D54] mt-1">
              7, 11th Avenue, Summerstrand, Gqeberha
            </p>
            <p className="text-xs text-[#0B3D2E] font-semibold mt-2 tabular-nums">
              Order #{order.orderNumber} · {formattedDate}
            </p>
            <div className="mt-1 flex items-center justify-center flex-wrap gap-1.5 text-[10px]">
              <span className="font-mono px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#D4C8AA] text-[#4A5D54]">
                ID: {order.id}
              </span>
              <span
                className={`px-2 py-0.5 rounded font-bold border ${
                  resolvedSyncStatus === 'Synced'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-amber-50 border-amber-300 text-amber-800'
                }`}
              >
                Sync: {resolvedSyncStatus}
              </span>
            </div>
            <p className="text-xs font-semibold text-[#111A16] mt-0.5">
              {order.orderType} · {order.tableOrCustomer}
              {order.waiterName
                ? ` · Server ${order.waiterName}`
                : order.cashierName
                  ? ` · Cashier ${order.cashierName}`
                  : ''}
            </p>
            {order.deliveryAddress && (
              <p className="text-xs text-[#4A5D54] mt-1">
                {order.customerName ? `${order.customerName} · ` : ''}
                {order.customerPhone ? `${order.customerPhone} · ` : ''}
                {order.deliveryAddress}
              </p>
            )}
          </div>

          <div className="space-y-2.5">
            {order.items.map((item, idx) => {
              const itemOpt =
                item.optionsLabel || formatOptionsLabel(item.quickChoices, item.itemNote);
              return (
                <div
                  key={`${item.productId}-${item.name}-${idx}`}
                  className="flex items-start justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <div>
                      <span className="font-mono font-bold text-[#0B3D2E] mr-2 tabular-nums">
                        {item.quantity}x
                      </span>
                      <span className="text-[#111A16] font-medium">{item.name}</span>
                    </div>
                    {itemOpt && (
                      <p className="text-[11px] font-semibold text-[#9F7C17] pl-6 mt-0.5">
                        • {itemOpt}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-[#0B3D2E] font-bold tabular-nums shrink-0">
                    {formatRandComma(item.price * item.quantity)}
                  </span>
                </div>
              );
            })}
          </div>

          {(order.orderQuickChoices?.length ||
            hasRoomServiceDetails(order.roomServiceDetails) ||
            order.notes ||
            order.sentToKitchen ||
            order.sentToBar ||
            order.sentToRoomService ||
            order.estimatedMinutes ||
            order.etaMinutes) && (
            <div className="pt-2.5 border-t border-[#EFE8DA] space-y-1.5 text-xs text-[#4A5D54]">
              {(order.sentToKitchen || order.sentToBar || order.sentToRoomService) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {order.sentToKitchen && (
                    <span className="px-2 py-0.5 rounded bg-[#E7EFE9] text-[#15803D] text-[10px] font-bold">
                      Sent Kitchen ✓
                    </span>
                  )}
                  {order.sentToBar && (
                    <span className="px-2 py-0.5 rounded bg-[#E7EFE9] text-[#15803D] text-[10px] font-bold">
                      Sent Bar ✓
                    </span>
                  )}
                  {order.sentToRoomService && (
                    <span className="px-2 py-0.5 rounded bg-[#E7EFE9] text-[#15803D] text-[10px] font-bold">
                      Sent Room Service ✓
                    </span>
                  )}
                </div>
              )}
              {(order.estimatedMinutes || order.etaMinutes) && (
                <p className="font-bold text-[#0B3D2E]">
                  Est. Ready / Service Time: ~{order.estimatedMinutes ?? order.etaMinutes} mins
                </p>
              )}
              {order.orderQuickChoices && order.orderQuickChoices.length > 0 && (
                <p className="font-semibold text-[#0B3D2E]">
                  Preferences: {order.orderQuickChoices.join(' • ')}
                </p>
              )}
              {hasRoomServiceDetails(order.roomServiceDetails) && (
                <p className="font-semibold text-[#0B3D2E]">
                  Room Service: {formatRoomServiceSummary(order.roomServiceDetails)}
                </p>
              )}
              {order.notes && <p>Note: {order.notes}</p>}
            </div>
          )}

          <div className="pt-3 border-t border-dashed border-[#D4C8AA] space-y-1.5 text-sm">
            <div className="flex justify-between text-[#4A5D54]">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">
                {formatRandComma(order.subtotal)}
              </span>
            </div>
            {order.discount > 0 && (
              <div className="flex justify-between text-[#0B3D2E] font-medium">
                <span>Discount</span>
                <span className="font-mono tabular-nums">
                  -{formatRandComma(order.discount)}
                </span>
              </div>
            )}
            {(order.deliveryFee ?? 0) > 0 && (
              <div className="flex justify-between text-[#4A5D54]">
                <span>Delivery Fee</span>
                <span className="font-mono tabular-nums">
                  {formatRandComma(order.deliveryFee ?? 0)}
                </span>
              </div>
            )}
            {(order.depositDeducted ?? 0) > 0 && (
              <div className="flex justify-between text-[#9A3412] font-semibold">
                <span>Booking Deposit Credit</span>
                <span className="font-mono tabular-nums">
                  -{formatRandComma(order.depositDeducted ?? 0)}
                </span>
              </div>
            )}
            {(order.tipAmount ?? 0) > 0 && (
              <div className="flex justify-between text-[#0B3D2E] font-semibold">
                <span>
                  Tip ({formatTipCategoryLabel(resolveOrderTipCategory(order))} ·{' '}
                  {order.tipPercent ?? 0}%
                  {order.tipRecipient ? ` → ${order.tipRecipient}` : ''})
                </span>
                <span className="font-mono tabular-nums">
                  +{formatRandComma(order.tipAmount ?? 0)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-[#4A5D54]">
              <span>VAT Included (15%)</span>
              <span className="font-mono tabular-nums">
                {formatRandComma(order.tax)}
              </span>
            </div>
            <div className="pt-2 border-t border-[#D4C8AA] flex justify-between items-center">
              <span className="font-bold text-[#0B3D2E]">
                {order.isOpenTab ? 'Tab Bill Total' : 'Total Due / Paid'}
              </span>
              <span className="font-mono text-lg font-extrabold text-[#0B3D2E] tabular-nums">
                {formatRandComma(order.total)}
              </span>
            </div>
            {(order.depositPaid ?? 0) > 0 && (
              <div className="flex justify-between text-xs text-[#15803D] font-bold">
                <span>Deposit Paid</span>
                <span className="font-mono">{formatRandComma(order.depositPaid ?? 0)}</span>
              </div>
            )}
            {(order.balanceDue ?? 0) > 0 && (
              <div className="flex justify-between text-xs text-[#EA580C] font-bold">
                <span>Balance Still Owes</span>
                <span className="font-mono">{formatRandComma(order.balanceDue ?? 0)}</span>
              </div>
            )}
            <div className="flex justify-between text-xs text-[#4A5D54] pt-1">
              <span>Payment Method</span>
              <span className="font-bold text-[#0B3D2E]">
                {order.paymentMethod}
              </span>
            </div>

            {order.splitEntries && order.splitEntries.length > 0 && (
              <div className="mt-2 p-3 rounded-xl bg-[#F5EEDD] border border-[#C9A227] space-y-1 text-xs">
                <p className="font-bold text-[#0B3D2E]">Split Breakdown</p>
                {order.splitEntries.map((sp) => (
                  <div key={sp.id} className="flex justify-between">
                    <span>
                      {sp.label} ({sp.paid ? `Paid ${sp.method}` : 'Still Owes'})
                    </span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatRandComma(sp.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {order.paymentMethod === 'Split' && (
              <div className="mt-2 p-3 rounded-xl bg-[#F5EEDD] border border-[#C9A227] space-y-1 text-xs">
                <div className="flex justify-between text-[#0B3D2E]">
                  <span>Cash Portion</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRandComma(order.splitCashAmount ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between text-[#0B3D2E]">
                  <span>Card Portion</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRandComma(order.splitCardAmount ?? 0)}
                  </span>
                </div>
              </div>
            )}

            {order.paymentMethod === 'Cash' && (
              <div className="mt-2 p-3 rounded-xl bg-[#F5EEDD] border border-[#C9A227] space-y-1">
                {order.cashTendered !== undefined && (
                  <div className="flex justify-between text-xs text-[#0B3D2E]">
                    <span>Cash Tendered</span>
                    <span className="font-mono tabular-nums">
                      {formatRandComma(order.cashTendered)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center text-sm font-bold text-[#0B3D2E]">
                  <span>Change Due</span>
                  <span className="font-mono text-base text-[#9F7C17] tabular-nums">
                    {formatRandComma(changeDue ?? 0)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Customer Feedback Prompt (After Payment) */}
          {onSubmitFeedback && !submittedLocal && !order.feedbackSubmitted && (
            <form
              onSubmit={handleFeedbackSubmit}
              className="mt-3 p-3.5 rounded-xl bg-[#FAF4E6] border border-[#C9A227] space-y-2.5 text-xs print:hidden"
            >
              <p className="font-extrabold text-[#0B3D2E]">
                Customer Feedback (Links to Staff &amp; HR Reports)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="block font-bold text-[#0B3D2E] mb-1">Service (1–5★)</span>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setServiceRating(star)}
                        className="p-0.5"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            star <= serviceRating
                              ? 'fill-[#C9A227] text-[#C9A227]'
                              : 'text-[#D4C8AA]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block font-bold text-[#0B3D2E] mb-1">Food (1–5★)</span>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setFoodRating(star)}
                        className="p-0.5"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            star <= foodRating
                              ? 'fill-[#C9A227] text-[#C9A227]'
                              : 'text-[#D4C8AA]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {staffList.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#4A5D54]">Staff Served:</span>
                  <select
                    value={selectedStaffName}
                    onChange={(e) => setSelectedStaffName(e.target.value)}
                    className="flex-1 min-h-[30px] px-2 rounded-lg border border-[#D4C8AA] bg-white font-semibold text-[#0B3D2E]"
                  >
                    {staffList.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({s.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <input
                type="text"
                maxLength={200}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Guest compliment or complaint comment..."
                className="w-full min-h-[34px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white text-[#0B3D2E]"
              />
              <button
                type="submit"
                className="w-full min-h-[34px] rounded-lg bg-[#0B3D2E] text-[#C9A227] font-bold"
              >
                Save Customer Rating
              </button>
            </form>
          )}

          {(submittedLocal || order.feedbackSubmitted) && (
            <div className="p-2.5 rounded-xl bg-[#E7EFE9] border border-[#16A34A] text-xs font-bold text-[#0B3D2E] text-center print:hidden">
              ✓ Customer rating recorded to Reports &amp; HR Progress
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-[#D4C8AA] bg-[#F5EEDD] flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl border border-[#D4C8AA] bg-white hover:bg-[#FAF4E6] text-[#0B3D2E] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print Receipt
          </button>
          <button
            type="button"
            onClick={handleSaveReceiptFile}
            className="min-h-[44px] px-3 py-2.5 rounded-xl border border-[#C9A227] bg-[#FAF4E6] hover:bg-[#F5E6B3] text-[#0B3D2E] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Save
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
          >
            New Order
          </button>
        </div>
      </div>
    </div>
  );
};

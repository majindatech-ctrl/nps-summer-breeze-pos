import { QrMenuSettings, QrRoundingRule } from '../types/pos';

export const QR_ROUNDING_OPTIONS: Array<{ id: QrRoundingRule; label: string }> = [
  { id: 'none', label: 'Exact cents (no rounding)' },
  { id: 'nearest_0_50', label: 'Nearest R0.50' },
  { id: 'nearest_1', label: 'Nearest R1.00' },
  { id: 'nearest_5', label: 'Nearest R5.00' },
];

export function resolvePriceAdjustmentPercent(
  settings: QrMenuSettings,
  tableNumber?: string,
  areaName?: string
): { percent: number; source: 'table' | 'area' | 'default' } {
  const tableMap = settings.tablePriceAdjustments || {};
  const areaMap = settings.areaPriceAdjustments || {};

  if (tableNumber) {
    const exactKey = Object.keys(tableMap).find(
      (k) => k.trim().toLowerCase() === tableNumber.trim().toLowerCase()
    );
    if (exactKey !== undefined && Number.isFinite(tableMap[exactKey])) {
      return { percent: tableMap[exactKey], source: 'table' };
    }
  }

  if (areaName) {
    const areaKey = Object.keys(areaMap).find(
      (k) => k.trim().toLowerCase() === areaName.trim().toLowerCase()
    );
    if (areaKey !== undefined && Number.isFinite(areaMap[areaKey])) {
      return { percent: areaMap[areaKey], source: 'area' };
    }
  }

  return { percent: 0, source: 'default' };
}

export function applyPriceRounding(amount: number, rule: QrRoundingRule = 'none'): number {
  if (!Number.isFinite(amount)) return 0;
  if (rule === 'nearest_0_50') return Number((Math.round(amount * 2) / 2).toFixed(2));
  if (rule === 'nearest_1') return Math.round(amount);
  if (rule === 'nearest_5') return Math.round(amount / 5) * 5;
  return Number(amount.toFixed(2));
}

export function computeAdjustedPrice(
  basePrice: number,
  adjustmentPercent: number,
  roundingRule: QrRoundingRule = 'none'
): number {
  if (!Number.isFinite(basePrice)) return 0;
  if (!adjustmentPercent) return Number(basePrice.toFixed(2));
  const raw = basePrice * (1 + adjustmentPercent / 100);
  return Math.max(0, applyPriceRounding(raw, roundingRule));
}

export function formatPercentBadge(percent: number): string {
  if (!percent) return '0%';
  return percent > 0 ? `+${percent}%` : `${percent}%`;
}

export function generateQrToken(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildQrUrl(
  type: 'general' | 'table' | 'room',
  code: string,
  token?: string
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const params = new URLSearchParams({ view: 'qrmenu' });
  if (type === 'table' && code) params.set('table', code);
  if (type === 'room' && code) params.set('room', code);
  if (token) params.set('tok', token);
  return `${origin}?${params.toString()}`;
}

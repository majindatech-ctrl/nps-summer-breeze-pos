export function formatRandComma(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const fixed = Math.abs(safe).toFixed(2);
  const [whole, dec] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const sign = safe < 0 ? '-' : '';
  return `${sign}R ${grouped},${dec}`;
}

export function formatRandCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 1000) {
    return `R ${(safe / 1000).toFixed(1).replace('.', ',')}k`;
  }
  return `R ${Math.round(safe)}`;
}

/**
 * Computes inclusive South African VAT from a VAT-inclusive total.
 * e.g. at 15% VAT: VAT = total * (0.15 / 1.15)
 */
export function computeInclusiveVat(vatInclusiveAmount: number, vatRate = 0.15): number {
  if (vatRate <= 0 || vatInclusiveAmount <= 0) return 0;
  return Number(((vatInclusiveAmount * vatRate) / (1 + vatRate)).toFixed(2));
}

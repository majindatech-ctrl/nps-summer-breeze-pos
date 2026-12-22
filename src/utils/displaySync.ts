import {
  StaffRole,
  UniversalDisplaySyncBundle,
} from '../types/pos';
import { getCentralBearerToken } from './centralServerClient';

export const UNIVERSAL_DISPLAY_STORAGE_KEY = 'nps_summerbreeze_universal_display_bundle_v1';
export const UNIVERSAL_DISPLAY_CHANNEL = 'nps_summerbreeze_universal_display_channel_v1';
export const UNIVERSAL_DISPLAY_INTERACTION_KEY = 'nps_summerbreeze_display_interaction_v1';

export interface CustomerDisplayInteractionEvent {
  id: string;
  type: 'tip_payment' | 'feedback';
  displaySlug: string;
  tipPercent?: number;
  paymentChoice?: 'Card' | 'Cash';
  feedback?: {
    orderId: string;
    orderNumber: string;
    tableOrCustomer: string;
    staffId?: string;
    staffName: string;
    staffRole?: StaffRole;
    serviceRating: number;
    foodRating: number;
    comment: string;
  };
  createdAtIso: string;
}

export function normalizeDisplaySlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'display-1';
}

export function extractDisplaySlugFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const pathname = window.location.pathname || '';
    const match = pathname.match(/^\/display\/([^/?#]+)/i);
    if (match && match[1]) {
      return decodeURIComponent(match[1]).toLowerCase();
    }
    const params = new URLSearchParams(window.location.search);
    const qDisplay = params.get('display');
    if (qDisplay) {
      return qDisplay.toLowerCase() === 'customer' ? 'customer1' : qDisplay.toLowerCase();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildDisplayUrl(slug: string): string {
  const cleanSlug = normalizeDisplaySlug(slug);
  if (typeof window === 'undefined') return `/display/${cleanSlug}`;
  return `${window.location.origin}/display/${cleanSlug}`;
}

export function pushDisplayBundleLocal(bundle: UniversalDisplaySyncBundle): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UNIVERSAL_DISPLAY_STORAGE_KEY, JSON.stringify(bundle));
  } catch {
    // ignore storage quota overflow
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(UNIVERSAL_DISPLAY_CHANNEL);
      ch.postMessage({ kind: 'bundle', bundle });
      ch.close();
    } catch {
      // ignore broadcast errors
    }
  }
}

export async function pushDisplayBundleServer(
  bundle: UniversalDisplaySyncBundle
): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  try {
    const token = getCentralBearerToken();
    const res = await fetch('/api/displays/state', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(bundle),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function readDisplayBundleLocal(): UniversalDisplaySyncBundle | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(UNIVERSAL_DISPLAY_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UniversalDisplaySyncBundle;
  } catch {
    return null;
  }
}

export async function pushCustomerDisplayInteraction(
  interaction: Omit<CustomerDisplayInteractionEvent, 'id' | 'createdAtIso'>
): Promise<void> {
  const fullEvent: CustomerDisplayInteractionEvent = {
    ...interaction,
    id: `ci_${Date.now()}`,
    createdAtIso: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        UNIVERSAL_DISPLAY_INTERACTION_KEY,
        JSON.stringify(fullEvent)
      );
    } catch {
      // ignore
    }
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(UNIVERSAL_DISPLAY_CHANNEL);
        ch.postMessage({ kind: 'interaction', interaction: fullEvent });
        ch.close();
      } catch {
        // ignore
      }
    }
  }

  if (typeof fetch === 'function') {
    try {
      await fetch('/api/displays/customer-interaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullEvent),
      });
    } catch {
      // offline fallback already persisted locally
    }
  }
}

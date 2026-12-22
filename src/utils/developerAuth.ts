import { hashStaffPin } from './pinHash';
import { persistKeyEverywhere } from './offlineDb';

export const DEVELOPER_AUTH_KEY = 'nps_majinda_developer_auth_v3';
const LEGACY_DEVELOPER_AUTH_KEYS = [
  'nps_majinda_developer_auth_v1',
  'nps_majinda_developer_auth_v2',
];

export const DEFAULT_DEV_USERNAME = 'developer';
export const DEFAULT_DEV_INITIAL_SECRET = 'NPS@2026';
export const DEFAULT_DEV_INITIAL_PIN = '2026';
export const DEV_SESSION_TIMEOUT_MS = 2 * 60 * 1000; // 2 minutes

export interface DeveloperAuthRecord {
  username: string;
  secretHash: string;
  pinHash?: string;
  mustChangePassword: boolean;
  updatedAtIso: string;
}

function createDefaultDeveloperAuth(): DeveloperAuthRecord {
  return {
    username: DEFAULT_DEV_USERNAME,
    secretHash: hashStaffPin(DEFAULT_DEV_INITIAL_SECRET),
    pinHash: hashStaffPin(DEFAULT_DEV_INITIAL_PIN),
    mustChangePassword: true,
    updatedAtIso: new Date().toISOString(),
  };
}

export function readDeveloperAuth(): DeveloperAuthRecord {
  try {
    LEGACY_DEVELOPER_AUTH_KEYS.forEach((k) => localStorage.removeItem(k));
    const raw = localStorage.getItem(DEVELOPER_AUTH_KEY);
    if (!raw) {
      const initial = createDefaultDeveloperAuth();
      persistKeyEverywhere(DEVELOPER_AUTH_KEY, initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<DeveloperAuthRecord>;
    if (
      typeof parsed.username === 'string' &&
      parsed.username.trim() &&
      typeof parsed.secretHash === 'string' &&
      parsed.secretHash.trim()
    ) {
      return {
        username: parsed.username.trim(),
        secretHash: parsed.secretHash,
        pinHash: typeof parsed.pinHash === 'string' && parsed.pinHash.trim()
          ? parsed.pinHash
          : undefined,
        mustChangePassword: Boolean(parsed.mustChangePassword),
        updatedAtIso:
          typeof parsed.updatedAtIso === 'string'
            ? parsed.updatedAtIso
            : new Date().toISOString(),
      };
    }
  } catch {
    // ignore storage errors
  }
  return createDefaultDeveloperAuth();
}

export function verifyDeveloperCredentials(
  usernameInput: string,
  secretInput: string
): { ok: boolean; record: DeveloperAuthRecord } {
  const record = readDeveloperAuth();
  const cleanUser = usernameInput.trim().toLowerCase();
  const cleanSecret = secretInput.trim();
  const candidateHash = cleanSecret.length > 0 ? hashStaffPin(cleanSecret) : '';
  const matchesSecret =
    candidateHash.length > 0 &&
    (candidateHash === record.secretHash ||
      (Boolean(record.pinHash) && candidateHash === record.pinHash));
  const ok = cleanUser === record.username.trim().toLowerCase() && matchesSecret;
  return { ok, record };
}

export function updateDeveloperCredentials(params: {
  currentSecret: string;
  newUsername: string;
  newSecret: string;
  confirmSecret: string;
  newPin?: string;
  confirmPin?: string;
  requireDifferentUsername?: boolean;
  requirePin?: boolean;
}): { ok: boolean; message: string; record?: DeveloperAuthRecord } {
  const record = readDeveloperAuth();
  const cleanCurrent = params.currentSecret.trim();
  const currentHash = cleanCurrent.length > 0 ? hashStaffPin(cleanCurrent) : '';
  const validCurrent =
    currentHash.length > 0 &&
    (currentHash === record.secretHash ||
      (Boolean(record.pinHash) && currentHash === record.pinHash));

  if (!validCurrent) {
    return { ok: false, message: 'Current password or PIN is incorrect.' };
  }

  const cleanUsername = params.newUsername.trim();
  const cleanNew = params.newSecret.trim();
  const cleanConfirm = params.confirmSecret.trim();
  const cleanNewPin = (params.newPin ?? '').trim();
  const cleanConfirmPin = (params.confirmPin ?? '').trim();

  if (cleanUsername.length < 3) {
    return {
      ok: false,
      message: 'Username must be at least 3 characters long.',
    };
  }
  if (/\s/.test(cleanUsername)) {
    return {
      ok: false,
      message: 'Username cannot contain spaces.',
    };
  }
  if (
    params.requireDifferentUsername &&
    cleanUsername.toLowerCase() === DEFAULT_DEV_USERNAME.toLowerCase()
  ) {
    return {
      ok: false,
      message: 'Please choose a new username different from the temporary username.',
    };
  }
  if (cleanNew.length < 6) {
    return {
      ok: false,
      message: 'New password must be at least 6 characters long.',
    };
  }
  if (cleanNew !== cleanConfirm) {
    return { ok: false, message: 'New password confirmation does not match.' };
  }
  const newHash = hashStaffPin(cleanNew);
  if (
    newHash === record.secretHash ||
    (params.requireDifferentUsername && cleanNew === DEFAULT_DEV_INITIAL_SECRET)
  ) {
    return {
      ok: false,
      message: 'Please choose a new password different from the temporary/current password.',
    };
  }

  let nextPinHash = record.pinHash;
  if (params.requirePin || cleanNewPin.length > 0 || cleanConfirmPin.length > 0) {
    if (!/^\d{4,8}$/.test(cleanNewPin)) {
      return { ok: false, message: 'New PIN must be 4 to 8 digits.' };
    }
    if (cleanNewPin !== cleanConfirmPin) {
      return { ok: false, message: 'New PIN confirmation does not match.' };
    }
    const candidatePinHash = hashStaffPin(cleanNewPin);
    if (
      candidatePinHash === record.pinHash ||
      (params.requireDifferentUsername && cleanNewPin === DEFAULT_DEV_INITIAL_PIN)
    ) {
      return {
        ok: false,
        message: 'Please choose a new PIN different from the temporary PIN.',
      };
    }
    nextPinHash = candidatePinHash;
  }

  const next: DeveloperAuthRecord = {
    username: cleanUsername,
    secretHash: newHash,
    ...(nextPinHash ? { pinHash: nextPinHash } : {}),
    mustChangePassword: false,
    updatedAtIso: new Date().toISOString(),
  };
  persistKeyEverywhere(DEVELOPER_AUTH_KEY, next);
  try {
    LEGACY_DEVELOPER_AUTH_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
  return {
    ok: true,
    message: 'Developer login details updated successfully.',
    record: next,
  };
}

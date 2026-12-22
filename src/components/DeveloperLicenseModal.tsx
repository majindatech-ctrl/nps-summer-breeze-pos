import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  Shield,
  X,
} from 'lucide-react';
import {
  LicenseDeviceType,
  LicenseModuleType,
  LicensePlan,
  LicenseRecord,
} from '../types/pos';
import {
  addDaysToDateString,
  ALL_LICENSE_DEVICES,
  ALL_LICENSE_MODULES,
  computeLicenseEvaluation,
  generateLicenseKey,
  getBuiltInPrototypeKeys,
  getStatusBadgeStyle,
  toDateInputString,
  verifyDeveloperPasscode,
} from '../utils/licenseManager';
import {
  DEFAULT_SPLASH_DURATION_SECONDS,
  SPLASH_DURATION_OPTIONS,
  SplashDurationSeconds,
} from '../utils/systemSettings';

interface DeveloperLicenseModalProps {
  license: LicenseRecord;
  registry: LicenseRecord[];
  onSaveLicense: (next: LicenseRecord) => void;
  onAddRegistryKey: (entry: LicenseRecord) => void;
  onClose: () => void;
  splashDurationSeconds?: SplashDurationSeconds;
  onChangeSplashDuration?: (seconds: SplashDurationSeconds) => void;
}

export const DeveloperLicenseModal: React.FC<DeveloperLicenseModalProps> = ({
  license,
  registry,
  onSaveLicense,
  onAddRegistryKey,
  onClose,
  splashDurationSeconds = DEFAULT_SPLASH_DURATION_SECONDS,
  onChangeSplashDuration,
}) => {
  const [unlocked, setUnlocked] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [passError, setPassError] = useState('');
  const [tab, setTab] = useState<'controls' | 'generator'>('controls');

  const [businessName, setBusinessName] = useState(license.businessName);
  const [plan, setPlan] = useState<LicensePlan>(license.plan);
  const [startDate, setStartDate] = useState(license.startDate);
  const [expiryDate, setExpiryDate] = useState(license.expiryDate);
  const [devices, setDevices] = useState<LicenseDeviceType[]>(license.devicesAllowed);
  const [modules, setModules] = useState<LicenseModuleType[]>(license.modulesAllowed);
  const [msg, setMsg] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const evaluation = computeLicenseEvaluation(license);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyDeveloperPasscode(passcode)) {
      setUnlocked(true);
      setPassError('');
      setPasscode('');
    } else {
      setPassError('Incorrect developer passcode.');
    }
  };

  const toggleDevice = (dev: LicenseDeviceType) => {
    setDevices((prev) =>
      prev.includes(dev)
        ? prev.length > 1
          ? prev.filter((d) => d !== dev)
          : prev
        : [...prev, dev]
    );
  };

  const toggleModule = (mod: LicenseModuleType) => {
    setModules((prev) =>
      prev.includes(mod)
        ? prev.length > 1
          ? prev.filter((m) => m !== mod)
          : prev
        : [...prev, mod]
    );
  };

  const flashMsg = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg(''), 3500);
  };

  const handleApplyEdit = () => {
    const next: LicenseRecord = {
      ...license,
      businessName: businessName.trim() || license.businessName,
      plan,
      startDate,
      expiryDate,
      devicesAllowed: devices,
      modulesAllowed: modules,
      updatedBy: 'Developer Console',
    };
    onSaveLicense(next);
    flashMsg(`License updated (Expiry: ${expiryDate}).`);
  };

  const handleExtendDays = (days: number) => {
    const base = expiryDate > toDateInputString() ? expiryDate : toDateInputString();
    const nextExpiry = addDaysToDateString(base, days);
    setExpiryDate(nextExpiry);
    const next: LicenseRecord = {
      ...license,
      expiryDate: nextExpiry,
      suspended: false,
      updatedBy: 'Developer Console',
    };
    onSaveLicense(next);
    flashMsg(`Extended by +${days} days (new expiry: ${nextExpiry}).`);
  };

  const handleToggleSuspend = () => {
    const nextSuspended = !license.suspended;
    onSaveLicense({
      ...license,
      suspended: nextSuspended,
      updatedBy: 'Developer Console',
    });
    flashMsg(nextSuspended ? 'License suspended.' : 'License reactivated.');
  };

  const applyPreset = (
    offsetDaysFromToday: number,
    suspended = false,
    label = ''
  ) => {
    const today = toDateInputString();
    const nextExpiry = addDaysToDateString(today, offsetDaysFromToday);
    setExpiryDate(nextExpiry);
    onSaveLicense({
      ...license,
      expiryDate: nextExpiry,
      suspended,
      updatedBy: 'Developer Test Preset',
    });
    flashMsg(`Preset applied: ${label} (Expiry: ${nextExpiry}).`);
  };

  const handleGenerateKey = () => {
    const key = generateLicenseKey(plan, expiryDate);
    const record: LicenseRecord = {
      businessName: businessName.trim() || 'NPS SUMMERBREEZE',
      licenseKey: key,
      plan,
      startDate,
      expiryDate,
      suspended: false,
      devicesAllowed: devices,
      modulesAllowed: modules,
      activatedAtIso: new Date().toISOString(),
      updatedBy: 'Developer Key Generator',
    };
    onAddRegistryKey(record);
    flashMsg(`Generated key: ${key}`);
  };

  const copyKey = (key: string) => {
    try {
      void navigator.clipboard.writeText(key);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const allKeys = [...registry];
  getBuiltInPrototypeKeys().forEach((b) => {
    if (!allKeys.some((k) => k.licenseKey.toUpperCase() === b.licenseKey.toUpperCase())) {
      allKeys.push(b);
    }
  });

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#072A1F]/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Developer License Console"
    >
      <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col">
        <div className="px-5 py-3.5 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#C9A227]" />
            <h2 className="text-sm font-bold text-[#C9A227]">
              Developer License Console (Protected)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Developer License Console"
            className="p-1 text-[#F5EEDD]/80 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!unlocked ? (
          <form onSubmit={handleUnlock} className="p-6 space-y-4 text-[#0B3D2E]">
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white border border-[#D4C8AA]">
              <Lock className="w-5 h-5 text-[#9A7412] shrink-0 mt-0.5" />
              <p className="text-xs text-[#4A5D54] leading-relaxed">
                This console is separated from client Admin access. Enter the developer passcode to create, extend, suspend, or issue prototype license keys.
              </p>
            </div>
            <div>
              <label
                htmlFor="dev-license-passcode"
                className="block text-xs font-bold mb-1"
              >
                Developer Passcode
              </label>
              <input
                id="dev-license-passcode"
                type="password"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  setPassError('');
                }}
                placeholder="Enter developer passcode"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-white text-sm font-mono font-bold focus:outline-none focus:border-[#0B3D2E]"
              />
            </div>
            {passError && (
              <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {passError}
              </p>
            )}
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold"
            >
              Unlock Developer Console
            </button>
          </form>
        ) : (
          <div className="flex flex-col min-h-0 flex-1">
            <div className="px-4 pt-3 pb-2 bg-[#E7DEC7] border-b border-[#D4C8AA] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab('controls')}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold ${
                    tab === 'controls'
                      ? 'bg-[#0B3D2E] text-[#C9A227]'
                      : 'text-[#0B3D2E] hover:bg-white/60'
                  }`}
                >
                  License Controls
                </button>
                <button
                  type="button"
                  onClick={() => setTab('generator')}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold ${
                    tab === 'generator'
                      ? 'bg-[#0B3D2E] text-[#C9A227]'
                      : 'text-[#0B3D2E] hover:bg-white/60'
                  }`}
                >
                  Keys &amp; Generator
                </button>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded border text-[10px] font-extrabold uppercase ${getStatusBadgeStyle(
                  evaluation.status
                )}`}
              >
                {evaluation.status}
              </span>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs text-[#0B3D2E]">
              {msg && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{msg}</span>
                </div>
              )}

              {tab === 'controls' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">Business Name</label>
                      <input
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Plan</label>
                      <select
                        value={plan}
                        onChange={(e) => setPlan(e.target.value as LicensePlan)}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-semibold"
                      >
                        <option value="Trial">Trial</option>
                        <option value="Monthly">Monthly</option>
                        <option value="Annual">Annual</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Start Date</label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Expiry Date</label>
                      <input
                        type="date"
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#D4C8AA] font-mono font-semibold"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="font-bold">Devices Allowed</p>
                    <div className="flex flex-wrap gap-2">
                      {ALL_LICENSE_DEVICES.map((d) => (
                        <label
                          key={d}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#D4C8AA] font-semibold cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={devices.includes(d)}
                            onChange={() => toggleDevice(d)}
                          />
                          {d}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="font-bold">Modules Allowed</p>
                    <div className="flex flex-wrap gap-2">
                      {ALL_LICENSE_MODULES.map((m) => (
                        <label
                          key={m}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#D4C8AA] font-semibold cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={modules.includes(m)}
                            onChange={() => toggleModule(m)}
                          />
                          {m}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleApplyEdit}
                      className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold"
                    >
                      Save License Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExtendDays(30)}
                      className="min-h-[38px] px-3 rounded-xl bg-white border border-[#0B3D2E]/40 font-bold"
                    >
                      Extend +30d
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExtendDays(365)}
                      className="min-h-[38px] px-3 rounded-xl bg-white border border-[#0B3D2E]/40 font-bold"
                    >
                      Extend +1 Yr
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleSuspend}
                      className={`min-h-[38px] px-3 rounded-xl font-bold inline-flex items-center gap-1 ${
                        license.suspended
                          ? 'bg-emerald-700 text-white'
                          : 'bg-red-700 text-white'
                      }`}
                    >
                      {license.suspended ? (
                        <>
                          <PlayCircle className="w-3.5 h-3.5" /> Reactivate
                        </>
                      ) : (
                        <>
                          <PauseCircle className="w-3.5 h-3.5" /> Suspend
                        </>
                      )}
                    </button>
                  </div>

                  {onChangeSplashDuration && (
                    <div className="pt-3 border-t border-[#D4C8AA] space-y-2">
                      <p className="font-bold text-[#6B6352] uppercase text-[10px]">
                        MAJINDA TECH Splash Duration
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {SPLASH_DURATION_OPTIONS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => {
                              onChangeSplashDuration(sec);
                              flashMsg(`Splash screen duration set to ${sec} seconds.`);
                            }}
                            className={`min-h-[34px] px-3 rounded-lg border font-bold ${
                              splashDurationSeconds === sec
                                ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                                : 'bg-white border-[#D4C8AA] text-[#0B3D2E]'
                            }`}
                          >
                            {sec} seconds{sec === 10 ? ' (Default)' : ''}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-3 border-t border-[#D4C8AA] space-y-2">
                    <p className="font-bold text-[#6B6352] uppercase text-[10px]">
                      Quick Prototype Test States
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyPreset(30, false, 'Active (30 days left)')}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold"
                      >
                        Active (30d)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset(14, false, 'Warning 14 days')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAF4E6] border border-[#C9A227] text-[#0B3D2E] font-bold"
                      >
                        Warn 14d
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset(7, false, 'Warning 7 days')}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-400 text-amber-900 font-bold"
                      >
                        Warn 7d
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset(1, false, 'Warning 1 day')}
                        className="px-2.5 py-1.5 rounded-lg bg-orange-50 border border-orange-400 text-orange-900 font-bold"
                      >
                        Warn 1d
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset(-3, false, 'Grace (3 days past expiry)')}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-100 border border-amber-500 text-amber-950 font-bold"
                      >
                        Grace (-3d)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset(-10, false, 'Expired (10 days past expiry)')}
                        className="px-2.5 py-1.5 rounded-lg bg-red-100 border border-red-400 text-red-900 font-bold"
                      >
                        Expired (-10d)
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-white border border-[#D4C8AA] space-y-2">
                    <p className="font-bold">Issue New Key (uses current Plan/Dates/Devices/Modules)</p>
                    <button
                      type="button"
                      onClick={handleGenerateKey}
                      className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Generate New License Key
                    </button>
                  </div>

                  <div className="space-y-2">
                    <p className="font-bold uppercase text-[10px] text-[#6B6352]">
                      Issued &amp; Prototype Test Keys
                    </p>
                    <div className="space-y-2">
                      {allKeys.map((k) => {
                        const ev = computeLicenseEvaluation(k);
                        return (
                          <div
                            key={k.licenseKey}
                            className="p-3 rounded-xl bg-white border border-[#D4C8AA] flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-mono font-extrabold text-xs break-all">
                                <KeyRound className="w-3.5 h-3.5 inline mr-1 text-[#9A7412]" />
                                {k.licenseKey}
                              </p>
                              <p className="text-[11px] text-[#4A5D54] mt-0.5">
                                {k.plan} · Exp: {k.expiryDate} ·{' '}
                                <span className="font-bold">{ev.status}</span>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyKey(k.licenseKey)}
                              className="min-h-[32px] px-2.5 rounded-lg border border-[#D4C8AA] hover:bg-[#FAF4E6] font-bold inline-flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" />
                              {copiedKey === k.licenseKey ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

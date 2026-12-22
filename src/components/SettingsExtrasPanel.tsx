import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Globe,
  HardDrive,
  Mail,
  Phone,
  Play,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  AUTO_LOCK_DEVICES,
  AUTO_LOCK_PRESETS,
  AutoLockDeviceKey,
  AutoLockSettings,
  formatAutoLockDuration,
  SPLASH_DURATION_OPTIONS,
  SplashDurationSeconds,
  SupportDetails,
} from '../utils/systemSettings';

interface SettingsBackupPanelProps {
  orderCount: number;
  productCount: number;
  roomCount: number;
  onExportBackup: () => void;
  onOpenReports: () => void;
}

export const SettingsBackupPanel: React.FC<SettingsBackupPanelProps> = ({
  orderCount,
  productCount,
  roomCount,
  onExportBackup,
  onOpenReports,
}) => {
  const [exportedMsg, setExportedMsg] = useState('');

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5 text-[#0B3D2E]">
      <section className="bg-white rounded-2xl border border-[#D4C8AA] p-5 shadow-xs space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">Backup &amp; Export</h2>
            <p className="text-xs text-[#4A5D54] mt-0.5">
              Download a full offline JSON backup of your store data or open Reports to export CSV / printable summaries.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
            <p className="text-[10px] font-bold uppercase text-[#6B6352]">Orders Saved</p>
            <p className="text-lg font-mono font-extrabold mt-0.5">{orderCount}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
            <p className="text-[10px] font-bold uppercase text-[#6B6352]">Menu Products</p>
            <p className="text-lg font-mono font-extrabold mt-0.5">{productCount}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
            <p className="text-[10px] font-bold uppercase text-[#6B6352]">BNB Rooms</p>
            <p className="text-lg font-mono font-extrabold mt-0.5">{roomCount}</p>
          </div>
        </div>

        {exportedMsg && (
          <p className="text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-xl px-3 py-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {exportedMsg}
          </p>
        )}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => {
              onExportBackup();
              setExportedMsg('Full store backup file downloaded.');
              window.setTimeout(() => setExportedMsg(''), 3500);
            }}
            className="min-h-[42px] px-4 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Download Full Backup (JSON)
          </button>
          <button
            type="button"
            onClick={onOpenReports}
            className="min-h-[42px] px-4 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] hover:bg-[#FAF4E6] text-xs font-bold"
          >
            Open Reports for CSV / Print
          </button>
        </div>
      </section>
    </div>
  );
};

interface SettingsSupportPanelProps {
  supportDetails: SupportDetails;
  onSave?: (next: SupportDetails) => void;
  readOnly?: boolean;
}

export const SettingsSupportPanel: React.FC<SettingsSupportPanelProps> = ({
  supportDetails,
  onSave,
  readOnly = false,
}) => {
  const [companyName, setCompanyName] = useState(supportDetails.companyName);
  const [phone, setPhone] = useState(supportDetails.phone);
  const [email, setEmail] = useState(supportDetails.email);
  const [website, setWebsite] = useState(supportDetails.website);
  const [saved, setSaved] = useState(false);

  if (readOnly) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5 text-[#0B3D2E]">
        <section className="bg-white rounded-2xl border border-[#D4C8AA] p-5 shadow-xs space-y-4">
          <div>
            <h2 className="text-base font-bold">Support Details</h2>
            <p className="text-xs text-[#4A5D54] mt-0.5">
              Read-only software provider contact details. Managed by your software provider.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="p-3.5 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
              <p className="text-[10px] font-bold uppercase text-[#6B6352]">Provider</p>
              <p className="text-sm font-extrabold mt-0.5">{supportDetails.companyName}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
              <p className="text-[10px] font-bold uppercase text-[#6B6352] inline-flex items-center gap-1">
                <Phone className="w-3 h-3" /> Support Phone / WhatsApp
              </p>
              <p className="text-sm font-mono font-bold mt-0.5">{supportDetails.phone || '—'}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
              <p className="text-[10px] font-bold uppercase text-[#6B6352] inline-flex items-center gap-1">
                <Mail className="w-3 h-3" /> Support Email
              </p>
              <p className="text-sm font-semibold mt-0.5 break-all">{supportDetails.email || '—'}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
              <p className="text-[10px] font-bold uppercase text-[#6B6352] inline-flex items-center gap-1">
                <Globe className="w-3 h-3" /> Website
              </p>
              <p className="text-sm font-semibold mt-0.5 break-all">{supportDetails.website || '—'}</p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave?.({
      companyName: companyName.trim() || 'Majinda Tech',
      phone: phone.trim(),
      email: email.trim(),
      website: website.trim(),
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5 text-[#0B3D2E]">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#D4C8AA] p-5 shadow-xs space-y-4"
      >
        <div>
          <h2 className="text-base font-bold">Support Details</h2>
          <p className="text-xs text-[#4A5D54] mt-0.5">
            These details appear automatically on the Login screen footer and the License screen.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          <div>
            <label htmlFor="sup-company" className="block font-bold mb-1">
              Provider Name
            </label>
            <input
              id="sup-company"
              type="text"
              maxLength={60}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] text-sm font-semibold focus:outline-none focus:border-[#0B3D2E]"
            />
          </div>

          <div>
            <label htmlFor="sup-phone" className="block font-bold mb-1">
              <Phone className="w-3.5 h-3.5 inline mr-1" />
              Support Phone / WhatsApp
            </label>
            <input
              id="sup-phone"
              type="text"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+27 61 887 2496"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] text-sm font-mono font-semibold focus:outline-none focus:border-[#0B3D2E]"
            />
          </div>

          <div>
            <label htmlFor="sup-email" className="block font-bold mb-1">
              <Mail className="w-3.5 h-3.5 inline mr-1" />
              Support Email
            </label>
            <input
              id="sup-email"
              type="email"
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="support@majindatech.co.za"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] text-sm font-semibold focus:outline-none focus:border-[#0B3D2E]"
            />
          </div>

          <div>
            <label htmlFor="sup-website" className="block font-bold mb-1">
              <Globe className="w-3.5 h-3.5 inline mr-1" />
              Website
            </label>
            <input
              id="sup-website"
              type="text"
              maxLength={160}
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://majindatech.co.za"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] text-sm font-semibold focus:outline-none focus:border-[#0B3D2E]"
            />
          </div>
        </div>

        {saved && (
          <p className="text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-xl px-3 py-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Support details saved and updated on Login &amp; License screens.
          </p>
        )}

        <button
          type="submit"
          className="min-h-[42px] px-5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold inline-flex items-center gap-1.5"
        >
          <Save className="w-4 h-4" />
          Save Support Details
        </button>
      </form>
    </div>
  );
};

interface SettingsAutoLockPanelProps {
  autoLockSettings: AutoLockSettings;
  currentDeviceKey: AutoLockDeviceKey | null;
  onSave: (next: AutoLockSettings) => void;
}

export const SettingsAutoLockPanel: React.FC<SettingsAutoLockPanelProps> = ({
  autoLockSettings,
  currentDeviceKey,
  onSave,
}) => {
  const [draft, setDraft] = useState<AutoLockSettings>({ ...autoLockSettings });
  const [saved, setSaved] = useState(false);

  const updateKey = (key: AutoLockDeviceKey, seconds: number) => {
    const safe = Number.isFinite(seconds)
      ? Math.max(0, Math.min(86400, Math.floor(seconds)))
      : 0;
    const next = { ...draft, [key]: safe };
    setDraft(next);
    onSave(next);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5 text-[#0B3D2E]">
      <section className="bg-white rounded-2xl border border-[#D4C8AA] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">Auto-Lock Per Device (Admin Only)</h2>
              <p className="text-xs text-[#4A5D54] mt-0.5">
                Default is <strong>Off</strong>. When enabled, any idle device locks to the PIN screen without losing open tables, orders, carts, or payments. Any tap, mouse move, or key press resets the timer.
              </p>
            </div>
          </div>
          {saved && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Saved
            </span>
          )}
        </div>

        <div className="space-y-3">
          {AUTO_LOCK_DEVICES.map((dev) => {
            const currentVal = draft[dev.key];
            const isThisDevice = currentDeviceKey === dev.key;
            const isPreset = AUTO_LOCK_PRESETS.some((p) => p.seconds === currentVal);
            return (
              <div
                key={dev.key}
                className={`p-4 rounded-xl border space-y-2.5 ${
                  isThisDevice
                    ? 'bg-[#FAF4E6] border-[#C9A227]'
                    : 'bg-[#FAF8F2] border-[#E2D9C5]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold inline-flex items-center gap-2">
                      <span>{dev.label}</span>
                      {isThisDevice && (
                        <span className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold">
                          This Device
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-[#4A5D54]">{dev.description}</p>
                  </div>
                  <span className="font-mono text-xs font-extrabold text-[#0B3D2E] px-2.5 py-1 rounded-lg bg-white border border-[#D4C8AA]">
                    {formatAutoLockDuration(currentVal)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {AUTO_LOCK_PRESETS.map((preset) => (
                    <button
                      key={preset.seconds}
                      type="button"
                      onClick={() => updateKey(dev.key, preset.seconds)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                        currentVal === preset.seconds
                          ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                          : 'bg-white border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}

                  <div className="inline-flex items-center gap-1.5 ml-1">
                    <label
                      htmlFor={`custom-lock-${dev.key}`}
                      className="text-[11px] font-bold text-[#6B6352]"
                    >
                      Custom (sec):
                    </label>
                    <input
                      id={`custom-lock-${dev.key}`}
                      type="number"
                      min={0}
                      max={86400}
                      value={isPreset && currentVal === 0 ? '' : currentVal}
                      placeholder="e.g. 45"
                      onChange={(e) => {
                        const raw = e.target.value;
                        updateKey(dev.key, raw === '' ? 0 : Number(raw));
                      }}
                      className="w-20 min-h-[34px] px-2 rounded-lg bg-white border border-[#D4C8AA] font-mono text-xs font-bold focus:outline-none focus:border-[#0B3D2E]"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

interface SettingsSplashPanelProps {
  durationSeconds: SplashDurationSeconds;
  onSave: (seconds: SplashDurationSeconds) => void;
  onPreview: () => void;
}

export const SettingsSplashPanel: React.FC<SettingsSplashPanelProps> = ({
  durationSeconds,
  onSave,
  onPreview,
}) => {
  const [saved, setSaved] = useState(false);

  const handleSelect = (seconds: SplashDurationSeconds) => {
    onSave(seconds);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5 text-[#0B3D2E]">
      <section className="bg-white rounded-2xl border border-[#D4C8AA] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">MAJINDA TECH Splash Screen</h2>
              <p className="text-xs text-[#4A5D54] mt-0.5">
                Plays automatically on software open, after every user PIN/login (all roles), and after auto-lock PIN unlock. Staff cannot skip the splash screen.
              </p>
            </div>
          </div>
          {saved && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Saved
            </span>
          )}
        </div>

        <div className="p-4 rounded-xl bg-[#FAF8F2] border border-[#E2D9C5] space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-[#6B6352]">
            Splash Duration (Admin / Developer Only)
          </p>
          <div className="flex flex-wrap gap-2.5">
            {SPLASH_DURATION_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => handleSelect(sec)}
                className={`min-h-[44px] px-5 py-2 rounded-xl border-2 text-sm font-extrabold transition-colors ${
                  durationSeconds === sec
                    ? 'bg-[#0B3D2E] border-[#0B3D2E] text-[#C9A227]'
                    : 'bg-white border-[#D4C8AA] text-[#0B3D2E] hover:border-[#C9A227]'
                }`}
              >
                {sec} seconds{sec === 10 ? ' (Default)' : ''}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#4A5D54]">
            Animation plays in slow readable stages: Logo fade &amp; blue glow → <strong>MAJINDA TECH</strong> → <em>&ldquo;Intelligent Systems. Seamless Integration.&rdquo;</em> → Loading bar → Interface.
          </p>
        </div>

        <button
          type="button"
          onClick={onPreview}
          className="min-h-[42px] px-4 rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-[#0B3D2E] text-xs font-extrabold inline-flex items-center gap-1.5"
        >
          <Play className="w-4 h-4" />
          Preview {durationSeconds}-Second Splash
        </button>
      </section>
    </div>
  );
};


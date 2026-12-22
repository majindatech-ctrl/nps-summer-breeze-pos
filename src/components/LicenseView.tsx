import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MonitorSmartphone,
  Phone,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { LicenseEvaluation, LicenseRecord } from '../types/pos';
import {
  ALL_LICENSE_DEVICES,
  ALL_LICENSE_MODULES,
  getStatusBadgeStyle,
  GRACE_PERIOD_DAYS,
} from '../utils/licenseManager';
import {
  DEFAULT_SUPPORT_DETAILS,
  normalizeSafeUrl,
  SupportDetails,
} from '../utils/systemSettings';

interface LicenseViewProps {
  license: LicenseRecord;
  evaluation: LicenseEvaluation;
  staffName: string;
  onActivateKey: (rawKey: string, activatedBy: string) => { ok: boolean; message: string };
  supportDetails?: SupportDetails;
}

export const LicenseView: React.FC<LicenseViewProps> = ({
  license,
  evaluation,
  staffName,
  onActivateKey,
  supportDetails,
}) => {
  const support = supportDetails ?? DEFAULT_SUPPORT_DETAILS;
  const safeWebsiteUrl = normalizeSafeUrl(support.website);
  const [keyInput, setKeyInput] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onActivateKey(keyInput, staffName);
    setFeedback(res);
    if (res.ok) setKeyInput('');
  };

  const handleCopyKey = () => {
    try {
      void navigator.clipboard.writeText(license.licenseKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const statusHeadline =
    evaluation.status === 'Active'
      ? `${evaluation.daysRemaining} day${evaluation.daysRemaining === 1 ? '' : 's'} remaining`
      : evaluation.status === 'Grace'
        ? `Grace period: ${evaluation.graceDaysLeft} day${evaluation.graceDaysLeft === 1 ? '' : 's'} left before shift lock`
        : evaluation.status === 'Suspended'
          ? 'License suspended — renewal required'
          : `Expired ${Math.abs(evaluation.daysRemaining)} day${Math.abs(evaluation.daysRemaining) === 1 ? '' : 's'} ago`;

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5 text-[#0B3D2E]">
      {/* Header Banner */}
      <div className="bg-[#0B3D2E] text-[#F5EEDD] rounded-2xl border-2 border-[#C9A227]/70 p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#C9A227] text-[#0B3D2E] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#C9A227]">
              Software License
            </h1>
            <p className="text-xs text-[#F5EEDD]/85 mt-0.5">
              Admin &amp; Manager view · {license.businessName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`px-3 py-1 rounded-lg border text-xs font-extrabold uppercase tracking-wide ${getStatusBadgeStyle(
              evaluation.status
            )}`}
          >
            {evaluation.status}
          </span>
          <span className="px-3 py-1 rounded-lg bg-white/10 border border-[#C9A227]/40 text-xs font-mono font-bold text-[#F5EEDD]">
            {license.plan} Plan
          </span>
        </div>
      </div>

      {/* Warning / Lock Notice */}
      {evaluation.isWarning && (
        <div
          className={`rounded-2xl border-2 p-4 flex items-start gap-3 text-xs sm:text-sm font-semibold ${
            evaluation.isBlocked
              ? 'bg-red-50 border-red-400 text-red-900'
              : evaluation.isGrace
                ? 'bg-amber-50 border-amber-400 text-amber-950'
                : 'bg-[#FAF4E6] border-[#C9A227] text-[#0B3D2E]'
          }`}
        >
          <AlertTriangle
            className={`w-5 h-5 shrink-0 mt-0.5 ${
              evaluation.isBlocked
                ? 'text-red-700'
                : evaluation.isGrace
                  ? 'text-amber-700'
                  : 'text-[#9A7412]'
            }`}
          />
          <div className="space-y-1">
            <p className="font-bold">{statusHeadline}</p>
            {evaluation.isBlocked ? (
              <p className="text-xs font-medium">
                New shifts and sales are locked. Back Office Reports remain available to view and export.{' '}
                <strong>All your store data, orders, rooms, and stock are safely preserved and never deleted.</strong>{' '}
                Enter a valid renewal key below to reactivate immediately.
              </p>
            ) : evaluation.isGrace ? (
              <p className="text-xs font-medium">
                Your license expired on <strong>{license.expiryDate}</strong>. You are in the{' '}
                <strong>{GRACE_PERIOD_DAYS}-day grace period</strong> — the system continues working fully while you renew.
              </p>
            ) : (
              <p className="text-xs font-medium">
                Your license expires on <strong>{license.expiryDate}</strong>. Please renew before expiry to avoid any interruption to new shifts.
              </p>
            )}
          </div>
        </div>
      )}

      {/* License Summary Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase text-[#6B6352]">Business Name</p>
          <p className="text-sm font-extrabold mt-1">{license.businessName}</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase text-[#6B6352]">Plan</p>
          <p className="text-sm font-extrabold mt-1">{license.plan}</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase text-[#6B6352] inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" /> Start Date
          </p>
          <p className="text-sm font-mono font-bold mt-1">{license.startDate}</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase text-[#6B6352] inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" /> Expiry Date
          </p>
          <p className="text-sm font-mono font-bold mt-1">{license.expiryDate}</p>
          <p
            className={`text-[11px] font-bold mt-0.5 ${
              evaluation.isBlocked
                ? 'text-red-700'
                : evaluation.isGrace || evaluation.daysRemaining <= 7
                  ? 'text-amber-700'
                  : 'text-emerald-700'
            }`}
          >
            {statusHeadline}
          </p>
        </div>
      </div>

      {/* Active Key Card */}
      <section className="bg-white rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase text-[#6B6352]">Active License Key</p>
          <button
            type="button"
            onClick={handleCopyKey}
            className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#D4C8AA] hover:bg-[#FAF4E6] text-[11px] font-bold inline-flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied ? 'Copied!' : 'Copy Key'}
          </button>
        </div>
        <div className="p-3 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5] font-mono text-sm sm:text-base font-extrabold tracking-wider text-[#0B3D2E] break-all">
          {license.licenseKey}
        </div>
      </section>

      {/* Devices & Modules Allowed */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-white rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <MonitorSmartphone className="w-4 h-4 text-[#0B3D2E]" />
            <h2 className="text-sm font-bold">Devices Allowed</h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {ALL_LICENSE_DEVICES.map((dev) => {
              const allowed = license.devicesAllowed.includes(dev);
              return (
                <div
                  key={dev}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                    allowed
                      ? 'bg-[#E7EFE9] border-[#0B3D2E]/25 text-[#0B3D2E]'
                      : 'bg-stone-100 border-stone-200 text-stone-400'
                  }`}
                >
                  <span>{dev}</span>
                  {allowed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-stone-400 shrink-0" />
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#0B3D2E]" />
            <h2 className="text-sm font-bold">Modules Allowed</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_LICENSE_MODULES.map((mod) => {
              const allowed = license.modulesAllowed.includes(mod);
              return (
                <div
                  key={mod}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                    allowed
                      ? 'bg-[#E7EFE9] border-[#0B3D2E]/25 text-[#0B3D2E]'
                      : 'bg-stone-100 border-stone-200 text-stone-400'
                  }`}
                >
                  <span>{mod}</span>
                  {allowed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-stone-400 shrink-0" />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Enter / Activate Renewal Key */}
      <section className="bg-white rounded-2xl border-2 border-[#C9A227]/60 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#9A7412]" />
          <h2 className="text-sm font-bold">Activate / Renew License Key</h2>
        </div>
        <p className="text-xs text-[#4A5D54]">
          Enter your new license key below. Renewing reactivates all licensed devices and modules immediately without deleting any data.
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="e.g. NPS-ANN-20271219-XXXX"
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border-2 border-[#D4C8AA] bg-[#FAF8F2] font-mono text-sm font-bold text-[#0B3D2E] placeholder:text-[#8A7F66] focus:outline-none focus:border-[#0B3D2E]"
          />
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4" />
            Activate License
          </button>
        </form>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
              feedback.ok
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-800'
            }`}
          >
            {feedback.message}
          </div>
        )}
      </section>

      {/* Support Details Footer Card */}
      <section className="bg-[#FAF6EC] rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#6B6352]">
            Software Support
          </p>
          <p className="text-sm font-extrabold text-[#0B3D2E]">
            Powered by {support.companyName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-[#0B3D2E]">
          {support.phone && (
            <a
              href={`tel:${support.phone.replace(/[^\d+]/g, '')}`}
              className="inline-flex items-center gap-1.5 hover:underline decoration-[#C9A227]"
            >
              <Phone className="w-3.5 h-3.5 text-[#9A7412]" />
              <span className="font-mono font-bold">{support.phone}</span>
            </a>
          )}
          {support.email && (
            <a
              href={`mailto:${support.email}`}
              className="inline-flex items-center gap-1.5 hover:underline decoration-[#C9A227]"
            >
              <Mail className="w-3.5 h-3.5 text-[#9A7412]" />
              <span>{support.email}</span>
            </a>
          )}
          {safeWebsiteUrl && (
            <a
              href={safeWebsiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:underline decoration-[#C9A227]"
            >
              <Globe className="w-3.5 h-3.5 text-[#9A7412]" />
              <span>{support.website.replace(/^https?:\/\//i, '')}</span>
            </a>
          )}
        </div>
      </section>
    </div>
  );
};

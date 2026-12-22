import React, { useState } from 'react';
import { Delete, ShieldAlert, X } from 'lucide-react';
import { StaffMember, StaffRole } from '../types/pos';
import { hashStaffPin } from '../utils/pinHash';
import { PRIVILEGED_OVERRIDE_ROLES } from '../utils/deviceAccess';

interface ManagerOverrideModalProps {
  title: string;
  actionLabel: string;
  actionDetail?: string;
  staffList: StaffMember[];
  allowedRoles?: StaffRole[];
  requireReason?: boolean;
  onApprove: (approver: StaffMember, reason: string) => void;
  onClose: () => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export const ManagerOverrideModal: React.FC<ManagerOverrideModalProps> = ({
  title,
  actionLabel,
  actionDetail,
  staffList,
  allowedRoles = PRIVILEGED_OVERRIDE_ROLES,
  requireReason = false,
  onApprove,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const eligibleStaff = staffList.filter(
    (s) => s.active && allowedRoles.includes(s.role)
  );

  const verifyPin = (candidate: string) => {
    if (requireReason && !reason.trim()) {
      setError('Enter a short reason before entering the override PIN.');
      setPin('');
      return;
    }
    const hash = hashStaffPin(candidate);
    const matched = eligibleStaff.find((s) => s.pinHash === hash);
    if (matched) {
      setError('');
      setPin('');
      onApprove(matched, reason.trim());
      return;
    }
    setError(
      `Invalid PIN. Enter an active ${allowedRoles.join(' / ')} 4-digit PIN.`
    );
    setPin('');
  };

  const handleDigit = (d: string) => {
    setError('');
    setPin((prev) => {
      if (prev.length >= 4) return prev;
      const next = prev + d;
      if (next.length === 4) {
        window.setTimeout(() => verifyPin(next), 80);
      }
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#072A1F]/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-sm bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 text-[#C9A227] shrink-0" />
            <h2 className="text-sm font-bold text-[#C9A227] truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN override"
            className="p-1 rounded-lg hover:bg-white/10 text-[#F5EEDD]/80"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="p-3 rounded-xl bg-white border border-[#D4C8AA]">
            <p className="text-xs font-bold text-[#0B3D2E]">{actionLabel}</p>
            {actionDetail && (
              <p className="text-[11px] text-[#4A5D54] mt-0.5">{actionDetail}</p>
            )}
            <p className="text-[10px] text-[#8A7F66] mt-1 font-semibold">
              Required role: {allowedRoles.join(' / ')} PIN only (does not log out cashier)
            </p>
          </div>

          <div>
            <label
              htmlFor="override-reason-input"
              className="block text-[11px] font-bold text-[#0B3D2E] mb-1"
            >
              Reason {requireReason ? '*' : '(optional)'}
            </label>
            <input
              id="override-reason-input"
              type="text"
              maxLength={120}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Customer changed mind / promo approval"
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#D4C8AA] text-xs font-medium text-[#0B3D2E] focus:outline-none focus:border-[#0B3D2E]"
            />
          </div>

          <div className="flex items-center justify-center gap-2.5 py-1">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`w-11 h-12 rounded-xl border-2 flex items-center justify-center font-mono text-xl font-bold ${
                  pin[idx]
                    ? 'bg-white border-[#0B3D2E] text-[#0B3D2E]'
                    : 'bg-white/75 border-[#CBBFA2] text-[#8A7F66]'
                }`}
              >
                {pin[idx] ? '●' : ''}
              </div>
            ))}
          </div>

          {error && (
            <p className="text-center text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
              {error}
            </p>
          )}

          <div className="grid grid-cols-3 gap-2">
            {KEYPAD.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => handleDigit(num)}
                className="min-h-[46px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] font-mono text-lg font-bold text-[#0B3D2E] active:scale-95 transition-all"
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setError('');
                setPin('');
              }}
              className="min-h-[46px] rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-xs font-bold text-[#0B3D2E] active:scale-95"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="min-h-[46px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] font-mono text-lg font-bold text-[#0B3D2E] active:scale-95"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setPin((p) => p.slice(0, -1));
              }}
              aria-label="Delete digit"
              className="min-h-[46px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] text-[#0B3D2E] flex items-center justify-center active:scale-95"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

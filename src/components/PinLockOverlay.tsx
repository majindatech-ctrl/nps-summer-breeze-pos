import React, { useState } from 'react';
import { Delete, Lock, LogOut } from 'lucide-react';
import { StaffMember } from '../types/pos';
import { hashStaffPin } from '../utils/pinHash';

interface PinLockOverlayProps {
  currentStaff: StaffMember;
  staffList: StaffMember[];
  deviceLabel: string;
  lockSeconds: number;
  onUnlock: (unlockedBy: StaffMember) => void;
  onSwitchUser: () => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export const PinLockOverlay: React.FC<PinLockOverlayProps> = ({
  currentStaff,
  staffList,
  deviceLabel,
  lockSeconds,
  onUnlock,
  onSwitchUser,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const verify = (candidate: string) => {
    const hash = hashStaffPin(candidate);
    if (currentStaff.pinHash === hash) {
      setError('');
      setPin('');
      onUnlock(currentStaff);
      return;
    }
    // Also allow Admin / Manager PIN to unlock the paused screen
    const override = staffList.find(
      (s) =>
        s.active &&
        (s.role === 'Admin' || s.role === 'Manager') &&
        s.pinHash === hash
    );
    if (override) {
      setError('');
      setPin('');
      onUnlock(override);
      return;
    }
    setError(`Incorrect PIN for ${currentStaff.name}.`);
    setPin('');
  };

  const handleDigit = (d: string) => {
    setError('');
    setPin((prev) => {
      if (prev.length >= 4) return prev;
      const next = prev + d;
      if (next.length === 4) {
        window.setTimeout(() => verify(next), 70);
      }
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-[#072A1F]/95 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Terminal Auto-Locked"
    >
      <div className="w-full max-w-sm bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl shadow-2xl p-6 space-y-4">
        <div className="text-center space-y-1.5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shadow-sm">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-extrabold text-[#0B3D2E]">Screen Locked</h2>
          <p className="text-xs font-semibold text-[#4A5D54]">
            {currentStaff.name} ({currentStaff.role}) · {deviceLabel}
          </p>
          <p className="text-[11px] font-medium text-[#6B6352] bg-[#FAF4E6] border border-[#E2D9C5] rounded-xl px-3 py-1.5">
            Auto-locked after {lockSeconds}s idle. Open table, order &amp; cart are saved — enter your PIN to return right where you left off.
          </p>
        </div>

        <div className="flex items-center justify-center gap-3 py-1">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-12 h-13 rounded-xl border-2 flex items-center justify-center font-mono text-2xl font-bold ${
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
          <p className="text-center text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
            {error}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2">
          {KEYPAD.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(num)}
              className="min-h-[50px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] font-mono text-xl font-bold text-[#0B3D2E] active:scale-95 transition-all"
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
            className="min-h-[50px] rounded-xl bg-[#C9A227] hover:bg-[#DFB943] text-xs font-bold text-[#0B3D2E] active:scale-95"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="min-h-[50px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] font-mono text-xl font-bold text-[#0B3D2E] active:scale-95"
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
            className="min-h-[50px] rounded-xl bg-white hover:bg-[#FAF4E4] border border-[#D4C8AA] text-[#0B3D2E] flex items-center justify-center active:scale-95"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onSwitchUser}
          className="w-full min-h-[38px] rounded-xl border border-[#D4C8AA] bg-white/80 hover:bg-white text-xs font-bold text-[#4A5D54] inline-flex items-center justify-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          Switch User / Full Login
        </button>
      </div>
    </div>
  );
};

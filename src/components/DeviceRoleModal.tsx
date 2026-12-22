import React, { useState } from 'react';
import { Check, Laptop, Monitor, Smartphone } from 'lucide-react';
import { DeviceRoleType } from '../types/pos';
import { DEVICE_ROLE_OPTIONS } from '../utils/offlineDb';

interface DeviceRoleModalProps {
  onSelectRole: (role: DeviceRoleType) => void;
}

export const DeviceRoleModal: React.FC<DeviceRoleModalProps> = ({
  onSelectRole,
}) => {
  const [selectedRole, setSelectedRole] = useState<DeviceRoleType>('POS Till');

  const getIcon = (role: DeviceRoleType) => {
    if (role === 'Server/Back Office') return <Laptop className="w-5 h-5" />;
    if (role === 'Tablet Till') return <Smartphone className="w-5 h-5" />;
    return <Monitor className="w-5 h-5" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#072A1F]/85 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="device-role-setup-title"
    >
      <div className="bg-[#F5EEDD] text-[#0B3D2E] border-2 border-[#C9A227] rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl">
        <div className="px-6 py-5 bg-[#0B3D2E] text-[#F5EEDD] border-b border-[#C9A227]/40">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#C9A227]">
            First Installation Setup
          </p>
          <h2
            id="device-role-setup-title"
            className="text-lg font-extrabold text-[#F5EEDD] mt-1"
          >
            Select This Device&apos;s Role
          </h2>
          <p className="text-xs text-[#F5EEDD]/80 mt-1">
            This is saved permanently on this device and works 100% offline.
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-3">
          {DEVICE_ROLE_OPTIONS.map((opt) => {
            const active = selectedRole === opt.role;
            return (
              <button
                key={opt.role}
                type="button"
                onClick={() => setSelectedRole(opt.role)}
                className={`w-full text-left p-4 rounded-2xl border-2 transition-all flex items-start gap-3.5 ${
                  active
                    ? 'bg-white border-[#0B3D2E] ring-2 ring-[#C9A227]'
                    : 'bg-white/75 border-[#D4C8AA] hover:border-[#C9A227]'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    active
                      ? 'bg-[#0B3D2E] text-[#C9A227]'
                      : 'bg-[#E7EFE9] text-[#0B3D2E]'
                  }`}
                >
                  {getIcon(opt.role)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-[#0B3D2E]">
                      {opt.title}
                    </span>
                    {active && (
                      <span className="w-5 h-5 rounded-full bg-[#0B3D2E] text-[#C9A227] flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#4A5D54] mt-1 leading-relaxed">
                    {opt.description}
                  </p>
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onSelectRole(selectedRole)}
            className="w-full min-h-[46px] mt-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-sm font-extrabold shadow-md transition-colors"
          >
            Save Device Role &amp; Continue
          </button>
        </div>
      </div>
    </div>
  );
};

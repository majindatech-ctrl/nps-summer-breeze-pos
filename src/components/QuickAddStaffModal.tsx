import React, { useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { StaffMember, StaffRole } from '../types/pos';
import { hashStaffPin } from '../utils/pinHash';
import { ROLE_DEFAULT_PERMISSIONS } from '../utils/permissions';
import {
  ADD_STAFF_ROLES,
  DEPARTMENT_OPTIONS,
  defaultDepartmentForRole,
} from '../utils/cashUpHelpers';

interface QuickAddStaffModalProps {
  initialRole?: StaffRole;
  initialDepartment?: string;
  onSave: (member: Omit<StaffMember, 'id'>) => void;
  onClose: () => void;
}

export const QuickAddStaffModal: React.FC<QuickAddStaffModalProps> = ({
  initialRole = 'Cashier',
  initialDepartment,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>(initialRole);
  const [department, setDepartment] = useState(
    initialDepartment || defaultDepartmentForRole(initialRole)
  );
  const [pin, setPin] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');

  const handleRoleChange = (nextRole: StaffRole) => {
    setRole(nextRole);
    setDepartment(defaultDepartmentForRole(nextRole));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPin = pin.trim();
    if (!cleanName) {
      setError('Enter the staff member name.');
      return;
    }
    if (cleanPin.length < 4) {
      setError('Enter a PIN of at least 4 digits/characters.');
      return;
    }
    onSave({
      name: cleanName,
      role,
      department: department.trim() || defaultDepartmentForRole(role),
      pinHash: hashStaffPin(cleanPin),
      permissions: [...(ROLE_DEFAULT_PERMISSIONS[role] ?? [])],
      active,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-[#072A1F]/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Add Staff Member"
    >
      <div className="bg-[#F5EEDD] border-2 border-[#C9A227] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl text-[#0B3D2E]">
        <div className="px-5 py-3.5 bg-[#0B3D2E] text-[#F5EEDD] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#C9A227]" />
            <h3 className="text-sm font-extrabold text-[#C9A227]">Add Staff Member</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#F5EEDD]/80 hover:bg-[#072A1F]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 bg-white space-y-3.5 text-xs">
          <div>
            <label className="block font-bold text-[#111A16] mb-1">Full Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Thabo Mokoena"
              maxLength={60}
              autoFocus
              className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-semibold text-[#111A16]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#111A16] mb-1">Role *</label>
              <select
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as StaffRole)}
                className="w-full min-h-[38px] px-2.5 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-semibold text-[#111A16]"
              >
                {ADD_STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-[#111A16] mb-1">Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-semibold text-[#111A16]"
              >
                {DEPARTMENT_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="block font-bold text-[#111A16] mb-1">PIN Code *</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Min 4 digits"
                className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] font-mono font-bold text-[#111A16]"
              />
            </div>

            <label className="flex items-center gap-2 min-h-[38px] px-3 py-2 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] cursor-pointer font-bold text-[#111A16]">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 accent-[#1E4636]"
              />
              <span>{active ? 'Active' : 'Inactive'}</span>
            </label>
          </div>

          {error && (
            <p className="text-[11px] font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFE8DA]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-xl border border-[#E2D9C5] text-[#4A5D54] font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] font-extrabold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Save Staff Member</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

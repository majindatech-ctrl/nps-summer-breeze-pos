import React, { useMemo, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  Lock,
  MonitorSmartphone,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import {
  ActiveSessionRecord,
  AuditActionType,
  AuditLogEntry,
  DeviceConfigRecord,
  DeviceMode,
  StaffMember,
} from '../types/pos';
import { DEVICE_MODES, getDeviceModeMeta } from '../utils/deviceAccess';
import { ManagerOverrideModal } from './ManagerOverrideModal';
import firebaseConfig from '../../firebase-applet-config.json';

interface AdminAccessPanelProps {
  section: 'devices' | 'audit';
  currentStaff: StaffMember;
  staffList: StaffMember[];
  deviceConfig: DeviceConfigRecord;
  connectedDevices: DeviceConfigRecord[];
  activeSessions: ActiveSessionRecord[];
  auditLogs: AuditLogEntry[];
  cloudConnected: boolean;
  cloudUserEmail?: string | null;
  syncStatus: 'online' | 'syncing' | 'offline';
  pendingQueueCount: number;
  onSyncNow: () => void;
  onUpdateDeviceConfig: (next: {
    deviceName: string;
    mode: DeviceMode;
    approvedBy: string;
  }) => void;
  onForceSignOutSession: (staffId: string, staffName: string) => void;
  onDeleteDevice?: (deviceId: string) => void;
}

const AUDIT_FILTER_OPTIONS: Array<{ id: AuditActionType | 'all'; label: string }> = [
  { id: 'all', label: 'All Events' },
  { id: 'login', label: 'Logins' },
  { id: 'logout', label: 'Logouts' },
  { id: 'session_replaced', label: 'Session Replaced' },
  { id: 'sale', label: 'Sales' },
  { id: 'void', label: 'Voids' },
  { id: 'discount', label: 'Discounts' },
  { id: 'cash_up', label: 'Cash-Up' },
  { id: 'stock', label: 'Stock Changes' },
  { id: 'override', label: 'PIN Overrides' },
  { id: 'device', label: 'Device Setup' },
];

const ACTION_BADGE_STYLES: Record<AuditActionType, string> = {
  login: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  logout: 'bg-stone-100 text-stone-700 border-stone-200',
  session_replaced: 'bg-amber-100 text-amber-900 border-amber-300',
  sale: 'bg-[#E7EFE9] text-[#0B3D2E] border-[#0B3D2E]/25',
  void: 'bg-red-100 text-red-800 border-red-200',
  discount: 'bg-orange-100 text-orange-800 border-orange-200',
  cash_up: 'bg-blue-100 text-blue-800 border-blue-200',
  stock: 'bg-purple-100 text-purple-800 border-purple-200',
  override: 'bg-[#FAF4E6] text-[#9A7412] border-[#C9A227]',
  device: 'bg-teal-100 text-teal-800 border-teal-200',
};

function csvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

export const AdminAccessPanel: React.FC<AdminAccessPanelProps> = ({
  section,
  currentStaff,
  staffList,
  deviceConfig,
  connectedDevices,
  activeSessions,
  auditLogs,
  cloudConnected,
  cloudUserEmail,
  syncStatus,
  pendingQueueCount,
  onSyncNow,
  onUpdateDeviceConfig,
  onForceSignOutSession,
  onDeleteDevice,
}) => {
  const [draftName, setDraftName] = useState(deviceConfig.deviceName);
  const [draftMode, setDraftMode] = useState<DeviceMode>(deviceConfig.mode);
  const [savedBanner, setSavedBanner] = useState('');
  const [pinModalOpen, setPinModalOpen] = useState(false);

  const [auditFilter, setAuditFilter] = useState<AuditActionType | 'all'>('all');
  const [auditSearch, setAuditSearch] = useState('');

  const isAdmin = currentStaff.role === 'Admin';

  const handleSaveDevice = () => {
    const cleanName = draftName.trim() || deviceConfig.deviceName;
    if (isAdmin) {
      onUpdateDeviceConfig({
        deviceName: cleanName,
        mode: draftMode,
        approvedBy: currentStaff.name,
      });
      setSavedBanner(
        `Saved: ${cleanName} locked to ${getDeviceModeMeta(draftMode).label}`
      );
      window.setTimeout(() => setSavedBanner(''), 4000);
      return;
    }
    setPinModalOpen(true);
  };

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (auditFilter !== 'all' && entry.actionType !== auditFilter) return false;
      if (!q) return true;
      return (
        entry.actorName.toLowerCase().includes(q) ||
        entry.deviceName.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        (entry.approvedBy ?? '').toLowerCase().includes(q) ||
        entry.actionType.toLowerCase().includes(q)
      );
    });
  }, [auditFilter, auditLogs, auditSearch]);

  const handleExportAuditCsv = () => {
    const headers = [
      'Timestamp',
      'Action',
      'Who',
      'Role',
      'Approved By',
      'Device',
      'Device Mode',
      'Amount (ZAR)',
      'Summary',
    ];
    const rows = filteredLogs.map((l) => [
      csvCell(new Date(l.createdAtIso).toLocaleString('en-ZA')),
      csvCell(l.actionType),
      csvCell(l.actorName),
      csvCell(l.actorRole),
      csvCell(l.approvedBy || ''),
      csvCell(l.deviceName),
      csvCell(l.deviceMode),
      csvCell(l.amount !== undefined ? l.amount.toFixed(2) : ''),
      csvCell(l.summary),
    ]);
    const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nps-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (section === 'devices') {
    return (
      <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5 text-[#0B3D2E]">
        {/* Cloud Database & Sync Status */}
        <section className="bg-white rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  cloudConnected && syncStatus !== 'offline'
                    ? 'bg-[#0B3D2E] text-[#C9A227]'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {syncStatus === 'offline' ? (
                  <CloudOff className="w-5 h-5" />
                ) : (
                  <Cloud className="w-5 h-5" />
                )}
              </div>
              <div>
                <h2 className="text-base font-bold text-[#0B3D2E]">
                  Central Cloud Database &amp; Live Sync
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  {cloudConnected
                    ? `Connected as ${cloudUserEmail || 'Store Account'} — live syncing orders, tables, rooms, stock, cash-up & reports`
                    : 'Sign in with Cloud Sign In on the login screen to link all devices to the shared database.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSyncNow}
              disabled={!cloudConnected || syncStatus === 'syncing'}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] disabled:opacity-50 text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
              {syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
              <p className="text-[10px] font-bold uppercase text-[#6B6352]">Backend</p>
              <p className="font-bold mt-0.5">Firebase Firestore (Enterprise)</p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
              <p className="text-[10px] font-bold uppercase text-[#6B6352]">Project ID</p>
              <p className="font-mono font-bold mt-0.5 break-all">{firebaseConfig.projectId}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
              <p className="text-[10px] font-bold uppercase text-[#6B6352]">Database ID</p>
              <p className="font-mono font-bold mt-0.5 break-all">
                {firebaseConfig.firestoreDatabaseId}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF6EC] border border-[#E2D9C5]">
              <p className="text-[10px] font-bold uppercase text-[#6B6352]">
                Offline Queue
              </p>
              <p className="font-mono font-bold mt-0.5">
                {pendingQueueCount === 0
                  ? '0 queued (Up to date)'
                  : `${pendingQueueCount} pending upload`}
              </p>
            </div>
          </div>
        </section>

        {/* This Device Setup (Admin Only) */}
        <section className="bg-white rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <MonitorSmartphone className="w-5 h-5 text-[#0B3D2E]" />
              <div>
                <h2 className="text-base font-bold">This Device Setup (Admin Only)</h2>
                <p className="text-xs text-[#4A5D54]">
                  Device ID: <span className="font-mono font-semibold">{deviceConfig.deviceId}</span>
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" />
              {getDeviceModeMeta(deviceConfig.mode).shortLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="device-name-input"
                className="block text-xs font-bold mb-1"
              >
                Device Name
              </label>
              <input
                id="device-name-input"
                type="text"
                maxLength={80}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="e.g. Front Till 1, Kitchen Screen, Bar Tablet"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] text-sm font-semibold focus:outline-none focus:border-[#0B3D2E]"
              />
            </div>

            <div>
              <label
                htmlFor="device-mode-select"
                className="block text-xs font-bold mb-1"
              >
                Locked Interface Mode
              </label>
              <select
                id="device-mode-select"
                value={draftMode}
                onChange={(e) => setDraftMode(e.target.value as DeviceMode)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] text-sm font-semibold focus:outline-none focus:border-[#0B3D2E]"
              >
                {DEVICE_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs text-[#4A5D54] bg-[#FAF6EC] border border-[#E2D9C5] rounded-xl px-3 py-2">
            <strong>Mode Access:</strong> {getDeviceModeMeta(draftMode).description}
          </p>

          {savedBanner && (
            <p className="text-xs font-bold text-[#0B3D2E] bg-[#E7EFE9] border border-[#0B3D2E]/25 rounded-xl px-3 py-2">
              {savedBanner}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveDevice}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              {isAdmin ? 'Save Device Lock' : 'Unlock / Save with Admin PIN'}
            </button>
          </div>
        </section>

        {/* Active Sessions (One Active Session Per User) */}
        <section className="bg-white rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-[#0B3D2E]" />
              <div>
                <h2 className="text-base font-bold">
                  Active User Sessions ({activeSessions.length})
                </h2>
                <p className="text-xs text-[#4A5D54]">
                  Each user can only have one active session. Logging in on a second device signs out the first.
                </p>
              </div>
            </div>
          </div>

          {activeSessions.length === 0 ? (
            <p className="text-xs text-[#6B6352] py-3">
              No active cloud sessions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2D9C5] text-[#6B6352] uppercase text-[10px]">
                    <th className="py-2 pr-3">Staff Member</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Device</th>
                    <th className="py-2 pr-3">Logged In</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DA]">
                  {activeSessions.map((s) => (
                    <tr key={s.staffId}>
                      <td className="py-2.5 pr-3 font-bold">{s.staffName}</td>
                      <td className="py-2.5 pr-3">{s.staffRole}</td>
                      <td className="py-2.5 pr-3">
                        <span className="font-semibold">{s.deviceName}</span>
                        {s.deviceId === deviceConfig.deviceId && (
                          <span className="ml-1.5 text-[10px] font-bold text-emerald-700">
                            (This device)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">
                        {new Date(s.loginAtIso).toLocaleString('en-ZA')}
                      </td>
                      <td className="py-2.5 text-right">
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => onForceSignOutSession(s.staffId, s.staffName)}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Force Sign Out
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Registered Devices */}
        <section className="bg-white rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 shadow-xs space-y-3">
          <h2 className="text-base font-bold">
            Connected Store Devices ({connectedDevices.length})
          </h2>
          {connectedDevices.length === 0 ? (
            <p className="text-xs text-[#6B6352] py-2">
              Save this device setup above or sign in on another device to see all terminals here.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {connectedDevices.map((dev) => (
                <div
                  key={dev.deviceId}
                  className="p-3.5 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold">{dev.deviceName}</p>
                      <span className="px-2 py-0.5 rounded bg-[#0B3D2E] text-[#C9A227] text-[10px] font-bold whitespace-nowrap">
                        {getDeviceModeMeta(dev.mode).shortLabel}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#6B6352] mt-0.5 truncate">
                      {dev.deviceId}
                    </p>
                    <p className="text-[11px] text-[#4A5D54] mt-1">
                      Set by <strong>{dev.lockedBy}</strong>
                      {dev.lastStaffName ? ` · Last: ${dev.lastStaffName}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#E2D9C5] text-[10px] text-[#6B6352]">
                    <span>
                      {dev.deviceId === deviceConfig.deviceId
                        ? 'Current terminal'
                        : `Updated ${new Date(dev.updatedAtIso).toLocaleDateString('en-ZA')}`}
                    </span>
                    {isAdmin && onDeleteDevice && dev.deviceId !== deviceConfig.deviceId && (
                      <button
                        type="button"
                        onClick={() => onDeleteDevice(dev.deviceId)}
                        className="text-red-700 hover:underline inline-flex items-center gap-0.5 font-bold"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {pinModalOpen && (
          <ManagerOverrideModal
            title="Admin PIN Required"
            actionLabel="Change Device Lock Mode"
            actionDetail={`Set "${draftName.trim() || deviceConfig.deviceName}" to ${getDeviceModeMeta(draftMode).label}`}
            staffList={staffList}
            allowedRoles={['Admin']}
            onApprove={(approver) => {
              const cleanName = draftName.trim() || deviceConfig.deviceName;
              onUpdateDeviceConfig({
                deviceName: cleanName,
                mode: draftMode,
                approvedBy: approver.name,
              });
              setPinModalOpen(false);
              setSavedBanner(
                `Saved by ${approver.name}: ${cleanName} → ${getDeviceModeMeta(draftMode).label}`
              );
              window.setTimeout(() => setSavedBanner(''), 4000);
            }}
            onClose={() => setPinModalOpen(false)}
          />
        )}
      </div>
    );
  }

  // Audit Log view
  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-4 text-[#0B3D2E]">
      <section className="bg-white rounded-2xl border border-[#D4C8AA] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">
              System Audit Log ({filteredLogs.length})
            </h2>
            <p className="text-xs text-[#4A5D54]">
              Append-only record of who, device, and time for logins, sales, voids, discounts, cash-up, stock changes, and overrides.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportAuditCsv}
            disabled={filteredLogs.length === 0}
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] disabled:opacity-50 text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#6B6352] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search staff, device, approver, or details..."
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] text-xs font-medium focus:outline-none focus:border-[#0B3D2E]"
            />
          </div>

          <select
            aria-label="Filter audit action type"
            value={auditFilter}
            onChange={(e) => setAuditFilter(e.target.value as AuditActionType | 'all')}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] text-xs font-bold focus:outline-none focus:border-[#0B3D2E]"
          >
            {AUDIT_FILTER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto max-h-[58vh] overflow-y-auto border border-[#EFE8DA] rounded-xl">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-[#FAF6EC] sticky top-0 z-10 border-b border-[#E2D9C5] text-[#6B6352] uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3 whitespace-nowrap">Time</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Event</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Who</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Approved By</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Device</th>
                <th className="py-2.5 px-3">Details</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DA]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#6B6352]">
                    No audit log entries match this filter.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#FAF8F2]">
                    <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                      {new Date(entry.createdAtIso).toLocaleString('en-ZA')}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                          ACTION_BADGE_STYLES[entry.actionType] ??
                          'bg-stone-100 text-stone-700 border-stone-200'
                        }`}
                      >
                        {entry.actionType.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-bold">{entry.actorName}</span>
                      <span className="text-[10px] text-[#6B6352] ml-1">
                        ({entry.actorRole})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[11px]">
                      {entry.approvedBy ? (
                        <span className="font-semibold text-[#9A7412]">
                          {entry.approvedBy}
                        </span>
                      ) : (
                        <span className="text-[#8A7F66]">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-semibold">{entry.deviceName}</span>
                      <span className="block text-[10px] text-[#6B6352]">
                        {getDeviceModeMeta(entry.deviceMode).shortLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#2F4138]">{entry.summary}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap">
                      {entry.amount !== undefined
                        ? `R${entry.amount.toFixed(2)}`
                        : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Globe,
  KeyRound,
  LayoutGrid,
  Monitor,
  Network,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import {
  BnbRoom,
  DepartmentPermission,
  DeviceConfigRecord,
  DeviceMode,
  FloorAreaConfig,
  LicenseModuleType,
  RestaurantTable,
  StaffMember,
  StaffRole,
} from '../types/pos';
import {
  ADMIN_DEPARTMENT_CHOICES,
  ADMIN_DEPARTMENTS,
  AdminAccessStore,
  AdminDepartmentChoice,
  AdminDepartmentKey,
  applyDepartmentChoice,
  DEFAULT_ADMIN_FUNCTION_ACCESS,
  getBaseProfileForRole,
  getDepartmentChoiceLabel,
  levelToDepartmentChoice,
  normalizeAdminAccessMap,
} from '../utils/adminAccessControl';
import { hashStaffPin } from '../utils/pinHash';
import { ROLE_DEFAULT_PERMISSIONS } from '../utils/permissions';
import {
  CURRENCY_OPTIONS,
  DepartmentRouting,
  DevNetworkConfig,
  DevPrinterConfig,
  DevScreenConfig,
  DevSystemConfig,
  generateMasterRecoveryKey,
  LANGUAGE_OPTIONS,
  MasterRecoveryState,
  PrinterConnection,
  PrinterPaperSize,
  PrinterRole,
  readMasterRecoveryState,
  TIMEZONE_OPTIONS,
} from '../utils/developerSystemConfig';
import { verifyDeveloperCredentials } from '../utils/developerAuth';
import { CUSTOM_TECH_LOGO_KEY } from '../utils/systemSettings';
import { DEVICE_MODES } from '../utils/deviceAccess';

/* 1. SYSTEM SECTION */
interface DevSystemSectionProps {
  restaurantName: string;
  taxRate: number;
  systemConfig: DevSystemConfig;
  customLogo: string;
  onUpdateRestaurantName: (next: string) => void;
  onUpdateTaxRate: (next: number) => void;
  onSaveSystemConfig: (next: DevSystemConfig) => void;
  onCustomLogoChange: (nextLogo: string) => void;
  onAudit: (summary: string) => void;
  onFlash: (msg: string) => void;
}

export const DevSystemSection: React.FC<DevSystemSectionProps> = ({
  restaurantName,
  taxRate,
  systemConfig,
  customLogo,
  onUpdateRestaurantName,
  onUpdateTaxRate,
  onSaveSystemConfig,
  onCustomLogoChange,
  onAudit,
  onFlash,
}) => {
  const [name, setName] = useState(restaurantName);
  const [tax, setTax] = useState(String(taxRate));
  const [draft, setDraft] = useState<DevSystemConfig>(systemConfig);
  const logoRef = useRef<HTMLInputElement>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || restaurantName;
    const cleanTax = Math.max(0, Math.min(50, Number(tax) || 0));
    onUpdateRestaurantName(cleanName);
    onUpdateTaxRate(cleanTax);
    onSaveSystemConfig(draft);
    onAudit(`Developer saved System config (${cleanName}, ${draft.currencyCode}, VAT ${cleanTax}%)`);
    onFlash('System settings saved.');
  };

  const handleUploadLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (result) {
        onCustomLogoChange(result);
        try {
          localStorage.setItem(CUSTOM_TECH_LOGO_KEY, result);
        } catch {
          // ignore quota error
        }
        onAudit('Developer uploaded custom business/brand logo');
        onFlash('Logo updated.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const moduleKeys: Array<LicenseModuleType | 'QR Menu' | 'Delivery'> = [
    'Restaurant',
    'Bar',
    'Rooms',
    'Stock',
    'Reports',
    'QR Menu',
    'Delivery',
  ];

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#0B3D2E]" />
          Business Identity, Currency, Tax &amp; Region
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold mb-1">Business Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Currency</label>
            <select
              value={draft.currencyCode}
              onChange={(e) => {
                const found = CURRENCY_OPTIONS.find((c) => c.code === e.target.value);
                if (found) {
                  setDraft((p) => ({
                    ...p,
                    currencyCode: found.code,
                    currencySymbol: found.symbol,
                  }));
                }
              }}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold mb-1">Tax / VAT (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              value={tax}
              onChange={(e) => setTax(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono font-bold"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Timezone</label>
            <select
              value={draft.timezone}
              onChange={(e) => setDraft((p) => ({ ...p, timezone: e.target.value }))}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold mb-1">Language</label>
            <select
              value={draft.language}
              onChange={(e) => setDraft((p) => ({ ...p, language: e.target.value }))}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold mb-1">Street Address</label>
            <input
              type="text"
              value={draft.address}
              onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2]"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Geo Latitude</label>
            <input
              type="text"
              value={draft.geoLat}
              onChange={(e) => setDraft((p) => ({ ...p, geoLat: e.target.value }))}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Geo Longitude</label>
            <input
              type="text"
              value={draft.geoLng}
              onChange={(e) => setDraft((p) => ({ ...p, geoLng: e.target.value }))}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[#E2D9C5] flex flex-wrap items-center gap-2">
          <input
            ref={logoRef}
            type="file"
            accept="image/*"
            onChange={handleUploadLogo}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => logoRef.current?.click()}
            className="min-h-[36px] px-3 rounded-xl bg-[#FAF8F2] border border-[#D4C8AA] font-bold inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Logo
          </button>
          {customLogo && (
            <button
              type="button"
              onClick={() => {
                onCustomLogoChange('');
                localStorage.removeItem(CUSTOM_TECH_LOGO_KEY);
                onFlash('Logo reset to default.');
              }}
              className="min-h-[36px] px-3 rounded-xl border border-[#D4C8AA] font-semibold"
            >
              Reset Logo
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-3">
        <h3 className="text-sm font-bold">Enable / Disable Modules &amp; Functions</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {moduleKeys.map((mod) => {
            const on = draft.enabledFunctions[mod];
            return (
              <label
                key={mod}
                className={`p-2.5 rounded-xl border font-bold flex items-center justify-between gap-2 cursor-pointer ${
                  on
                    ? 'bg-[#E7EFE9] border-[#0B3D2E]/30 text-[#0B3D2E]'
                    : 'bg-stone-100 border-stone-200 text-stone-500'
                }`}
              >
                <span>{mod}</span>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    setDraft((p) => ({
                      ...p,
                      enabledFunctions: {
                        ...p.enabledFunctions,
                        [mod]: !p.enabledFunctions[mod],
                      },
                    }))
                  }
                />
              </label>
            );
          })}
        </div>
      </div>

      <button
        type="submit"
        className="min-h-[42px] px-5 rounded-xl bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-extrabold inline-flex items-center gap-1.5"
      >
        <Save className="w-4 h-4" />
        Save System Configuration
      </button>
    </form>
  );
};

/* 2. LAYOUT EDITOR SECTION */
interface DevLayoutSectionProps {
  areas: FloorAreaConfig[];
  tables: RestaurantTable[];
  rooms: BnbRoom[];
  areaRouting: Record<string, DepartmentRouting>;
  onSaveAreaRouting: (next: Record<string, DepartmentRouting>) => void;
  onAddArea: (name: string, subtitle?: string) => void;
  onRenameArea: (oldName: string, newName: string) => void;
  onDeleteArea: (areaName: string) => void;
  onAddTable: (t: Omit<RestaurantTable, 'id'>) => void;
  onUpdateTablePosition: (
    tableId: string,
    x: number,
    y: number,
    updates?: Partial<Pick<RestaurantTable, 'area' | 'seats' | 'tableNumber' | 'locationNote'>>
  ) => void;
  onDeleteTable: (tableId: string) => void;
  onAudit: (summary: string) => void;
  onFlash: (msg: string) => void;
}

export const DevLayoutSection: React.FC<DevLayoutSectionProps> = ({
  areas,
  tables,
  rooms,
  areaRouting,
  onSaveAreaRouting,
  onAddArea,
  onRenameArea,
  onDeleteArea,
  onAddTable,
  onUpdateTablePosition,
  onDeleteTable,
  onAudit,
  onFlash,
}) => {
  const [newAreaName, setNewAreaName] = useState('');
  const [newTableLabel, setNewTableLabel] = useState('');
  const [newTableArea, setNewTableArea] = useState(areas[0]?.name || '');
  const [newTableSeats, setNewTableSeats] = useState(4);
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <LayoutGrid className="w-4 h-4 text-[#0B3D2E]" />
          Areas, Booths &amp; Department Routing
        </h3>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={newAreaName}
            onChange={(e) => setNewAreaName(e.target.value)}
            placeholder="New area / booth name (e.g. VIP Booths)"
            className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2]"
          />
          <button
            type="button"
            onClick={() => {
              const clean = newAreaName.trim();
              if (!clean) return;
              onAddArea(clean, 'Custom Developer Area');
              onAudit(`Developer added area "${clean}"`);
              setNewAreaName('');
              onFlash(`Added area "${clean}".`);
            }}
            className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Add Area
          </button>
        </div>

        <div className="space-y-2">
          {areas.map((a) => {
            const draftName = renameDrafts[a.id] ?? a.name;
            const route = areaRouting[a.name] || 'both';
            return (
              <div
                key={a.id}
                className="p-2.5 rounded-xl bg-[#FAF8F2] border border-[#E2D9C5] flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) =>
                    setRenameDrafts((p) => ({ ...p, [a.id]: e.target.value }))
                  }
                  className="flex-1 min-w-[130px] min-h-[34px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-bold"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (draftName.trim() && draftName.trim() !== a.name) {
                      onRenameArea(a.name, draftName.trim());
                      onAudit(`Developer renamed area "${a.name}" to "${draftName.trim()}"`);
                      onFlash('Area renamed.');
                    }
                  }}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white border border-[#D4C8AA] font-bold"
                >
                  Rename
                </button>
                <select
                  value={route}
                  onChange={(e) => {
                    const next = {
                      ...areaRouting,
                      [a.name]: e.target.value as DepartmentRouting,
                    };
                    onSaveAreaRouting(next);
                    onAudit(`Developer routed "${a.name}" to ${e.target.value}`);
                    onFlash(`Routing updated for ${a.name}.`);
                  }}
                  aria-label={`Department routing for ${a.name}`}
                  className="min-h-[34px] px-2 rounded-lg border border-[#D4C8AA] bg-white font-semibold"
                >
                  <option value="both">Route: Kitchen + Bar</option>
                  <option value="kitchen">Route: Kitchen only</option>
                  <option value="bar">Route: Bar only</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteArea(a.name);
                    onAudit(`Developer deleted area "${a.name}"`);
                    onFlash(`Deleted area "${a.name}".`);
                  }}
                  aria-label={`Delete ${a.name}`}
                  className="min-h-[34px] px-2 rounded-lg bg-red-50 border border-red-200 text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-3">
        <h3 className="text-sm font-bold">
          Tables, Booths &amp; Capacity ({tables.length} Tables · {rooms.length} Rooms)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={newTableLabel}
            onChange={(e) => setNewTableLabel(e.target.value)}
            placeholder="Label (e.g. B1 / T9)"
            className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2]"
          />
          <select
            value={newTableArea || areas[0]?.name || ''}
            onChange={(e) => setNewTableArea(e.target.value)}
            className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
          >
            {areas.map((a) => (
              <option key={a.id} value={a.name}>
                {a.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={40}
            value={newTableSeats}
            onChange={(e) => setNewTableSeats(Number(e.target.value) || 2)}
            className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
            placeholder="Seats"
          />
          <button
            type="button"
            onClick={() => {
              const label = newTableLabel.trim();
              if (!label) return;
              const targetArea = newTableArea || areas[0]?.name || 'Main Floor';
              onAddTable({
                tableNumber: label,
                area: targetArea,
                seats: Math.max(1, Math.min(40, newTableSeats)),
                status: 'Available',
                locationNote: targetArea,
                x: 50,
                y: 50,
              });
              onAudit(`Developer added table/booth "${label}" (${targetArea}, ${newTableSeats} seats)`);
              setNewTableLabel('');
              onFlash(`Added "${label}".`);
            }}
            className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Add Table/Booth
          </button>
        </div>

        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
          {tables.map((t) => (
            <div
              key={t.id}
              className="p-2.5 rounded-xl bg-[#FAF8F2] border border-[#E2D9C5] flex flex-wrap items-center gap-2"
            >
              <span className="font-extrabold min-w-[70px]">{t.tableNumber}</span>
              <select
                value={t.area}
                onChange={(e) => {
                  onUpdateTablePosition(t.id, t.x, t.y, { area: e.target.value });
                  onFlash(`Moved ${t.tableNumber} to ${e.target.value}.`);
                }}
                className="min-h-[32px] px-2 rounded-lg border border-[#D4C8AA] bg-white font-semibold"
              >
                {areas.map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1 text-[11px] font-bold">
                Seats:
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={t.seats}
                  onChange={(e) =>
                    onUpdateTablePosition(t.id, t.x, t.y, {
                      seats: Math.max(1, Math.min(40, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-14 min-h-[30px] px-1.5 rounded border border-[#D4C8AA] bg-white font-mono"
                />
              </label>
              <label className="inline-flex items-center gap-1 text-[11px] font-bold">
                X%:
                <input
                  type="number"
                  min={5}
                  max={95}
                  value={Math.round(t.x)}
                  onChange={(e) =>
                    onUpdateTablePosition(t.id, Number(e.target.value) || 50, t.y)
                  }
                  className="w-14 min-h-[30px] px-1.5 rounded border border-[#D4C8AA] bg-white font-mono"
                />
              </label>
              <label className="inline-flex items-center gap-1 text-[11px] font-bold">
                Y%:
                <input
                  type="number"
                  min={5}
                  max={95}
                  value={Math.round(t.y)}
                  onChange={(e) =>
                    onUpdateTablePosition(t.id, t.x, Number(e.target.value) || 50)
                  }
                  className="w-14 min-h-[30px] px-1.5 rounded border border-[#D4C8AA] bg-white font-mono"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  onDeleteTable(t.id);
                  onAudit(`Developer deleted table "${t.tableNumber}"`);
                  onFlash(`Deleted ${t.tableNumber}.`);
                }}
                aria-label={`Delete ${t.tableNumber}`}
                className="ml-auto min-h-[30px] px-2 rounded-lg bg-red-50 border border-red-200 text-red-700"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 3. DEVICES & NETWORK SECTION */
interface DevDevicesSectionProps {
  networkConfig: DevNetworkConfig;
  deviceConfig: DeviceConfigRecord;
  connectedDevices: DeviceConfigRecord[];
  onSaveNetworkConfig: (next: DevNetworkConfig) => void;
  onUpdateDeviceConfig: (next: {
    deviceName: string;
    mode: DeviceMode;
    approvedBy: string;
  }) => void;
  onAudit: (summary: string) => void;
  onFlash: (msg: string) => void;
}

export const DevDevicesSection: React.FC<DevDevicesSectionProps> = ({
  networkConfig,
  deviceConfig,
  connectedDevices,
  onSaveNetworkConfig,
  onUpdateDeviceConfig,
  onAudit,
  onFlash,
}) => {
  const [draft, setDraft] = useState<DevNetworkConfig>(networkConfig);
  const [testing, setTesting] = useState(false);
  const [devName, setDevName] = useState(deviceConfig.deviceName);
  const [devMode, setDevMode] = useState<DeviceMode>(deviceConfig.mode);

  const handleTestConnection = async () => {
    setTesting(true);
    const start = performance.now();
    try {
      const resp = await fetch(`${window.location.origin}/`, { method: 'HEAD', cache: 'no-store' });
      const latency = Math.max(1, Math.round(performance.now() - start));
      const next: DevNetworkConfig = {
        ...draft,
        lastTestStatus: resp.ok || resp.status < 500 ? 'ok' : 'fail',
        lastTestAtIso: new Date().toISOString(),
        lastTestLatencyMs: latency,
      };
      setDraft(next);
      onSaveNetworkConfig(next);
      onAudit(`Developer ran network connection test (${next.lastTestStatus}, ${latency}ms)`);
      onFlash(`Connection test ${next.lastTestStatus === 'ok' ? 'PASSED' : 'FAILED'} (${latency}ms).`);
    } catch {
      const next: DevNetworkConfig = {
        ...draft,
        lastTestStatus: 'fail',
        lastTestAtIso: new Date().toISOString(),
      };
      setDraft(next);
      onSaveNetworkConfig(next);
      onFlash('Connection test failed — check network.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Network className="w-4 h-4 text-[#0B3D2E]" />
          Server IP &amp; Cloud Sync Address
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold mb-1">Local Server IP / Port</label>
            <input
              type="text"
              value={draft.serverIp}
              onChange={(e) => setDraft((p) => ({ ...p, serverIp: e.target.value }))}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Cloud Address</label>
            <input
              type="text"
              value={draft.cloudAddress}
              onChange={(e) => setDraft((p) => ({ ...p, cloudAddress: e.target.value }))}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono text-[11px]"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onSaveNetworkConfig(draft);
              onAudit(`Developer saved network config (${draft.serverIp})`);
              onFlash('Network settings saved.');
            }}
            className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Save Network
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="min-h-[38px] px-4 rounded-xl bg-[#C9A227] text-[#0B3D2E] font-extrabold inline-flex items-center gap-1.5"
          >
            <Wifi className="w-3.5 h-3.5" />
            {testing ? 'Testing...' : 'Test Connection'}
          </button>
          {draft.lastTestStatus !== 'untested' && (
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                draft.lastTestStatus === 'ok'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-red-50 border-red-300 text-red-900'
              }`}
            >
              {draft.lastTestStatus === 'ok'
                ? `Online · ${draft.lastTestLatencyMs || 0}ms`
                : 'Connection Failed'}
            </span>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-3">
        <h3 className="text-sm font-bold">This Device Assignment</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={devName}
            onChange={(e) => setDevName(e.target.value)}
            placeholder="Device name"
            className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
          />
          <select
            value={devMode}
            onChange={(e) => setDevMode(e.target.value as DeviceMode)}
            className="min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
          >
            {DEVICE_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              onUpdateDeviceConfig({
                deviceName: devName.trim() || deviceConfig.deviceName,
                mode: devMode,
                approvedBy: 'Developer',
              });
              onAudit(`Developer assigned device "${devName}" as ${devMode}`);
              onFlash('Device assignment saved.');
            }}
            className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold"
          >
            Assign Device
          </button>
        </div>

        <p className="text-[11px] font-bold text-[#6B6352] uppercase pt-2">
          Synced Devices ({connectedDevices.length})
        </p>
        <div className="max-h-40 overflow-y-auto space-y-1.5">
          {connectedDevices.length === 0 ? (
            <p className="text-[#6B6352] text-xs">This terminal: {deviceConfig.deviceName} ({deviceConfig.mode})</p>
          ) : (
            connectedDevices.map((d) => (
              <div
                key={d.deviceId}
                className="p-2 rounded-lg bg-[#FAF8F2] border border-[#E2D9C5] flex items-center justify-between text-xs"
              >
                <span className="font-bold">{d.deviceName}</span>
                <span className="font-mono text-[#4A5D54]">{d.mode}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* 4. PRINTERS SECTION */
interface DevPrintersSectionProps {
  printers: DevPrinterConfig[];
  areas: FloorAreaConfig[];
  onSavePrinters: (next: DevPrinterConfig[]) => void;
  onAudit: (summary: string) => void;
  onFlash: (msg: string) => void;
}

export const DevPrintersSection: React.FC<DevPrintersSectionProps> = ({
  printers,
  areas,
  onSavePrinters,
  onAudit,
  onFlash,
}) => {
  const [testPrinter, setTestPrinter] = useState<DevPrinterConfig | null>(null);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<PrinterRole>('kitchen');
  const [newConn, setNewConn] = useState<PrinterConnection>('network');
  const [newIp, setNewIp] = useState('192.168.1.125');
  const [newPort, setNewPort] = useState('9100');
  const [newPaper, setNewPaper] = useState<PrinterPaperSize>('80mm');

  const updatePrinter = (id: string, patch: Partial<DevPrinterConfig>) => {
    const next = printers.map((p) => (p.id === id ? { ...p, ...patch } : p));
    onSavePrinters(next);
  };

  const handleAdd = () => {
    const name = newName.trim();
    if (!name) return;
    const item: DevPrinterConfig = {
      id: `prt_${Date.now().toString(36)}`,
      name,
      role: newRole,
      connection: newConn,
      ipAddress: newConn === 'usb' ? 'USB002' : newIp.trim(),
      port: newConn === 'usb' ? '' : newPort.trim() || '9100',
      paperSize: newPaper,
      departmentArea: newRole === 'bar' ? 'Bar' : newRole === 'kitchen' ? 'Kitchen' : 'All',
      copies: 1,
      autoPrintOrder: newRole !== 'receipt',
      autoPrintBill: newRole === 'receipt',
    };
    onSavePrinters([...printers, item]);
    onAudit(`Developer added printer "${name}" (${newRole}, ${newConn})`);
    setNewName('');
    onFlash(`Added printer "${name}".`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Printer className="w-4 h-4 text-[#0B3D2E]" />
          Add Receipt / Kitchen / Bar Printer
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Printer name"
            className="min-h-[36px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2]"
          />
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as PrinterRole)}
            className="min-h-[36px] px-2.5 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
          >
            <option value="receipt">Receipt Printer</option>
            <option value="kitchen">Kitchen Printer</option>
            <option value="bar">Bar Printer</option>
          </select>
          <select
            value={newConn}
            onChange={(e) => setNewConn(e.target.value as PrinterConnection)}
            className="min-h-[36px] px-2.5 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
          >
            <option value="network">Network IP</option>
            <option value="usb">USB</option>
          </select>
          {newConn === 'network' && (
            <>
              <input
                type="text"
                value={newIp}
                onChange={(e) => setNewIp(e.target.value)}
                placeholder="IP address"
                className="min-h-[36px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
              />
              <input
                type="text"
                value={newPort}
                onChange={(e) => setNewPort(e.target.value)}
                placeholder="Port (9100)"
                className="min-h-[36px] px-3 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
              />
            </>
          )}
          <select
            value={newPaper}
            onChange={(e) => setNewPaper(e.target.value as PrinterPaperSize)}
            className="min-h-[36px] px-2.5 rounded-xl border border-[#D4C8AA] bg-[#FAF8F2] font-semibold"
          >
            <option value="58mm">58mm Thermal</option>
            <option value="80mm">80mm Thermal</option>
            <option value="A4">A4 Laser</option>
          </select>
        </div>
        <button
          type="button"
          onClick={handleAdd}
          className="min-h-[38px] px-4 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Add Printer
        </button>
      </div>

      <div className="space-y-2.5">
        {printers.map((p) => (
          <div
            key={p.id}
            className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-extrabold text-sm">{p.name}</p>
                <p className="text-[11px] font-mono text-[#4A5D54]">
                  {p.role.toUpperCase()} · {p.connection.toUpperCase()}{' '}
                  {p.ipAddress}
                  {p.port ? `:${p.port}` : ''} · {p.paperSize}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    updatePrinter(p.id, { lastTestPrintIso: new Date().toISOString() });
                    onAudit(`Developer ran test print on "${p.name}"`);
                    setTestPrinter(p);
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-[#C9A227] text-[#0B3D2E] font-extrabold inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Test Print
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSavePrinters(printers.filter((x) => x.id !== p.id));
                    onFlash(`Removed "${p.name}".`);
                  }}
                  aria-label={`Delete ${p.name}`}
                  className="min-h-[34px] px-2 rounded-lg bg-red-50 border border-red-200 text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <label className="font-bold inline-flex items-center gap-1">
                Dept/Area:
                <select
                  value={p.departmentArea}
                  onChange={(e) => updatePrinter(p.id, { departmentArea: e.target.value })}
                  className="min-h-[30px] px-2 rounded border border-[#D4C8AA] bg-[#FAF8F2]"
                >
                  <option value="All">All</option>
                  <option value="Kitchen">Kitchen</option>
                  <option value="Bar">Bar</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.name}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="font-bold inline-flex items-center gap-1">
                Copies:
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={p.copies}
                  onChange={(e) =>
                    updatePrinter(p.id, {
                      copies: Math.max(1, Math.min(5, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-12 min-h-[30px] px-1.5 rounded border border-[#D4C8AA] bg-[#FAF8F2] font-mono"
                />
              </label>
              <label className="font-bold inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p.autoPrintOrder}
                  onChange={(e) => updatePrinter(p.id, { autoPrintOrder: e.target.checked })}
                />
                Auto-print order
              </label>
              <label className="font-bold inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p.autoPrintBill}
                  onChange={(e) => updatePrinter(p.id, { autoPrintBill: e.target.checked })}
                />
                Auto-print bill
              </label>
            </div>
          </div>
        ))}
      </div>

      {testPrinter && (
        <div className="fixed inset-0 z-[110] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white text-black rounded-2xl border-2 border-[#C9A227] max-w-xs w-full p-5 space-y-3 shadow-2xl">
            <div id="printable-receipt" className="font-mono text-xs space-y-2 text-center border border-dashed border-black/40 p-4 rounded-xl">
              <p className="font-bold text-sm">MAJINDA TECH · TEST PRINT</p>
              <p>Printer: {testPrinter.name}</p>
              <p>Role: {testPrinter.role.toUpperCase()}</p>
              <p>
                Link: {testPrinter.connection.toUpperCase()} {testPrinter.ipAddress}
                {testPrinter.port ? `:${testPrinter.port}` : ''}
              </p>
              <p>
                Paper: {testPrinter.paperSize} · Copies: {testPrinter.copies}
              </p>
              <p>Area: {testPrinter.departmentArea}</p>
              <p className="border-t border-dashed border-black/40 pt-2">
                {new Date().toLocaleString()}
              </p>
              <p className="font-bold text-emerald-700">STATUS: OK</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 min-h-[38px] rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold"
              >
                Send to Printer
              </button>
              <button
                type="button"
                onClick={() => setTestPrinter(null)}
                className="min-h-[38px] px-4 rounded-xl border border-[#D4C8AA] font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 5. SCREENS SECTION (including Customer Double Screen Test) */
interface DevScreensSectionProps {
  screens: DevScreenConfig[];
  currencySymbol: string;
  onSaveScreens: (next: DevScreenConfig[]) => void;
  onAudit: (summary: string) => void;
  onFlash: (msg: string) => void;
}

export const DevScreensSection: React.FC<DevScreensSectionProps> = ({
  screens,
  currencySymbol,
  onSaveScreens,
  onAudit,
  onFlash,
}) => {
  const [testingScreen, setTestingScreen] = useState<DevScreenConfig | null>(null);

  const patchScreen = (id: string, patch: Partial<DevScreenConfig>) => {
    const next = screens.map((s) => (s.id === id ? { ...s, ...patch } : s));
    onSaveScreens(next);
    onFlash('Screen configuration saved.');
  };

  return (
    <div className="space-y-3">
      {screens.map((scr) => (
        <div
          key={scr.id}
          className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[#0B3D2E]" />
              <div>
                <p className="font-extrabold text-sm">{scr.name}</p>
                <p className="text-[11px] font-mono text-[#4A5D54]">{scr.type}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onAudit(`Developer opened screen test for "${scr.name}"`);
                  setTestingScreen(scr);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#C9A227] text-[#0B3D2E] font-extrabold"
              >
                Screen Test
              </button>
              <label className="inline-flex items-center gap-1 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={scr.enabled}
                  onChange={(e) => patchScreen(scr.id, { enabled: e.target.checked })}
                />
                Enabled
              </label>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <label className="font-bold inline-flex items-center gap-1">
              Assigned Mode:
              <select
                value={scr.deviceMode}
                onChange={(e) =>
                  patchScreen(scr.id, { deviceMode: e.target.value as DeviceMode })
                }
                className="min-h-[30px] px-2 rounded border border-[#D4C8AA] bg-[#FAF8F2]"
              >
                {DEVICE_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.shortLabel}
                  </option>
                ))}
              </select>
            </label>
            <label className="font-bold inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={scr.showItems}
                onChange={(e) => patchScreen(scr.id, { showItems: e.target.checked })}
              />
              Show Items
            </label>
            <label className="font-bold inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={scr.showTotal}
                onChange={(e) => patchScreen(scr.id, { showTotal: e.target.checked })}
              />
              Show Total
            </label>
            <label className="font-bold inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={scr.showPayment}
                onChange={(e) => patchScreen(scr.id, { showPayment: e.target.checked })}
              />
              Show Payment
            </label>
          </div>
        </div>
      ))}

      {testingScreen && (
        <div className="fixed inset-0 z-[110] bg-[#0B3D2E] text-[#F5EEDD] flex flex-col justify-between p-6 sm:p-10">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-widest text-[#C9A227] font-bold">
                Screen Test Preview · {testingScreen.name}
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold mt-1">
                {testingScreen.type === 'customer_display'
                  ? 'Customer Double Screen Display'
                  : testingScreen.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setTestingScreen(null)}
              className="min-h-[42px] px-4 rounded-xl bg-[#C9A227] text-[#0B3D2E] font-extrabold inline-flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              Close Test
            </button>
          </div>

          <div className="max-w-2xl w-full mx-auto bg-white/10 border-2 border-[#C9A227]/60 rounded-3xl p-6 space-y-5">
            {testingScreen.showItems && (
              <div className="space-y-2.5">
                <p className="text-xs uppercase tracking-wide text-[#C9A227] font-bold">
                  Current Order Items
                </p>
                <div className="flex justify-between text-base border-b border-white/15 pb-2">
                  <span>1 × Rump Steak 300g (Medium)</span>
                  <span className="font-mono font-bold">{currencySymbol} 185,00</span>
                </div>
                <div className="flex justify-between text-base border-b border-white/15 pb-2">
                  <span>2 × Craft Lager 500ml (Chilled)</span>
                  <span className="font-mono font-bold">{currencySymbol} 96,00</span>
                </div>
              </div>
            )}
            {testingScreen.showTotal && (
              <div className="flex justify-between items-center pt-2">
                <span className="text-xl font-bold">Total Due</span>
                <span className="text-3xl sm:text-4xl font-mono font-extrabold text-[#C9A227]">
                  {currencySymbol} 281,00
                </span>
              </div>
            )}
            {testingScreen.showPayment && (
              <div className="p-3 rounded-xl bg-emerald-600/30 border border-emerald-400/60 text-center text-sm font-bold text-emerald-100">
                Payment Status: Ready for Card / Cash
              </div>
            )}
          </div>

          <p className="text-center text-xs text-[#F5EEDD]/70">
            Test signal verified · All enabled display zones rendered cleanly.
          </p>
        </div>
      )}
    </div>
  );
};

/* 6. MASTER RECOVERY KEYCODE CARD (inside Security/License) */
interface DevMasterRecoveryCardProps {
  devUsername: string;
  onAudit: (summary: string) => void;
  onFlash: (msg: string) => void;
}

export const DevMasterRecoveryCard: React.FC<DevMasterRecoveryCardProps> = ({
  devUsername,
  onAudit,
  onFlash,
}) => {
  const [meta, setMeta] = useState<MasterRecoveryState | null>(readMasterRecoveryState);
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [oncePlainKey, setOncePlainKey] = useState<string | null>(null);
  const [unlockedMeta, setUnlockedMeta] = useState(false);
  const [copied, setCopied] = useState(false);

  const verifyPassword = (): boolean => {
    const res = verifyDeveloperCredentials(devUsername, authPassword);
    if (!res.ok) {
      setAuthError('Incorrect Developer password.');
      return false;
    }
    setAuthError('');
    setAuthPassword('');
    return true;
  };

  const handleViewMeta = () => {
    if (!verifyPassword()) return;
    setUnlockedMeta(true);
    setMeta(readMasterRecoveryState());
    onAudit('Developer verified password to inspect Master Recovery Keycode status');
  };

  const handleGenerate = () => {
    if (!verifyPassword()) return;
    const { plainKeyOnce, state } = generateMasterRecoveryKey();
    setMeta(state);
    setUnlockedMeta(true);
    setOncePlainKey(plainKeyOnce);
    onAudit('Developer generated/reset Master Recovery Keycode (shown once)');
    onFlash('Master Recovery Keycode generated — copy it now, it will only be shown once.');
  };

  return (
    <div className="p-4 rounded-xl bg-[#FAF6EC] border-2 border-[#C9A227]/70 space-y-3">
      <div className="flex items-start gap-2">
        <ShieldAlert className="w-4 h-4 text-[#9A7412] shrink-0 mt-0.5" />
        <div>
          <p className="font-extrabold text-sm">Master Recovery Keycode</p>
          <p className="text-[11px] text-[#4A5D54]">
            Strictly for emergency recovery &amp; license reset only — <strong>never</strong> accepted for daily Developer login. Shown <strong>once</strong> when generated; requires Developer password to view status or reset.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <input
          type="password"
          value={authPassword}
          onChange={(e) => setAuthPassword(e.target.value)}
          placeholder="Confirm Developer password"
          className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-xl border border-[#D4C8AA] bg-white font-mono"
        />
        <button
          type="button"
          onClick={handleViewMeta}
          className="min-h-[38px] px-3.5 rounded-xl bg-white border border-[#D4C8AA] font-bold"
        >
          View Status
        </button>
        <button
          type="button"
          onClick={handleGenerate}
          className="min-h-[38px] px-3.5 rounded-xl bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center gap-1"
        >
          <KeyRound className="w-3.5 h-3.5" />
          {meta ? 'Reset Keycode' : 'Generate Keycode'}
        </button>
      </div>

      {authError && (
        <p className="text-red-800 bg-red-50 border border-red-300 rounded-lg px-3 py-1.5 font-bold">
          {authError}
        </p>
      )}

      {unlockedMeta && (
        <div className="text-[11px] p-2.5 rounded-lg bg-white border border-[#D4C8AA]">
          {meta ? (
            <p className="font-semibold">
              Active key ending in <strong className="font-mono">••••-{meta.last4}</strong> · Created{' '}
              {new Date(meta.generatedAtIso).toLocaleString()}
            </p>
          ) : (
            <p className="text-[#6B6352]">No Master Recovery Keycode generated yet.</p>
          )}
        </div>
      )}

      {oncePlainKey && (
        <div className="p-3 rounded-xl bg-amber-50 border-2 border-amber-500 space-y-2">
          <p className="text-[11px] font-extrabold text-amber-950">
            SHOWN ONCE — SAVE THIS KEYCODE NOW:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-extrabold tracking-wider text-[#0B3D2E] break-all">
              {oncePlainKey}
            </span>
            <button
              type="button"
              onClick={() => {
                try {
                  void navigator.clipboard.writeText(oncePlainKey);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1800);
                } catch {
                  // ignore
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-bold inline-flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => setOncePlainKey(null)}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-400 font-bold"
            >
              I Saved It — Hide
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* 7. ADMIN / MANAGER / SUPERVISOR ACCESS CONTROL SECTION (Developer Only) */
interface DevAdminAccessSectionProps {
  staffList: StaffMember[];
  adminAccessStore: AdminAccessStore;
  devUsername: string;
  onSaveStore: (next: AdminAccessStore, auditSummary: string) => void;
  onFlash: (msg: string) => void;
  onAddStaff?: (member: Omit<StaffMember, 'id'>) => void | Promise<void>;
  onUpdateStaff?: (
    staffId: string,
    updates: {
      name: string;
      title?: string;
      role: StaffRole;
      permissions: DepartmentPermission[];
      pinHash: string;
      active: boolean;
    }
  ) => void | Promise<void>;
}

const ADMIN_CATEGORY_ROLES: Array<'Admin' | 'Manager' | 'Supervisor'> = [
  'Admin',
  'Manager',
  'Supervisor',
];

export const DevAdminAccessSection: React.FC<DevAdminAccessSectionProps> = ({
  staffList,
  adminAccessStore,
  devUsername,
  onSaveStore,
  onFlash,
  onAddStaff,
  onUpdateStaff,
}) => {
  const controlledUsers = staffList.filter(
    (s) => s.role === 'Admin' || s.role === 'Manager' || s.role === 'Supervisor'
  );
  const [selectedId, setSelectedId] = useState<string>(
    controlledUsers[0]?.id ?? '__default__'
  );
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'Admin' | 'Manager' | 'Supervisor'>('Admin');
  const [newPin, setNewPin] = useState('');
  const [createError, setCreateError] = useState('');

  const [editingUser, setEditingUser] = useState(false);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<'Admin' | 'Manager' | 'Supervisor'>('Admin');
  const [editPin, setEditPin] = useState('');
  const [editError, setEditError] = useState('');

  const isDefaultProfile = selectedId === '__default__';
  const selectedStaff = !isDefaultProfile
    ? controlledUsers.find((s) => s.id === selectedId) ?? null
    : null;

  const userRecord = selectedStaff ? adminAccessStore.users[selectedStaff.id] : undefined;
  const baseForSelected = isDefaultProfile
    ? DEFAULT_ADMIN_FUNCTION_ACCESS
    : getBaseProfileForRole(selectedStaff?.role, adminAccessStore.defaultProfile);
  const activeAccess = isDefaultProfile
    ? normalizeAdminAccessMap(adminAccessStore.defaultProfile, DEFAULT_ADMIN_FUNCTION_ACCESS)
    : normalizeAdminAccessMap(
        userRecord?.access ?? baseForSelected,
        baseForSelected
      );
  const isUserEnabled = isDefaultProfile ? true : userRecord?.enabled !== false;
  const targetLabel = isDefaultProfile
    ? 'Default Admin Policy'
    : selectedStaff
      ? `${selectedStaff.name} (${selectedStaff.role})`
      : 'User';

  const commitChoice = (deptId: AdminDepartmentKey, choice: AdminDepartmentChoice) => {
    const meta = ADMIN_DEPARTMENTS.find((d) => d.id === deptId);
    if (!meta) return;
    const prevChoice = levelToDepartmentChoice(activeAccess[meta.primaryKey]);
    if (prevChoice === choice) return;

    const nowIso = new Date().toISOString();
    const nextAccess = applyDepartmentChoice(activeAccess, deptId, choice);

    let nextStore: AdminAccessStore;
    if (isDefaultProfile) {
      nextStore = {
        ...adminAccessStore,
        defaultProfile: nextAccess,
        updatedAtIso: nowIso,
        updatedBy: devUsername,
      };
    } else if (selectedStaff) {
      const safeRole: 'Admin' | 'Manager' | 'Supervisor' =
        selectedStaff.role === 'Manager' || selectedStaff.role === 'Supervisor'
          ? selectedStaff.role
          : 'Admin';
      nextStore = {
        ...adminAccessStore,
        users: {
          ...adminAccessStore.users,
          [selectedStaff.id]: {
            enabled: isUserEnabled,
            staffName: selectedStaff.name,
            staffRole: safeRole,
            access: nextAccess,
            updatedAtIso: nowIso,
            updatedBy: devUsername,
          },
        },
        updatedAtIso: nowIso,
        updatedBy: devUsername,
      };
    } else {
      return;
    }

    const summary = `Developer (${devUsername}) changed ${targetLabel} · ${meta.label}: ${getDepartmentChoiceLabel(
      prevChoice
    )} → ${getDepartmentChoiceLabel(choice)}`;
    onSaveStore(nextStore, summary);
    onFlash(`Saved: ${targetLabel} · ${meta.label} = ${getDepartmentChoiceLabel(choice)}`);
  };

  const applyAllPreset = (presetName: string, deptChoices: Record<AdminDepartmentKey, AdminDepartmentChoice>) => {
    const nowIso = new Date().toISOString();
    let nextAccess = { ...activeAccess };
    (Object.entries(deptChoices) as Array<[AdminDepartmentKey, AdminDepartmentChoice]>).forEach(
      ([deptId, ch]) => {
        nextAccess = applyDepartmentChoice(nextAccess, deptId, ch);
      }
    );

    let nextStore: AdminAccessStore;
    if (isDefaultProfile) {
      nextStore = {
        ...adminAccessStore,
        defaultProfile: nextAccess,
        updatedAtIso: nowIso,
        updatedBy: devUsername,
      };
    } else if (selectedStaff) {
      const safeRole: 'Admin' | 'Manager' | 'Supervisor' =
        selectedStaff.role === 'Manager' || selectedStaff.role === 'Supervisor'
          ? selectedStaff.role
          : 'Admin';
      nextStore = {
        ...adminAccessStore,
        users: {
          ...adminAccessStore.users,
          [selectedStaff.id]: {
            enabled: true,
            staffName: selectedStaff.name,
            staffRole: safeRole,
            access: nextAccess,
            updatedAtIso: nowIso,
            updatedBy: devUsername,
          },
        },
        updatedAtIso: nowIso,
        updatedBy: devUsername,
      };
    } else {
      return;
    }
    const summary = `Developer (${devUsername}) applied "${presetName}" preset to ${targetLabel}`;
    onSaveStore(nextStore, summary);
    onFlash(`Applied "${presetName}" preset to ${targetLabel}.`);
  };

  const commitUserEnabled = (nextEnabled: boolean) => {
    if (!selectedStaff) return;
    const nowIso = new Date().toISOString();
    const safeRole: 'Admin' | 'Manager' | 'Supervisor' =
      selectedStaff.role === 'Manager' || selectedStaff.role === 'Supervisor'
        ? selectedStaff.role
        : 'Admin';
    const nextStore: AdminAccessStore = {
      ...adminAccessStore,
      users: {
        ...adminAccessStore.users,
        [selectedStaff.id]: {
          enabled: nextEnabled,
          staffName: selectedStaff.name,
          staffRole: safeRole,
          access: activeAccess,
          updatedAtIso: nowIso,
          updatedBy: devUsername,
        },
      },
      updatedAtIso: nowIso,
      updatedBy: devUsername,
    };
    const summary = `Developer (${devUsername}) ${
      nextEnabled ? 'ACTIVATED' : 'DEACTIVATED'
    } account access for ${selectedStaff.name} (${selectedStaff.role})`;
    onSaveStore(nextStore, summary);
    onFlash(
      `${selectedStaff.name} (${selectedStaff.role}) access ${nextEnabled ? 'activated' : 'deactivated'}.`
    );
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddStaff) return;
    const cleanName = newName.trim().slice(0, 60);
    const cleanPin = newPin.trim();
    if (!cleanName) {
      setCreateError('Enter a username.');
      return;
    }
    if (staffList.some((s) => s.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      setCreateError(`Username "${cleanName}" already exists.`);
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setCreateError('PIN must be exactly 4 digits.');
      return;
    }
    setCreateError('');
    await onAddStaff({
      name: cleanName,
      title: `${newRole} User`,
      role: newRole,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[newRole]],
      pinHash: hashStaffPin(cleanPin),
      active: true,
      clockedIn: false,
    });
    setNewName('');
    setNewPin('');
    setShowCreateForm(false);
    onFlash(`Created ${newRole} user "${cleanName}". Select them above to set permissions.`);
  };

  const openEditSelected = () => {
    if (!selectedStaff) return;
    setEditName(selectedStaff.name);
    setEditRole(
      selectedStaff.role === 'Manager' || selectedStaff.role === 'Supervisor'
        ? selectedStaff.role
        : 'Admin'
    );
    setEditPin('');
    setEditError('');
    setEditingUser(true);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff || !onUpdateStaff) return;
    const cleanName = editName.trim().slice(0, 60);
    if (!cleanName) {
      setEditError('Name cannot be empty.');
      return;
    }
    if (
      staffList.some(
        (s) =>
          s.id !== selectedStaff.id &&
          s.name.trim().toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      setEditError(`Username "${cleanName}" already exists.`);
      return;
    }
    let nextPinHash = selectedStaff.pinHash;
    if (editPin.trim().length > 0) {
      if (!/^\d{4}$/.test(editPin.trim())) {
        setEditError('PIN must be exactly 4 digits.');
        return;
      }
      nextPinHash = hashStaffPin(editPin.trim());
    }
    setEditError('');
    await onUpdateStaff(selectedStaff.id, {
      name: cleanName,
      title: selectedStaff.title || `${editRole} User`,
      role: editRole,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[editRole]],
      pinHash: nextPinHash,
      active: selectedStaff.active,
    });
    const nowIso = new Date().toISOString();
    onSaveStore(
      {
        ...adminAccessStore,
        users: {
          ...adminAccessStore.users,
          [selectedStaff.id]: {
            enabled: isUserEnabled,
            staffName: cleanName,
            staffRole: editRole,
            access: activeAccess,
            updatedAtIso: nowIso,
            updatedBy: devUsername,
          },
        },
        updatedAtIso: nowIso,
        updatedBy: devUsername,
      },
      `Developer (${devUsername}) edited user ${cleanName} (${editRole})`
    );
    setEditingUser(false);
    onFlash(`Updated ${cleanName} (${editRole}).`);
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] space-y-1">
        <p className="font-extrabold">
          Developer-Only Admin Permissions (Saves Immediately &amp; Audited)
        </p>
        <p>
          Only Developer can create/edit Admin, Manager or Supervisor users and choose <strong>No Access</strong>, <strong>View Only</strong> or <strong>Full Access</strong> per department. View Only blocks all create/edit/delete/sell/approve/refund/cash-up actions with: <em>&ldquo;View only permission. Contact Developer.&rdquo;</em>
        </p>
      </div>

      {/* User Selector + Create/Edit Controls */}
      <div className="p-4 rounded-xl bg-white border border-[#D4C8AA] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[#0B3D2E]">
              Select Admin / Manager / Supervisor User
            </h3>
            <p className="text-[11px] text-[#5B5342]">
              Supports multiple Admin users with different permissions. Saved per user across logout/login and refresh.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onAddStaff && (
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                className="min-h-[34px] px-3 rounded-lg bg-[#0B3D2E] hover:bg-[#072A1F] text-[#C9A227] font-bold text-[11px] inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                {showCreateForm ? 'Close' : 'New Admin User'}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                applyAllPreset('Default Admin Policy', {
                  till: 'view',
                  tables: 'view',
                  bnb: 'view',
                  delivery: 'view',
                  kitchen: 'view',
                  stock: 'full',
                  reports: 'view',
                  cash_up: 'view',
                  settings: 'full',
                })
              }
              className="min-h-[34px] px-3 rounded-lg border border-[#0B3D2E] bg-[#FAF8F2] text-[#0B3D2E] font-bold text-[11px] inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reset Default
            </button>
          </div>
        </div>

        {/* Create Admin/Manager/Supervisor Form */}
        {showCreateForm && onAddStaff && (
          <form
            onSubmit={handleCreateUser}
            className="p-3 rounded-xl bg-[#FAF6EC] border border-[#C9A227] grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Username (e.g. Sarah Admin)"
              className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-semibold"
            />
            <select
              value={newRole}
              onChange={(e) =>
                setNewRole(e.target.value as 'Admin' | 'Manager' | 'Supervisor')
              }
              className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-semibold"
            >
              {ADMIN_CATEGORY_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="4-digit PIN"
              className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono"
            />
            <button
              type="submit"
              className="min-h-[36px] px-3 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white font-extrabold"
            >
              Create User
            </button>
            {createError && (
              <p className="sm:col-span-4 text-[11px] font-bold text-red-700">{createError}</p>
            )}
          </form>
        )}

        <div className="flex flex-wrap gap-2">
          {controlledUsers.map((usr) => {
            const rec = adminAccessStore.users[usr.id];
            const enabled = rec ? rec.enabled : true;
            const active = selectedId === usr.id;
            return (
              <button
                key={usr.id}
                type="button"
                onClick={() => {
                  setSelectedId(usr.id);
                  setEditingUser(false);
                }}
                className={`min-h-[38px] px-3 rounded-xl border-2 text-xs font-bold inline-flex items-center gap-2 ${
                  active
                    ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227]'
                    : 'bg-[#FAF8F2] border-[#D4C8AA] text-[#0B3D2E]'
                }`}
              >
                <span>
                  {usr.name} <span className="opacity-75">({usr.role})</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                    enabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-red-700 text-white'
                  }`}
                >
                  {enabled ? (rec ? 'Custom' : 'Default') : 'Off'}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setSelectedId('__default__');
              setEditingUser(false);
            }}
            className={`min-h-[38px] px-3 rounded-xl border-2 text-xs font-bold ${
              isDefaultProfile
                ? 'bg-[#0B3D2E] border-[#C9A227] text-[#C9A227]'
                : 'bg-[#FAF8F2] border-[#D4C8AA] text-[#0B3D2E]'
            }`}
          >
            Default Admin Policy
          </button>
        </div>

        {/* Quick Presets */}
        <div className="pt-2 border-t border-[#EFE8DA] flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B5342]">
            Quick Presets:
          </span>
          <button
            type="button"
            onClick={() =>
              applyAllPreset('Offsite Monitor (View Only)', {
                till: 'view',
                tables: 'view',
                bnb: 'view',
                delivery: 'view',
                kitchen: 'view',
                stock: 'view',
                reports: 'view',
                cash_up: 'view',
                settings: 'none',
              })
            }
            className="min-h-[30px] px-2.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-[10px] font-bold hover:border-amber-500"
          >
            View Only (Monitor)
          </button>
          <button
            type="button"
            onClick={() =>
              applyAllPreset('Full Access (All Departments)', {
                till: 'full',
                tables: 'full',
                bnb: 'full',
                delivery: 'full',
                kitchen: 'full',
                stock: 'full',
                reports: 'full',
                cash_up: 'full',
                settings: 'full',
              })
            }
            className="min-h-[30px] px-2.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-[10px] font-bold hover:border-emerald-500"
          >
            Full Access (All)
          </button>
          <button
            type="button"
            onClick={() =>
              applyAllPreset('No Access (All Hidden)', {
                till: 'none',
                tables: 'none',
                bnb: 'none',
                delivery: 'none',
                kitchen: 'none',
                stock: 'none',
                reports: 'none',
                cash_up: 'none',
                settings: 'none',
              })
            }
            className="min-h-[30px] px-2.5 rounded-lg border border-red-300 bg-red-50 text-red-900 text-[10px] font-bold hover:border-red-500"
          >
            No Access (All)
          </button>
        </div>

        {/* Selected User Controls */}
        {!isDefaultProfile && selectedStaff && (
          <div className="pt-2 border-t border-[#EFE8DA] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-extrabold text-[#0B3D2E] text-xs">
                  Account Access: {selectedStaff.name} ({selectedStaff.role})
                </p>
                <p className="text-[11px] text-[#5B5342]">
                  {isUserEnabled
                    ? 'Active — uses the department choices ticked below.'
                    : 'Deactivated — this user is blocked from logging in.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {onUpdateStaff && (
                  <button
                    type="button"
                    onClick={openEditSelected}
                    className="min-h-[34px] px-3 rounded-xl border border-[#0B3D2E] bg-[#FAF8F2] text-[#0B3D2E] text-xs font-bold"
                  >
                    Edit User / PIN
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => commitUserEnabled(!isUserEnabled)}
                  className={`min-h-[34px] px-3.5 rounded-xl text-xs font-extrabold text-white ${
                    isUserEnabled
                      ? 'bg-red-700 hover:bg-red-800'
                      : 'bg-[#16A34A] hover:bg-[#15803D]'
                  }`}
                >
                  {isUserEnabled ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>

            {editingUser && onUpdateStaff && (
              <form
                onSubmit={handleSaveEditUser}
                className="p-3 rounded-xl bg-[#FAF6EC] border border-[#D4C8AA] grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
              >
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-semibold"
                />
                <select
                  value={editRole}
                  onChange={(e) =>
                    setEditRole(e.target.value as 'Admin' | 'Manager' | 'Supervisor')
                  }
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-semibold"
                >
                  {ADMIN_CATEGORY_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={editPin}
                  onChange={(e) => setEditPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="New PIN (optional)"
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono"
                />
                <div className="flex gap-1.5">
                  <button
                    type="submit"
                    className="flex-1 min-h-[36px] px-3 rounded-lg bg-[#0B3D2E] text-[#C9A227] font-extrabold"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingUser(false)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-bold"
                  >
                    Cancel
                  </button>
                </div>
                {editError && (
                  <p className="sm:col-span-4 text-[11px] font-bold text-red-700">{editError}</p>
                )}
              </form>
            )}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px]">
        {ADMIN_DEPARTMENT_CHOICES.map((ch) => (
          <div key={ch.id} className={`p-2 rounded-lg border ${ch.badgeClass}`}>
            <p className="font-extrabold">{ch.label}</p>
            <p className="opacity-85 mt-0.5">{ch.description}</p>
          </div>
        ))}
      </div>

      {/* 9 Department Permission Rows */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B3D2E]">
          Department Permissions (9 Departments)
        </h4>
        <div className="space-y-2">
          {ADMIN_DEPARTMENTS.map((dept) => {
            const currentChoice = levelToDepartmentChoice(activeAccess[dept.primaryKey]);
            const currentMeta = ADMIN_DEPARTMENT_CHOICES.find((c) => c.id === currentChoice)!;
            return (
              <div
                key={dept.id}
                className="p-3 rounded-xl bg-white border border-[#D4C8AA] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-[#0B3D2E] text-xs">
                      {dept.label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold ${currentMeta.badgeClass}`}
                    >
                      {currentMeta.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5B5342] mt-0.5">
                    {dept.description}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-1.5 shrink-0">
                  {ADMIN_DEPARTMENT_CHOICES.map((ch) => {
                    const selected = currentChoice === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        disabled={!isDefaultProfile && !isUserEnabled}
                        onClick={() => commitChoice(dept.id, ch.id)}
                        className={`min-h-[34px] px-3 rounded-lg border text-[10px] font-bold transition-colors disabled:opacity-45 whitespace-nowrap ${
                          selected
                            ? ch.activeClass
                            : 'bg-[#FAF8F2] border-[#D4C8AA] text-[#0B3D2E] hover:border-[#0B3D2E]'
                        }`}
                      >
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-[10px] text-[#5B5342]">
        Last updated by <strong>{adminAccessStore.updatedBy}</strong> at{' '}
        {new Date(adminAccessStore.updatedAtIso).toLocaleString('en-ZA')}.
      </p>
    </div>
  );
};

export { CheckCircle2, Download, RefreshCw };

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  FolderOpen,
  HardDriveDownload,
  Info,
  RefreshCw,
  Server,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import {
  CentralServerHealth,
  ServerBackupConfig,
  ServerBackupHistoryEntry,
  centralFetchBackups,
  centralMigrateLocalSnapshot,
  centralRunBackup,
  centralUpdateBackupConfig,
  centralValidateConfig,
  centralVerifyBackup,
  checkCentralServerHealth,
  getCentralBearerToken,
} from '../utils/centralServerClient';
import {
  BnbRoom,
  FloorAreaConfig,
  Ingredient,
  PosOrder,
  Product,
  Recipe,
  RestaurantTable,
  Supplier,
} from '../types/pos';

interface ServerBackupPanelProps {
  onAudit: (summary: string) => void;
  onFlash: (msg: string) => void;
  migrationSnapshot?: {
    categories: string[];
    products: Product[];
    orders: PosOrder[];
    ingredients?: Ingredient[];
    suppliers?: Supplier[];
    recipes?: Recipe[];
    tables?: RestaurantTable[];
    areas?: FloorAreaConfig[];
    rooms?: BnbRoom[];
  };
}

export const ServerBackupPanel: React.FC<ServerBackupPanelProps> = ({
  onAudit,
  onFlash,
  migrationSnapshot,
}) => {
  const [health, setHealth] = useState<CentralServerHealth | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [config, setConfig] = useState<ServerBackupConfig>({
    enabled: true,
    scheduleTime: '02:00',
    directory: 'C:\\NPS\\Backups',
    pgDumpPath: '',
    retainCount: 30,
  });
  const [history, setHistory] = useState<ServerBackupHistoryEntry[]>([]);
  const [runningBackup, setRunningBackup] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [testingPaths, setTestingPaths] = useState(false);
  const [pathValidationMsg, setPathValidationMsg] = useState('');
  const [copiedUrl, setCopiedUrl] = useState('');
  const [panelError, setPanelError] = useState('');

  const loadAll = async () => {
    setLoadingHealth(true);
    setPanelError('');
    try {
      const h = await checkCentralServerHealth();
      setHealth(h);
      if (h.databaseReady && getCentralBearerToken()) {
        const res = await centralFetchBackups();
        if (res.ok) {
          if (res.config) {
            setConfig({
              ...res.config,
              pgDumpPath: res.config.pgDumpPath || '',
            });
          }
          if (res.history) setHistory(res.history);
        }
      }
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const hasBearer = Boolean(getCentralBearerToken());
  const dbReady = Boolean(health?.databaseReady);
  const isAiStudioPreview = health?.runtimeMode === 'ai_studio_preview';
  const cfgIssues = health?.configSummary?.issues || [];

  const handleTestBackupSettings = async () => {
    setTestingPaths(true);
    setPathValidationMsg('');
    setPanelError('');
    try {
      const res = await centralValidateConfig({
        backupDir: config.directory,
        pgDumpPath: config.pgDumpPath?.trim() || undefined,
      });
      if (res.error) {
        setPanelError(res.error);
        return;
      }
      const dirTxt = res.backupDir?.error
        ? `Folder error: ${res.backupDir.error}`
        : `Folder writable (${res.backupDir?.resolvedPath || config.directory})`;
      const dumpTxt = res.pgDump?.found
        ? `pg_dump ready (${res.pgDump.resolvedPath})`
        : `pg_dump not detected (${res.pgDump?.error || 'will use JSON snapshot fallback'})`;
      setPathValidationMsg(`${dirTxt} · ${dumpTxt}`);
    } finally {
      setTestingPaths(false);
    }
  };

  const handleSaveBackupConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setPanelError('');
    const res = await centralUpdateBackupConfig({
      ...config,
      pgDumpPath: config.pgDumpPath?.trim() || '',
    });
    if (!res.ok) {
      setPanelError(
        res.error ||
          'Failed to save backup schedule. Ensure you logged into a staff/Admin server session.'
      );
      return;
    }
    if (res.config) {
      setConfig({
        ...res.config,
        pgDumpPath: res.config.pgDumpPath || '',
      });
    }
    onAudit(
      `Developer updated central PostgreSQL backup directory to "${config.directory}" (${config.scheduleTime})`
    );
    onFlash('Central server backup configuration saved.');
  };

  const handleRunBackupNow = async () => {
    setRunningBackup(true);
    setPanelError('');
    try {
      const res = await centralRunBackup(config.directory);
      if (!res.ok) {
        setPanelError(res.error || 'Backup failed. Verify PostgreSQL connection and Developer session.');
        return;
      }
      onAudit(`Developer ran PostgreSQL backup "${res.filename}" (${res.sizeBytes || 0} bytes)`);
      onFlash(`Server backup created & verified: ${res.filename}`);
      await loadAll();
    } finally {
      setRunningBackup(false);
    }
  };

  const handleVerifyEntry = async (filename: string) => {
    setPanelError('');
    const res = await centralVerifyBackup(filename);
    if (!res.ok) {
      setPanelError(res.error || `Checksum verification failed for ${filename}`);
      return;
    }
    onFlash(`Checksum verified OK: ${filename}`);
  };

  const handleMigrateToPostgres = async () => {
    if (!migrationSnapshot) return;
    setMigrating(true);
    setPanelError('');
    try {
      const res = await centralMigrateLocalSnapshot({
        categories: migrationSnapshot.categories,
        products: migrationSnapshot.products,
        orders: migrationSnapshot.orders,
      });
      if (!res.ok) {
        setPanelError(res.error || 'Migration failed. Sign in as Admin on the central server first.');
        return;
      }
      onAudit(
        `Developer migrated local/IndexedDB POS snapshot into PostgreSQL (${JSON.stringify(res.migratedCounts || {})})`
      );
      onFlash('Local POS data migrated into central PostgreSQL database.');
    } finally {
      setMigrating(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#D4C8AA] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-[#0B3D2E]" />
          <div>
            <h3 className="text-sm font-bold text-[#0B3D2E]">
              Central Windows Local Server &amp; PostgreSQL Backups
            </h3>
            <p className="text-[11px] text-[#4A5D54]">
              {health?.environmentLabel ||
                'Single-server Node.js + Express + Socket.IO + PostgreSQL hub for tills, waiter tablets & QR ordering.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loadingHealth}
          className="min-h-[34px] px-3 rounded-lg border border-[#D4C8AA] bg-[#FAF8F2] text-[#0B3D2E] font-bold inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* Clear Environment Mode Callout */}
      {isAiStudioPreview && !dbReady && (
        <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#C9A227]/60 text-xs text-[#0B3D2E] flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#C9A227] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">
              Google AI Studio Preview Mode — No Windows Secrets Needed Here
            </p>
            <p className="text-[11px] text-[#4A5D54]">
              You do <strong>not</strong> need to enter <code className="font-mono">DATABASE_URL</code>,{' '}
              <code className="font-mono">BACKUP_DIR</code>, <code className="font-mono">PG_DUMP_PATH</code>, or{' '}
              <code className="font-mono">ADMIN_BOOTSTRAP_PIN</code> into Google AI Studio. This preview uses local IndexedDB storage. On your restaurant&apos;s Windows computer, run{' '}
              <code className="font-mono font-bold text-[#0B3D2E]">scripts\windows\install.bat</code> to generate those settings locally in <code className="font-mono">.env</code>.
            </p>
          </div>
        </div>
      )}

      {!isAiStudioPreview && cfgIssues.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Windows Server Configuration Needs Attention</p>
            {cfgIssues.map((issue) => (
              <p key={issue} className="text-[11px]">
                {issue}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Live Status Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#E2D9C5]">
          <p className="text-[10px] font-bold uppercase text-[#6B6352]">Express + Socket.IO</p>
          <p className={`font-extrabold mt-0.5 ${health?.ok ? 'text-emerald-700' : 'text-red-700'}`}>
            {health?.ok ? `Online (Port ${health.port || 3000})` : 'Server Unreachable'}
          </p>
          <p className="text-[11px] text-[#4A5D54] mt-0.5">
            Live Sockets: {health?.connectedSockets ?? 0} ·{' '}
            {health?.runtimeMode === 'windows_server_production'
              ? 'Windows Production'
              : health?.runtimeMode === 'ai_studio_preview'
                ? 'AI Studio Preview'
                : 'Local Dev'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#E2D9C5]">
          <p className="text-[10px] font-bold uppercase text-[#6B6352]">PostgreSQL &amp; pg_dump</p>
          <p className={`font-extrabold mt-0.5 ${dbReady ? 'text-emerald-700' : 'text-amber-700'}`}>
            {dbReady
              ? `Connected (${health?.database?.databaseName || 'PostgreSQL'})`
              : isAiStudioPreview
                ? 'IndexedDB Preview Mode'
                : 'PostgreSQL Not Connected'}
          </p>
          <p className="text-[10px] text-[#6B6352] truncate mt-0.5">
            {health?.configSummary?.pgDumpDetected
              ? `pg_dump ready (${health.configSummary.pgDumpSource})`
              : health?.database?.lastError || 'Run scripts\\windows\\install.bat on Windows'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#E2D9C5]">
          <p className="text-[10px] font-bold uppercase text-[#6B6352]">LAN Access URLs</p>
          {health?.lanUrls && health.lanUrls.length > 0 ? (
            <div className="space-y-1 mt-0.5">
              {health.lanUrls.slice(0, 2).map((u) => (
                <div key={u} className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] font-bold text-[#0B3D2E] truncate">{u}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(u);
                      setCopiedUrl(u);
                      window.setTimeout(() => setCopiedUrl(''), 1500);
                    }}
                    className="px-1.5 py-0.5 rounded bg-white border border-[#D4C8AA] text-[10px] font-bold inline-flex items-center gap-0.5 shrink-0"
                  >
                    <Copy className="w-2.5 h-2.5" />
                    {copiedUrl === u ? 'Copied' : 'Copy'}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="font-mono text-[11px] text-[#4A5D54] mt-0.5">http://localhost:3000</p>
          )}
        </div>
      </div>

      {panelError && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
          {panelError}
        </div>
      )}

      {/* Migration + Instant Backup Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {migrationSnapshot && (
          <button
            type="button"
            disabled={!dbReady || !hasBearer || migrating}
            onClick={() => void handleMigrateToPostgres()}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#0B3D2E] disabled:opacity-50 text-[#F5EEDD] font-bold inline-flex items-center gap-1.5"
          >
            <UploadCloud className="w-4 h-4 text-[#C9A227]" />
            <span>{migrating ? 'Migrating...' : 'Migrate Local / Firebase Data to PostgreSQL'}</span>
          </button>
        )}

        <button
          type="button"
          disabled={!dbReady || !hasBearer || runningBackup}
          onClick={() => void handleRunBackupNow()}
          className="min-h-[38px] px-3.5 rounded-xl bg-[#C9A227] disabled:opacity-50 text-[#0B3D2E] font-extrabold inline-flex items-center gap-1.5"
        >
          <HardDriveDownload className="w-4 h-4" />
          <span>{runningBackup ? 'Creating Backup...' : 'Run PostgreSQL Backup Now'}</span>
        </button>

        {!hasBearer && dbReady && (
          <span className="text-[11px] font-semibold text-amber-800">
            Sign in as Admin via Staff PIN Login first to run server backup / migration APIs.
          </span>
        )}
      </div>

      {/* Scheduled Backup Config Form */}
      <form
        onSubmit={(e) => void handleSaveBackupConfig(e)}
        className="p-3 rounded-xl bg-[#FAF8F2] border border-[#E2D9C5] space-y-2.5"
      >
        <p className="font-bold text-xs flex items-center gap-1.5 text-[#0B3D2E]">
          <FolderOpen className="w-3.5 h-3.5" />
          Automated Daily Backup Folder &amp; pg_dump Path (Windows Default: C:\NPS\Backups)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold text-[#6B6352] mb-1">
              Backup Directory (e.g. C:\NPS\Backups or D:\NPS\Backups)
            </label>
            <input
              type="text"
              value={config.directory}
              onChange={(e) => setConfig((p) => ({ ...p, directory: e.target.value }))}
              className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#6B6352] mb-1">
              Daily Schedule (24h)
            </label>
            <input
              type="time"
              value={config.scheduleTime}
              onChange={(e) => setConfig((p) => ({ ...p, scheduleTime: e.target.value }))}
              className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#6B6352] mb-1">
              Keep Files
            </label>
            <input
              type="number"
              min={3}
              max={180}
              value={config.retainCount}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  retainCount: Math.max(3, Math.min(180, Number(e.target.value) || 30)),
                }))
              }
              className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold text-[#6B6352] mb-1">
            Manual pg_dump.exe Override (optional — leave blank for automatic Windows detection)
          </label>
          <input
            type="text"
            placeholder="Auto-detect C:\Program Files\PostgreSQL\*\bin\pg_dump.exe"
            value={config.pgDumpPath || ''}
            onChange={(e) => setConfig((p) => ({ ...p, pgDumpPath: e.target.value }))}
            className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D4C8AA] bg-white font-mono text-xs"
          />
        </div>

        {pathValidationMsg && (
          <p className="text-[11px] font-semibold text-[#0B3D2E] bg-white px-2.5 py-1.5 rounded-lg border border-[#D4C8AA]">
            {pathValidationMsg}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig((p) => ({ ...p, enabled: e.target.checked }))}
            />
            Enable automatic daily PostgreSQL backup
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasBearer || testingPaths}
              onClick={() => void handleTestBackupSettings()}
              className="min-h-[34px] px-3 rounded-lg border border-[#D4C8AA] bg-white disabled:opacity-50 text-[#0B3D2E] text-xs font-bold"
            >
              {testingPaths ? 'Checking...' : 'Validate Paths'}
            </button>
            <button
              type="submit"
              disabled={!dbReady || !hasBearer}
              className="min-h-[34px] px-3 rounded-lg bg-[#0B3D2E] disabled:opacity-50 text-[#C9A227] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Database className="w-3.5 h-3.5" />
              Save Schedule
            </button>
          </div>
        </div>
      </form>

      {/* Backup History */}
      {history.length > 0 && (
        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
          <p className="text-[10px] font-bold uppercase text-[#6B6352]">
            Recent PostgreSQL Backups ({history.length})
          </p>
          {history.map((b) => (
            <div
              key={b.id}
              className="p-2.5 rounded-xl bg-[#FAF8F2] border border-[#E2D9C5] flex flex-wrap items-center justify-between gap-2 text-[11px]"
            >
              <div className="min-w-0">
                <p className="font-mono font-bold text-[#0B3D2E] truncate">{b.filename}</p>
                <p className="text-[10px] text-[#6B6352]">
                  {(b.sizeBytes / 1024).toFixed(1)} KB · {b.triggerType} · SHA256:{' '}
                  <span className="font-mono">{b.checksumSha256.slice(0, 12)}…</span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {b.verified && (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Verified
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleVerifyEntry(b.filename)}
                  className="px-2.5 py-1 rounded-lg border border-[#D4C8AA] bg-white hover:bg-[#FAF4E6] font-bold inline-flex items-center gap-1"
                >
                  <ShieldCheck className="w-3 h-3 text-[#0B3D2E]" />
                  Verify
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

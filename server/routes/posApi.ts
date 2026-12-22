import crypto from 'node:crypto';
import os from 'node:os';
import express from 'express';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import {
  CashUpAmounts,
  DepartmentPermission,
  OrderLineItem,
  PosOrder,
  ReservationPolicyConfig,
  StaffMember,
  StaffRole,
} from '../../src/types/pos';
import {
  AdminAccessStore,
  adminLevelAtLeast,
  getAdminFunctionLevel,
  isControlledManagementRole,
} from '../../src/utils/adminAccessControl';
import { isDrinkProduct } from '../../src/utils/menuClassification';
import { hasAnyPermission, ROLE_DEFAULT_PERMISSIONS } from '../../src/utils/permissions';
import { computeStockDeductionsForItems, roundStock } from '../../src/utils/units';
import { buildOverlappingSlotLockKeys, DEFAULT_RESERVATION_POLICY } from '../../src/utils/reservationPolicy';
import {
  hashSecretScrypt,
  hashToken,
  readAdminAccessStoreFromDb,
  requireAuth,
  requireStaffAccess,
  sanitizeStaffUser,
  signSessionToken,
  tryResolveOptionalAuth,
  verifySecret,
} from '../auth';
import {
  readBackupConfig,
  runDatabaseBackup,
  saveBackupConfig,
  verifyBackupIntegrity,
} from '../backup';
import { validateServerConfiguration } from '../config';
import { checkPostgresConnection, getDatabaseStatus, handlePrismaError, prisma } from '../db';
import { broadcastPosEvent, broadcastQrOrderUpdate, getSocketServer } from '../socket';

function getLocalLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const addresses: string[] = [];
  for (const name of Object.keys(nets)) {
    const entries = nets[name] || [];
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  return Array.from(new Set(addresses));
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'local';
}

function mapDbOrderToClient(row: {
  id: string;
  orderNumber: string;
  tableId: string | null;
  tableOrCustomer: string;
  orderType: string;
  paymentMethod: string;
  status: string;
  kitchenStage: string;
  tabSettled: boolean;
  isOpenTab: boolean;
  settlementMode: string | null;
  currentRound: number;
  customerApproved: boolean;
  approvedAt: Date | null;
  bookingId: string | null;
  waiterName: string | null;
  cashierName: string | null;
  handoverHistoryJson: unknown;
  itemsJson: unknown;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  notes: string;
  quickChoicesJson: unknown;
  roomServiceJson: unknown;
  cashTendered: number | null;
  splitCashAmount: number | null;
  splitCardAmount: number | null;
  depositDeducted: number | null;
  depositPaid: number | null;
  balanceDue: number | null;
  tipAmount: number;
  tipPercent: number | null;
  tipType: string | null;
  tipRecipient: string | null;
  splitEntriesJson: unknown;
  feedbackSubmitted: boolean;
  feedbackId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  deliveryArea: string | null;
  deliveryFee: number | null;
  appFee: number | null;
  deliveryStatus: string | null;
  driverJson: unknown;
  etaMinutes: number | null;
  estimatedMinutes: number | null;
  estimatedReadyAt: Date | null;
  etaUpdatedAt: Date | null;
  etaUpdatedBy: string | null;
  sentToKitchen: boolean;
  sentToBar: boolean;
  sentToRoomService: boolean;
  sentAt: Date | null;
  roomId: string | null;
  roomNumber: string | null;
  qrOrderMode: string | null;
  createdAt: Date;
}): PosOrder {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    tableOrCustomer: row.tableOrCustomer,
    orderType: row.orderType as PosOrder['orderType'],
    paymentMethod: row.paymentMethod as PosOrder['paymentMethod'],
    status: row.status as PosOrder['status'],
    kitchenStage: row.kitchenStage as PosOrder['kitchenStage'],
    tabSettled: row.tabSettled,
    isOpenTab: row.isOpenTab,
    settlementMode: (row.settlementMode || undefined) as PosOrder['settlementMode'],
    currentRound: row.currentRound,
    customerApproved: row.customerApproved,
    approvedAtIso: row.approvedAt?.toISOString(),
    bookingId: row.bookingId || undefined,
    waiterName: row.waiterName || undefined,
    cashierName: row.cashierName || undefined,
    handoverHistory: Array.isArray(row.handoverHistoryJson)
      ? (row.handoverHistoryJson as PosOrder['handoverHistory'])
      : undefined,
    items: Array.isArray(row.itemsJson) ? (row.itemsJson as OrderLineItem[]) : [],
    subtotal: row.subtotal,
    discount: row.discount,
    tax: row.tax,
    total: row.total,
    notes: row.notes,
    orderQuickChoices: Array.isArray(row.quickChoicesJson)
      ? (row.quickChoicesJson as string[])
      : undefined,
    roomServiceDetails:
      row.roomServiceJson && typeof row.roomServiceJson === 'object'
        ? (row.roomServiceJson as PosOrder['roomServiceDetails'])
        : undefined,
    cashTendered: row.cashTendered ?? undefined,
    splitCashAmount: row.splitCashAmount ?? undefined,
    splitCardAmount: row.splitCardAmount ?? undefined,
    depositDeducted: row.depositDeducted ?? undefined,
    depositPaid: row.depositPaid ?? undefined,
    balanceDue: row.balanceDue ?? undefined,
    tipAmount: row.tipAmount,
    tipPercent: row.tipPercent ?? undefined,
    tipType: (row.tipType || undefined) as PosOrder['tipType'],
    tipRecipient: row.tipRecipient || undefined,
    splitEntries: Array.isArray(row.splitEntriesJson)
      ? (row.splitEntriesJson as PosOrder['splitEntries'])
      : undefined,
    feedbackSubmitted: row.feedbackSubmitted,
    feedbackId: row.feedbackId || undefined,
    customerName: row.customerName || undefined,
    customerPhone: row.customerPhone || undefined,
    deliveryAddress: row.deliveryAddress || undefined,
    deliveryArea: row.deliveryArea || undefined,
    deliveryFee: row.deliveryFee ?? undefined,
    appFee: row.appFee ?? undefined,
    deliveryStatus: (row.deliveryStatus || undefined) as PosOrder['deliveryStatus'],
    driver:
      row.driverJson && typeof row.driverJson === 'object'
        ? (row.driverJson as PosOrder['driver'])
        : undefined,
    etaMinutes: row.etaMinutes ?? undefined,
    estimatedMinutes: row.estimatedMinutes ?? undefined,
    estimatedReadyAtIso: row.estimatedReadyAt?.toISOString(),
    etaUpdatedAtIso: row.etaUpdatedAt?.toISOString(),
    etaUpdatedBy: row.etaUpdatedBy || undefined,
    sentToKitchen: row.sentToKitchen,
    sentToBar: row.sentToBar,
    sentToRoomService: row.sentToRoomService,
    sentAtIso: row.sentAt?.toISOString(),
    roomId: row.roomId || undefined,
    roomNumber: row.roomNumber || undefined,
    qrOrderMode: (row.qrOrderMode || undefined) as PosOrder['qrOrderMode'],
    createdAtIso: row.createdAt.toISOString(),
    synced: true,
    syncStatus: 'Synced',
  };
}

function ensureDatabaseAvailable(res: Response): boolean {
  const status = getDatabaseStatus();
  if (!status.connected) {
    res.status(503).json({
      ok: false,
      databaseConnected: false,
      error:
        'PostgreSQL central database is not connected. Verify DATABASE_URL and run Windows server installation or start PostgreSQL.',
    });
    return false;
  }
  return true;
}

export function createPosApiRouter(port: number): express.Router {
  const router = express.Router();

  /* ---------------- Server, Mode & Database Health ---------------- */
  router.get('/health', async (_req: Request, res: Response) => {
    const dbOk = await checkPostgresConnection();
    const dbStatus = getDatabaseStatus();
    const configReport = validateServerConfiguration();
    const lanAddresses = getLocalLanAddresses();
    const io = getSocketServer();
    res.json({
      ok: true,
      server: 'NPS SUMMERBREEZE POS Local Server',
      port,
      runtimeMode: configReport.runtimeMode,
      environmentLabel: configReport.environmentLabel,
      requiresWindowsSecrets: configReport.requiresWindowsSecrets,
      lanUrls: lanAddresses.map((ip) => `http://${ip}:${port}`),
      database: dbStatus,
      databaseReady: dbOk,
      configSummary: {
        valid: configReport.valid,
        databaseStatus: configReport.databaseUrl.status,
        backupDirConfigured: Boolean(configReport.backupDir.rawValue),
        pgDumpDetected: configReport.pgDump.found,
        pgDumpSource: configReport.pgDump.source,
        pgDumpVersion: configReport.pgDump.version,
        issues: configReport.issues,
        warnings: configReport.warnings,
      },
      connectedSockets: io ? io.engine.clientsCount : 0,
      timestampIso: new Date().toISOString(),
    });
  });

  /* ---------------- Central Authentication ---------------- */
  router.post('/auth/login', async (req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;

    const body = req.body as Partial<{
      staffId: string;
      username: string;
      pin: string;
      password: string;
      deviceId: string;
      deviceName: string;
      deviceRole: string;
    }>;

    const pin = String(body.pin || '').trim();
    const password = String(body.password || '').trim();
    const username = String(body.username || '').trim();
    const staffId = String(body.staffId || '').trim();
    const deviceId = String(body.deviceId || 'unknown_device').slice(0, 80);
    const deviceName = String(body.deviceName || 'Terminal').slice(0, 80);
    const deviceRole = body.deviceRole ? String(body.deviceRole).slice(0, 40) : null;
    const ipAddress = getClientIp(req);

    if (!pin && !password) {
      res.status(400).json({ ok: false, error: 'PIN or password is required.' });
      return;
    }

    try {
      let targetUser = staffId
        ? await prisma.staffUser.findUnique({ where: { id: staffId } })
        : username
          ? await prisma.staffUser.findFirst({
              where: { name: { equals: username, mode: 'insensitive' } },
            })
          : null;

      if (!targetUser && pin) {
        const activeStaff = await prisma.staffUser.findMany({ where: { active: true } });
        targetUser = activeStaff.find((s) => verifySecret(pin, s.pinHash)) || null;
      }

      if (!targetUser) {
        await prisma.loginHistory.create({
          data: {
            staffName: username || staffId || 'Unknown',
            role: 'Unknown',
            deviceId,
            deviceName,
            authMethod: password ? 'password' : 'pin',
            success: false,
            reason: 'User not found or invalid PIN',
            ipAddress,
          },
        });
        res.status(401).json({ ok: false, error: 'Invalid credentials.' });
        return;
      }

      if (!targetUser.active) {
        await prisma.loginHistory.create({
          data: {
            staffId: targetUser.id,
            staffName: targetUser.name,
            role: targetUser.role,
            deviceId,
            deviceName,
            authMethod: password ? 'password' : 'pin',
            success: false,
            reason: 'Account deactivated',
            ipAddress,
          },
        });
        res.status(403).json({ ok: false, error: 'Staff account is deactivated.' });
        return;
      }

      const validSecret = password
        ? verifySecret(password, targetUser.passwordHash || targetUser.pinHash)
        : verifySecret(pin, targetUser.pinHash);

      if (!validSecret) {
        await prisma.loginHistory.create({
          data: {
            staffId: targetUser.id,
            staffName: targetUser.name,
            role: targetUser.role,
            deviceId,
            deviceName,
            authMethod: password ? 'password' : 'pin',
            success: false,
            reason: 'Incorrect PIN/password',
            ipAddress,
          },
        });
        res.status(401).json({ ok: false, error: 'Incorrect PIN or password.' });
        return;
      }

      // Upgrade legacy SHA-256 PIN hash to salted scrypt on first successful server login
      if (pin && !targetUser.pinHash.startsWith('scrypt$')) {
        await prisma.staffUser.update({
          where: { id: targetUser.id },
          data: { pinHash: hashSecretScrypt(pin) },
        });
      }

      const rawToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
      const session = await prisma.staffSession.create({
        data: {
          tokenHash: hashToken(rawToken),
          staffId: targetUser.id,
          deviceId,
          deviceName,
          deviceRole,
          ipAddress,
          userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
          expiresAt,
        },
      });

      const signedToken = signSessionToken({
        sid: session.id,
        uid: targetUser.id,
        role: targetUser.role,
        dev: deviceId,
        exp: expiresAt.getTime(),
      });

      // Store rawToken hash alignment cleanly
      await prisma.staffSession.update({
        where: { id: session.id },
        data: { tokenHash: hashToken(signedToken) },
      });

      await prisma.deviceTerminal.upsert({
        where: { deviceId },
        create: {
          deviceId,
          deviceName,
          deviceRole,
          lastStaffName: targetUser.name,
        },
        update: {
          deviceName,
          ...(deviceRole ? { deviceRole } : {}),
          lastStaffName: targetUser.name,
          lastSeenAt: new Date(),
        },
      });

      await prisma.loginHistory.create({
        data: {
          staffId: targetUser.id,
          staffName: targetUser.name,
          role: targetUser.role,
          deviceId,
          deviceName,
          authMethod: password ? 'password' : 'pin',
          success: true,
          ipAddress,
        },
      });

      await prisma.auditLog.create({
        data: {
          actionType: 'login',
          actorName: targetUser.name,
          actorRole: targetUser.role,
          deviceId,
          deviceName,
          deviceMode: deviceRole || 'unrestricted',
          summary: `Server login via ${password ? 'password' : 'PIN'} from ${deviceName}`,
        },
      });

      const adminMatrix = await readAdminAccessStoreFromDb();

      res.json({
        ok: true,
        token: signedToken,
        expiresAtIso: expiresAt.toISOString(),
        staff: sanitizeStaffUser(targetUser),
        adminAccessStore: adminMatrix,
      });
    } catch (err) {
      console.error('[Auth] Login failed:', err);
      res.status(500).json({ ok: false, error: 'Login failed on central server.' });
    }
  });

  router.post('/auth/logout', requireAuth, async (req: Request, res: Response) => {
    const ctx = req.authContext!;
    await prisma.staffSession.update({
      where: { id: ctx.sessionId },
      data: { revokedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        actionType: 'logout',
        actorName: ctx.staff.name,
        actorRole: ctx.staff.role,
        deviceId: ctx.deviceId,
        deviceName: ctx.deviceName,
        deviceMode: 'unrestricted',
        summary: `Logged out from ${ctx.deviceName}`,
      },
    });
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, async (req: Request, res: Response) => {
    const adminAccessStore = await readAdminAccessStoreFromDb();
    res.json({
      ok: true,
      staff: req.authContext!.staff,
      adminAccessStore,
    });
  });

  router.get(
    '/auth/login-history',
    requireAuth,
    requireStaffAccess({ permissions: ['admin_security', 'hr_management'], adminFunction: 'staff', minAdminLevel: 'view' }),
    async (_req: Request, res: Response) => {
      const history = await prisma.loginHistory.findMany({
        take: 200,
        orderBy: { createdAt: 'desc' },
      });
      res.json({ ok: true, history });
    }
  );

  /* ---------------- Authenticated Bootstrap ---------------- */
  router.get('/bootstrap', requireAuth, async (_req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    try {
      const [
        staffUsers,
        adminAccessStore,
        categories,
        products,
        specials,
        suppliers,
        ingredients,
        recipes,
        grvs,
        goodsReturns,
        stockRequests,
        wastageEntries,
        areas,
        tables,
        orders,
        bookings,
        bnbRooms,
        cashUpRecords,
        lockedDays,
        clockEntries,
        rosterShifts,
        contracts,
        leaveRequests,
        grievances,
        warnings,
        payrollRecords,
        pinResetRequests,
        feedbackEntries,
        auditLogs,
        devices,
        settingsRows,
      ] = await Promise.all([
        prisma.staffUser.findMany({ orderBy: { createdAt: 'asc' } }),
        readAdminAccessStoreFromDb(),
        prisma.menuCategory.findMany({ orderBy: { sortOrder: 'asc' } }),
        prisma.product.findMany({ orderBy: { name: 'asc' } }),
        prisma.menuSpecial.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.supplier.findMany({ orderBy: { name: 'asc' } }),
        prisma.ingredient.findMany({ orderBy: { name: 'asc' } }),
        prisma.recipe.findMany({ orderBy: { productName: 'asc' } }),
        prisma.grvRecord.findMany({ take: 150, orderBy: { createdAt: 'desc' } }),
        prisma.goodsReturn.findMany({ take: 100, orderBy: { createdAt: 'desc' } }),
        prisma.stockRequest.findMany({ take: 150, orderBy: { createdAt: 'desc' } }),
        prisma.wastageEntry.findMany({ take: 150, orderBy: { createdAt: 'desc' } }),
        prisma.floorArea.findMany(),
        prisma.restaurantTable.findMany({ orderBy: { tableNumber: 'asc' } }),
        prisma.posOrder.findMany({ take: 250, orderBy: { createdAt: 'desc' } }),
        prisma.tableBooking.findMany({ take: 250, orderBy: { bookingDate: 'asc' } }),
        prisma.bnbRoom.findMany({ orderBy: { roomNumber: 'asc' } }),
        prisma.cashUpSubmission.findMany({ take: 150, orderBy: { submittedAt: 'desc' } }),
        prisma.endDayLock.findMany({ orderBy: { businessDate: 'desc' } }),
        prisma.hrClockEntry.findMany({ take: 300, orderBy: { clockInAt: 'desc' } }),
        prisma.hrRosterShift.findMany({ take: 300 }),
        prisma.hrContract.findMany(),
        prisma.hrLeaveRequest.findMany({ take: 150, orderBy: { createdAt: 'desc' } }),
        prisma.hrGrievance.findMany({ take: 150, orderBy: { createdAt: 'desc' } }),
        prisma.hrWarning.findMany({ take: 150, orderBy: { createdAt: 'desc' } }),
        prisma.hrPayrollRecord.findMany({ take: 200 }),
        prisma.pinResetRequest.findMany({ take: 50, orderBy: { createdAt: 'desc' } }),
        prisma.customerFeedback.findMany({ take: 150, orderBy: { createdAt: 'desc' } }),
        prisma.auditLog.findMany({ take: 300, orderBy: { createdAt: 'desc' } }),
        prisma.deviceTerminal.findMany({ orderBy: { lastSeenAt: 'desc' } }),
        prisma.systemSetting.findMany(),
      ]);

      const settingsMap: Record<string, unknown> = {};
      for (const s of settingsRows) {
        settingsMap[s.key] = s.valueJson;
      }

      res.json({
        ok: true,
        staffList: staffUsers.map(sanitizeStaffUser),
        adminAccessStore,
        categories: categories.map((c) => c.name),
        products: products.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          category: p.categoryName,
          price: p.price,
          available: p.available,
          barcode: p.barcode || undefined,
          comboItems: Array.isArray(p.comboItemsJson) ? p.comboItemsJson : undefined,
          imageUrl: p.imageUrl || undefined,
          imageKey: p.imageKey,
          prepMinutes: p.prepMinutes,
          portionSize: p.portionSize || undefined,
          portionsYield: p.portionsYield ?? undefined,
          isCustom: p.isCustom,
        })),
        specials: specials.map((s) => ({
          ...s,
          createdAtIso: s.createdAt.toISOString(),
        })),
        suppliers,
        ingredients,
        recipes: recipes.map((r) => ({
          id: r.id,
          productId: r.productId,
          productName: r.productName,
          items: Array.isArray(r.itemsJson) ? r.itemsJson : [],
        })),
        grvs: grvs.map((g) => ({
          id: g.id,
          grvNumber: g.grvNumber,
          supplierId: g.supplierId,
          supplierName: g.supplierName,
          invoiceNumber: g.invoiceNumber,
          receivedDate: g.receivedDate,
          notes: g.notes,
          items: Array.isArray(g.itemsJson) ? g.itemsJson : [],
          totalCost: g.totalCost,
          createdAtIso: g.createdAt.toISOString(),
          synced: true,
          syncStatus: 'Synced',
        })),
        goodsReturns: goodsReturns.map((r) => ({
          ...r,
          items: Array.isArray(r.itemsJson) ? r.itemsJson : [],
          createdAtIso: r.createdAt.toISOString(),
        })),
        stockRequests: stockRequests.map((r) => ({
          ...r,
          createdAtIso: r.createdAt.toISOString(),
        })),
        wastageEntries: wastageEntries.map((w) => ({
          ...w,
          createdAtIso: w.createdAt.toISOString(),
        })),
        areas: areas.map((a) => ({
          id: a.id,
          name: a.name,
          subtitle: a.subtitle,
          iconKey: a.iconKey || undefined,
          bounds: a.boundsJson,
        })),
        tables: tables.map((t) => ({
          id: t.id,
          tableNumber: t.tableNumber,
          area: t.areaName,
          seats: t.seats,
          status: t.status,
          locationNote: t.locationNote,
          photoUrl: t.photoUrl || undefined,
          waiterName: t.waiterName || undefined,
          x: t.x,
          y: t.y,
          occupiedSinceIso: t.occupiedSinceAt?.toISOString(),
          activeOrderId: t.activeOrderId || undefined,
          activeOrderTotal: t.activeOrderTotal ?? undefined,
          qrToken: t.qrToken,
        })),
        orders: orders.map(mapDbOrderToClient),
        bookings: bookings.map((b) => ({
          ...(b.metaJson && typeof b.metaJson === 'object' ? b.metaJson : {}),
          id: b.id,
          referenceCode: b.referenceCode || undefined,
          channel: b.channel,
          tableId: b.tableId,
          tableNumber: b.tableNumber,
          area: b.area,
          customerName: b.customerName,
          phone: b.phone,
          email: b.email || undefined,
          date: b.bookingDate,
          time: b.bookingTime,
          durationMinutes: b.durationMinutes,
          bufferMinutes: b.bufferMinutes,
          partySize: b.partySize,
          bookedBy: b.bookedBy || undefined,
          notes: b.notes || undefined,
          internalNotes: b.internalNotes || undefined,
          depositRequired: b.depositRequired,
          depositPaid: b.depositPaid,
          depositApplied: b.depositApplied,
          paymentStatus: b.paymentStatus,
          paymentReference: b.paymentReference || undefined,
          paymentProvider: b.paymentProvider || undefined,
          holdExpiresAtIso: b.holdExpiresAt?.toISOString(),
          status: b.status,
          createdAtIso: b.createdAt.toISOString(),
          updatedAtIso: b.updatedAt.toISOString(),
        })),
        bnbRooms: bnbRooms.map((r) => ({
          ...(r.housekeepingJson && typeof r.housekeepingJson === 'object'
            ? r.housekeepingJson
            : {}),
          id: r.id,
          roomNumber: r.roomNumber,
          name: r.name,
          ratePerNight: r.ratePerNight,
          capacity: r.capacity ?? undefined,
          beds: r.beds ?? undefined,
          photoUrl: r.photoUrl ?? undefined,
          status: r.status,
          guestName: r.guestName ?? undefined,
          guestPhone: r.guestPhone ?? undefined,
          guestCount: r.guestCount ?? undefined,
          checkInDate: r.checkInDate ?? undefined,
          checkOutDate: r.checkOutDate ?? undefined,
          nights: r.nights,
          depositPaid: r.depositPaid,
          notes: r.notes ?? undefined,
          tipAmount: r.tipAmount ?? undefined,
          tipType: r.tipType ?? undefined,
          tipRecipient: r.tipRecipient ?? undefined,
          splitEntries: Array.isArray(r.splitEntriesJson) ? r.splitEntriesJson : undefined,
          folioCharges: Array.isArray(r.folioChargesJson) ? r.folioChargesJson : [],
        })),
        cashUpRecords: cashUpRecords.map((c) => ({
          id: c.id,
          businessDate: c.businessDate,
          department: c.department,
          staffName: c.staffName,
          staffRole: c.staffRole,
          supervisorName: c.supervisorName,
          managerName: c.managerName,
          shiftLabel: c.shiftLabel,
          shiftStartTime: c.shiftStartTime,
          shiftEndTime: c.shiftEndTime,
          expected: c.expectedJson,
          counted: c.countedJson,
          differences: c.differencesJson,
          payouts: c.payouts,
          notes: c.notes,
          status: c.status,
          submittedAtIso: c.submittedAt.toISOString(),
          clearedBy: c.clearedBy || undefined,
          clearedAtIso: c.clearedAt?.toISOString(),
          syncStatus: 'Synced',
        })),
        lockedDays: lockedDays.map((d) => ({
          businessDate: d.businessDate,
          lockedBy: d.lockedBy,
          lockedAtIso: d.lockedAt.toISOString(),
          grandTotal: d.grandTotalJson,
        })),
        clockEntries: clockEntries.map((c) => ({
          id: c.id,
          staffId: c.staffId,
          staffName: c.staffName,
          role: c.role,
          clockInIso: c.clockInAt.toISOString(),
          clockOutIso: c.clockOutAt?.toISOString(),
          overtimeHours: c.overtimeHours ?? undefined,
        })),
        rosterShifts,
        contracts,
        leaveRequests: leaveRequests.map((l) => ({
          ...l,
          createdAtIso: l.createdAt.toISOString(),
        })),
        grievances: grievances.map((g) => ({
          ...g,
          createdAtIso: g.createdAt.toISOString(),
        })),
        warnings: warnings.map((w) => ({
          ...w,
          createdAtIso: w.createdAt.toISOString(),
        })),
        payrollRecords: payrollRecords.map((p) => ({
          ...p,
          paidAtIso: p.paidAt?.toISOString(),
        })),
        pinResetRequests: pinResetRequests.map((r) => ({
          ...r,
          createdAtIso: r.createdAt.toISOString(),
        })),
        feedbackEntries: feedbackEntries.map((f) => ({
          ...f,
          createdAtIso: f.createdAt.toISOString(),
        })),
        auditLogs: auditLogs.map((a) => ({
          ...a,
          createdAtIso: a.createdAt.toISOString(),
        })),
        devices,
        settings: settingsMap,
      });
    } catch (err) {
      console.error('[Bootstrap] Error:', err);
      res.status(500).json({ ok: false, error: 'Failed to load POS state from PostgreSQL.' });
    }
  });

  /* ---------------- Staff & Admin Permissions ---------------- */
  router.get('/staff', requireAuth, async (_req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const rows = await prisma.staffUser.findMany({ orderBy: { createdAt: 'asc' } });
    res.json({ ok: true, staff: rows.map(sanitizeStaffUser) });
  });

  router.post(
    '/staff',
    requireAuth,
    requireStaffAccess({
      permissions: ['admin_security', 'hr_management'],
      adminFunction: 'staff',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const body = req.body as Partial<StaffMember & { pin?: string; password?: string }>;
      const name = String(body.name || '').trim().slice(0, 80);
      const role = String(body.role || 'Waiter') as StaffRole;
      if (!name) {
        res.status(400).json({ ok: false, error: 'Staff name is required.' });
        return;
      }
      if (role === 'Admin' && req.authContext!.staff.role !== 'Admin') {
        res.status(403).json({ ok: false, error: 'Only Administrator / Developer can create Admin accounts.' });
        return;
      }
      const pinHash = body.pin
        ? hashSecretScrypt(String(body.pin))
        : body.pinHash || hashSecretScrypt('1234');
      const passwordHash = body.password ? hashSecretScrypt(String(body.password)) : null;

      try {
        const created = await prisma.staffUser.create({
          data: {
            id: body.id || undefined,
            name,
            title: body.title || null,
            role,
            department: body.department || null,
            permissionsJson:
              Array.isArray(body.permissions) && body.permissions.length > 0
                ? body.permissions
                : ROLE_DEFAULT_PERMISSIONS[role] || [],
            pinHash,
            passwordHash,
            active: body.active ?? true,
          },
        });
        const safe = sanitizeStaffUser(created);
        broadcastPosEvent('staff:updated', { action: 'create', staff: safe }, ['tills', 'admin']);
        res.status(201).json({ ok: true, staff: safe });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Could not create staff user.',
        });
      }
    }
  );

  router.patch(
    '/staff/:id',
    requireAuth,
    requireStaffAccess({
      permissions: ['admin_security', 'hr_management'],
      adminFunction: 'staff',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const id = String(req.params.id || '');
      const body = req.body as Partial<StaffMember & { pin?: string; password?: string }>;
      try {
        const existing = await prisma.staffUser.findUnique({ where: { id } });
        if (!existing) {
          res.status(404).json({ ok: false, error: 'Staff member not found.' });
          return;
        }
        const updated = await prisma.staffUser.update({
          where: { id },
          data: {
            ...(body.name ? { name: String(body.name).trim().slice(0, 80) } : {}),
            ...(body.title !== undefined ? { title: body.title || null } : {}),
            ...(body.role ? { role: body.role } : {}),
            ...(Array.isArray(body.permissions)
              ? { permissionsJson: body.permissions as DepartmentPermission[] }
              : {}),
            ...(body.pin ? { pinHash: hashSecretScrypt(String(body.pin)) } : body.pinHash ? { pinHash: body.pinHash } : {}),
            ...(body.password ? { passwordHash: hashSecretScrypt(String(body.password)) } : {}),
            ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
          },
        });
        if (typeof body.active === 'boolean' && !body.active) {
          await prisma.staffSession.updateMany({
            where: { staffId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        const safe = sanitizeStaffUser(updated);
        broadcastPosEvent('staff:updated', { action: 'update', staff: safe }, ['tills', 'admin']);
        res.json({ ok: true, staff: safe });
      } catch (err) {
        res.status(400).json({ ok: false, error: 'Failed to update staff member.' });
      }
    }
  );

  router.put(
    '/permissions/admin-matrix',
    requireAuth,
    requireStaffAccess({ developerOnly: true }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const store = req.body as Partial<AdminAccessStore>;
      if (!store || !store.users) {
        res.status(400).json({ ok: false, error: 'Invalid admin permission payload.' });
        return;
      }

      const actor = req.authContext!.staff.name;
      await prisma.$transaction(async (tx) => {
        if (store.defaultProfile) {
          await tx.systemSetting.upsert({
            where: { key: 'admin_access_default_profile' },
            create: {
              key: 'admin_access_default_profile',
              valueJson: store.defaultProfile as unknown as Prisma.InputJsonValue,
              updatedBy: actor,
            },
            update: {
              valueJson: store.defaultProfile as unknown as Prisma.InputJsonValue,
              updatedBy: actor,
            },
          });
        }
        for (const [staffId, entry] of Object.entries(store.users || {})) {
          await tx.adminPermissionMatrix.upsert({
            where: { staffId },
            create: {
              staffId,
              staffName: entry.staffName,
              enabled: entry.enabled,
              matrixJson: entry.access as unknown as Prisma.InputJsonValue,
              updatedBy: entry.updatedBy || actor,
            },
            update: {
              staffName: entry.staffName,
              enabled: entry.enabled,
              matrixJson: entry.access as unknown as Prisma.InputJsonValue,
              updatedBy: entry.updatedBy || actor,
            },
          });
        }
      });

      const refreshed = await readAdminAccessStoreFromDb();
      broadcastPosEvent('permissions:updated', refreshed, ['tills', 'admin']);
      res.json({ ok: true, adminAccessStore: refreshed });
    }
  );

  /* ---------------- Menu Products & Categories ---------------- */
  router.get('/menu/products', async (_req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const products = await prisma.product.findMany({ orderBy: { name: 'asc' } });
    res.json({ ok: true, products });
  });

  router.post(
    '/menu/products',
    requireAuth,
    requireStaffAccess({
      permissions: ['food_menu', 'drinks_menu', 'admin_security'],
      adminFunction: 'menu_edit',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const body = req.body as Record<string, unknown>;
      const name = String(body.name || '').trim().slice(0, 120);
      const price = Number(body.price);
      if (!name || !Number.isFinite(price) || price < 0) {
        res.status(400).json({ ok: false, error: 'Valid product name and price are required.' });
        return;
      }
      const created = await prisma.product.create({
        data: {
          id: typeof body.id === 'string' ? body.id : undefined,
          name,
          description: String(body.description || '').slice(0, 300),
          categoryName: String(body.category || 'Burgers').slice(0, 60),
          price: Number(price.toFixed(2)),
          available: body.available !== false,
          barcode: body.barcode ? String(body.barcode).trim().slice(0, 64) : null,
          comboItemsJson: Array.isArray(body.comboItems)
            ? (body.comboItems as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
          imageKey: String(body.imageKey || 'custom'),
          prepMinutes: Math.max(1, Number(body.prepMinutes) || 10),
          portionSize: body.portionSize ? String(body.portionSize) : null,
          portionsYield: body.portionsYield ? Number(body.portionsYield) : null,
          isCustom: true,
        },
      });
      broadcastPosEvent('menu:updated', { action: 'create', productId: created.id });
      res.status(201).json({ ok: true, product: created });
    }
  );

  router.patch(
    '/menu/products/:id',
    requireAuth,
    requireStaffAccess({
      permissions: ['food_menu', 'drinks_menu', 'admin_security'],
      adminFunction: 'menu_edit',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const id = String(req.params.id || '');
      const body = req.body as Record<string, unknown>;
      const updated = await prisma.product.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: String(body.name).trim().slice(0, 120) } : {}),
          ...(body.description !== undefined ? { description: String(body.description).slice(0, 300) } : {}),
          ...(body.category !== undefined ? { categoryName: String(body.category).slice(0, 60) } : {}),
          ...(body.price !== undefined ? { price: Number(Number(body.price).toFixed(2)) } : {}),
          ...(body.available !== undefined ? { available: Boolean(body.available) } : {}),
          ...(body.barcode !== undefined
            ? { barcode: body.barcode ? String(body.barcode).trim().slice(0, 64) : null }
            : {}),
          ...(body.comboItems !== undefined
            ? {
                comboItemsJson: Array.isArray(body.comboItems)
                  ? (body.comboItems as Prisma.InputJsonValue)
                  : Prisma.JsonNull,
              }
            : {}),
          ...(body.prepMinutes !== undefined ? { prepMinutes: Math.max(1, Number(body.prepMinutes) || 10) } : {}),
        },
      });
      broadcastPosEvent('menu:updated', { action: 'update', productId: id });
      res.json({ ok: true, product: updated });
    }
  );

  /* ---------------- Tables & Areas ---------------- */
  router.get('/tables', requireAuth, async (_req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const [tables, areas] = await Promise.all([
      prisma.restaurantTable.findMany({ orderBy: { tableNumber: 'asc' } }),
      prisma.floorArea.findMany(),
    ]);
    res.json({ ok: true, tables, areas });
  });

  router.patch(
    '/tables/:id',
    requireAuth,
    requireStaffAccess({
      permissions: ['table_map', 'menu_till', 'till_payment', 'admin_security'],
      adminFunction: 'tables_areas',
      minAdminLevel: 'operate',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const id = String(req.params.id || '');
      const body = req.body as Record<string, unknown>;
      const updated = await prisma.restaurantTable.update({
        where: { id },
        data: {
          ...(body.status !== undefined ? { status: String(body.status) } : {}),
          ...(body.waiterName !== undefined ? { waiterName: body.waiterName ? String(body.waiterName) : null } : {}),
          ...(body.activeOrderId !== undefined ? { activeOrderId: body.activeOrderId ? String(body.activeOrderId) : null } : {}),
          ...(body.activeOrderTotal !== undefined ? { activeOrderTotal: body.activeOrderTotal !== null ? Number(body.activeOrderTotal) : null } : {}),
          ...(body.occupiedSinceIso !== undefined ? { occupiedSinceAt: body.occupiedSinceIso ? new Date(String(body.occupiedSinceIso)) : null } : {}),
          ...(body.x !== undefined ? { x: Number(body.x) } : {}),
          ...(body.y !== undefined ? { y: Number(body.y) } : {}),
          ...(body.area !== undefined ? { areaName: String(body.area) } : {}),
          ...(body.seats !== undefined ? { seats: Number(body.seats) } : {}),
          ...(body.locationNote !== undefined ? { locationNote: String(body.locationNote) } : {}),
        },
      });
      broadcastPosEvent('table:updated', updated, ['tills', 'waiters']);
      res.json({ ok: true, table: updated });
    }
  );

  /* ---------------- Orders, Multiple Tills, Kitchen & Bar Displays ---------------- */
  router.get('/orders', requireAuth, async (req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const limit = Math.min(500, Math.max(20, Number(req.query.limit) || 200));
    const rows = await prisma.posOrder.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
    });
    res.json({ ok: true, orders: rows.map(mapDbOrderToClient) });
  });

  router.post(
    '/orders',
    requireAuth,
    requireStaffAccess({
      permissions: ['menu_till', 'till_payment', 'bar_till', 'delivery_all', 'admin_security'],
      adminFunction: 'till',
      minAdminLevel: 'operate',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const body = req.body as Partial<PosOrder> & {
        clientMutationId?: string;
        deductStockOnCreate?: boolean;
      };
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        res.status(400).json({ ok: false, error: 'Order must contain at least one item.' });
        return;
      }

      const clientMutationId =
        String(body.clientMutationId || body.id || '').trim() || `mut_${crypto.randomUUID()}`;

      try {
        const result = await prisma.$transaction(async (tx) => {
          // Idempotency check: prevent duplicate orders from network retries / offline queue replay
          const existing = await tx.posOrder.findFirst({
            where: {
              OR: [
                { clientMutationId },
                ...(body.id ? [{ id: body.id }] : []),
              ],
            },
          });
          if (existing) {
            return { order: existing, duplicate: true };
          }

          const allProducts = await tx.product.findMany();
          const allRecipes = await tx.recipe.findMany();
          const allIngredients = await tx.ingredient.findMany();

          const prodMap = new Map(allProducts.map((p) => [p.id, p]));
          let hasFood = false;
          let hasDrinks = false;
          let serverSubtotal = 0;

          const normalizedItems: OrderLineItem[] = items.map((item) => {
            const baseId = item.baseProductId || String(item.productId || '').split('::')[0];
            const prod = prodMap.get(baseId);
            const cat = prod?.categoryName || 'Burgers';
            if (isDrinkProduct({ category: cat, name: item.name })) {
              hasDrinks = true;
            } else {
              hasFood = true;
            }
            const qty = Math.max(0.01, Math.min(200, Number(item.quantity) || 1));
            // Enforce catalog price when unmodified standard item exists in PostgreSQL
            const unitPrice =
              prod && !prod.isCustom && !item.optionsLabel
                ? prod.price
                : Math.max(0, Number(item.price) || 0);
            serverSubtotal += unitPrice * qty;
            return {
              ...item,
              quantity: qty,
              price: Number(unitPrice.toFixed(2)),
            };
          });

          serverSubtotal = Number(serverSubtotal.toFixed(2));
          const safeDiscount = Math.max(0, Math.min(serverSubtotal, Number(body.discount) || 0));
          const safeDeliveryFee = Math.max(0, Number(body.deliveryFee) || 0);
          const safeTip = Math.max(0, Number(body.tipAmount) || 0);
          const basePayable = Math.max(
            0,
            Number((serverSubtotal - safeDiscount + safeDeliveryFee).toFixed(2))
          );
          const safeTotal =
            Math.abs(Number(body.total || 0) - (basePayable + safeTip)) <= 0.5
              ? Number((basePayable + safeTip).toFixed(2))
              : basePayable;
          const safeTax = Number(((safeTotal * 15) / 115).toFixed(2));
          const safeIsOpenTab = Boolean(body.isOpenTab);
          const safeTabSettled = Boolean(body.tabSettled) && !safeIsOpenTab;

          const createdOrder = await tx.posOrder.create({
            data: {
              id: body.id || undefined,
              clientMutationId,
              orderNumber: String(body.orderNumber || `NPS-${Date.now().toString().slice(-5)}`),
              tableOrCustomer: String(body.tableOrCustomer || 'Walk-in').slice(0, 120),
              orderType: String(body.orderType || 'In-Store'),
              paymentMethod: String(body.paymentMethod || 'Cash'),
              status: String(body.status || 'Preparing'),
              kitchenStage: String(body.kitchenStage || 'New'),
              tabSettled: safeTabSettled,
              isOpenTab: safeIsOpenTab,
              settlementMode: body.settlementMode || null,
              currentRound: Math.max(1, Number(body.currentRound) || 1),
              customerApproved: Boolean(body.customerApproved),
              bookingId: body.bookingId || null,
              waiterName: body.waiterName || null,
              cashierName: body.cashierName || req.authContext!.staff.name,
              itemsJson: normalizedItems as unknown as Prisma.InputJsonValue,
              subtotal: serverSubtotal,
              discount: safeDiscount,
              tax: safeTax,
              total: safeTotal,
              notes: String(body.notes || '').slice(0, 500),
              quickChoicesJson: body.orderQuickChoices
                ? (body.orderQuickChoices as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              roomServiceJson: body.roomServiceDetails
                ? (body.roomServiceDetails as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              cashTendered: body.cashTendered ?? null,
              splitCashAmount: body.splitCashAmount ?? null,
              splitCardAmount: body.splitCardAmount ?? null,
              depositDeducted: body.depositDeducted ?? null,
              depositPaid: body.depositPaid ?? null,
              balanceDue: safeIsOpenTab ? safeTotal : 0,
              tipAmount: safeTip,
              tipPercent: body.tipPercent ?? null,
              tipType: body.tipType || null,
              tipRecipient: body.tipRecipient || null,
              splitEntriesJson: body.splitEntries
                ? (body.splitEntries as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              customerName: body.customerName || null,
              customerPhone: body.customerPhone || null,
              deliveryAddress: body.deliveryAddress || null,
              deliveryArea: body.deliveryArea || null,
              deliveryFee: safeDeliveryFee || null,
              appFee: body.appFee ?? null,
              deliveryStatus: body.deliveryStatus || null,
              driverJson: body.driver
                ? (body.driver as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              etaMinutes: body.etaMinutes ?? null,
              estimatedMinutes: body.estimatedMinutes ?? null,
              sentToKitchen: body.sentToKitchen ?? hasFood,
              sentToBar: body.sentToBar ?? hasDrinks,
              sentToRoomService: body.sentToRoomService ?? body.orderType === 'Room Service',
              sentAt: new Date(),
              roomId: body.roomId || null,
              roomNumber: body.roomNumber || null,
              qrOrderMode: body.qrOrderMode || null,
              stockDeducted: Boolean(body.deductStockOnCreate ?? true),
              deviceId: req.authContext!.deviceId,
            },
          });

          // Record payment transaction if paid upfront
          if (!createdOrder.isOpenTab && createdOrder.tabSettled && createdOrder.total > 0) {
            await tx.paymentTransaction.create({
              data: {
                idempotencyKey: `pay_${createdOrder.id}_init`,
                orderId: createdOrder.id,
                amount: createdOrder.total,
                tipAmount: createdOrder.tipAmount,
                cashTendered: createdOrder.cashTendered,
                cardAmount: createdOrder.splitCardAmount,
                method: createdOrder.paymentMethod,
                provider: 'local_pos',
                status: 'completed',
                verifiedServerSide: true,
                authorizedBy: req.authContext!.staff.name,
              },
            });
          }

          // Atomic recipe + combo + weighed-gram inventory deduction (no duplicate deduction)
          if (body.deductStockOnCreate ?? true) {
            const recipeInputs = allRecipes.map((r) => ({
              id: r.id,
              productId: r.productId,
              productName: r.productName,
              items: Array.isArray(r.itemsJson) ? r.itemsJson : [],
            }));
            const ingInputs = allIngredients.map((i) => ({
              id: i.id,
              name: i.name,
              description: i.description,
              category: i.category,
              baseUnit: i.baseUnit as 'kg' | 'g' | 'L' | 'ml' | 'units',
              stockQty: i.stockQty,
              lowStockThreshold: i.lowStockThreshold,
              costPerUnit: i.costPerUnit,
              supplierId: i.supplierId,
            }));
            const prodInputs = allProducts.map((p) => ({
              id: p.id,
              comboItems: Array.isArray(p.comboItemsJson)
                ? (p.comboItemsJson as Array<{ productId: string; quantity: number }>)
                : undefined,
            }));
            const deductions = computeStockDeductionsForItems(
              normalizedItems.map((i) => ({
                productId: i.productId,
                baseProductId: i.baseProductId,
                quantity: i.quantity,
              })),
              prodInputs,
              recipeInputs as never,
              ingInputs
            );
            for (const [ingId, usedQty] of deductions.entries()) {
              const ing = allIngredients.find((x) => x.id === ingId);
              if (!ing || usedQty <= 0) continue;
              const nextStock = roundStock(Math.max(0, ing.stockQty - usedQty));
              await tx.ingredient.update({
                where: { id: ingId },
                data: { stockQty: nextStock },
              });
              await tx.stockMovement.create({
                data: {
                  ingredientId: ingId,
                  movementType: 'sale_deduction',
                  quantityDelta: -roundStock(usedQty),
                  unit: ing.baseUnit,
                  referenceType: 'order',
                  referenceId: createdOrder.id,
                  performedBy: req.authContext!.staff.name,
                  notes: `Order #${createdOrder.orderNumber}`,
                },
              });
            }
          }

          return { order: createdOrder, duplicate: false };
        });

        const mapped = mapDbOrderToClient(result.order);
        if (!result.duplicate) {
          broadcastPosEvent('order:created', mapped, ['tills', 'waiters']);
          if (mapped.sentToKitchen) broadcastPosEvent('kitchen:ticket', mapped, ['kitchen']);
          if (mapped.sentToBar) broadcastPosEvent('bar:ticket', mapped, ['bar']);
          if (!mapped.isOpenTab && mapped.tabSettled) {
            broadcastPosEvent('order:settled', mapped, ['tills', 'waiters', 'bar']);
            broadcastPosEvent(
              'payment:completed',
              {
                orderId: mapped.id,
                orderNumber: mapped.orderNumber,
                tableOrCustomer: mapped.tableOrCustomer,
                amount: mapped.total,
                tipAmount: mapped.tipAmount || 0,
                method: mapped.paymentMethod,
                tabSettled: true,
                authorizedBy: req.authContext!.staff.name,
                createdAtIso: new Date().toISOString(),
              },
              ['tills', 'waiters', 'bar']
            );
          }
          broadcastPosEvent('inventory:updated', { reason: 'order', orderId: mapped.id }, ['inventory']);
        }
        res.status(result.duplicate ? 200 : 201).json({
          ok: true,
          duplicate: result.duplicate,
          order: mapped,
        });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to create order on central server.');
      }
    }
  );

  router.patch('/orders/:id', requireAuth, async (req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const id = String(req.params.id || '');
    const body = req.body as Partial<PosOrder> & { refundReason?: string; approvedBy?: string };
    const ctx = req.authContext!;

    const isFinancialOrItemPatch =
      body.items !== undefined ||
      body.subtotal !== undefined ||
      body.discount !== undefined ||
      body.tax !== undefined ||
      body.total !== undefined ||
      body.balanceDue !== undefined ||
      body.tabSettled !== undefined ||
      body.paymentMethod !== undefined ||
      body.splitEntries !== undefined ||
      body.status === 'Voided';
    const isDeliveryPatch = body.deliveryStatus !== undefined || body.driver !== undefined;

    try {
      // Server-side RBAC enforcement for order mutations
      if (isControlledManagementRole(ctx.staff)) {
        const store = await readAdminAccessStoreFromDb();
        const fnKey = isFinancialOrItemPatch ? 'till' : isDeliveryPatch ? 'delivery' : 'till';
        const level = getAdminFunctionLevel(store, ctx.staff, fnKey);
        if (!adminLevelAtLeast(level, 'operate')) {
          res.status(403).json({
            ok: false,
            error:
              level === 'view'
                ? 'View only permission. Contact Developer.'
                : 'Access denied for modifying orders.',
          });
          return;
        }
      } else if (isFinancialOrItemPatch) {
        if (!hasAnyPermission(ctx.staff, ['menu_till', 'till_payment', 'bar_till', 'bnb_rooms', 'admin_security'])) {
          res.status(403).json({
            ok: false,
            error: 'Insufficient permissions to modify order items or settlement.',
          });
          return;
        }
      } else if (isDeliveryPatch) {
        if (!hasAnyPermission(ctx.staff, ['delivery_all', 'delivery_assigned', 'till_payment', 'admin_security'])) {
          res.status(403).json({ ok: false, error: 'Insufficient permissions to update delivery status.' });
          return;
        }
      } else {
        if (
          !hasAnyPermission(ctx.staff, [
            'food_menu',
            'kitchen_bumper',
            'drinks_menu',
            'bar_bumper',
            'menu_till',
            'till_payment',
            'table_map',
            'bar_till',
            'admin_security',
          ])
        ) {
          res.status(403).json({ ok: false, error: 'Insufficient permissions to update order stage.' });
          return;
        }
      }

      const existing = await prisma.posOrder.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ ok: false, error: 'Order not found.' });
        return;
      }

      // Voiding requires manager/admin authorization
      if (body.status === 'Voided' && existing.status !== 'Voided') {
        if (!['Admin', 'Manager', 'Supervisor'].includes(ctx.staff.role) && !body.approvedBy) {
          res.status(403).json({ ok: false, error: 'Manager/Admin override required to void an order.' });
          return;
        }
      }

      // Recalculate totals server-side if items array is updated
      let computedTotals: {
        subtotal?: number;
        tax?: number;
        total?: number;
        sentToKitchen?: boolean;
        sentToBar?: boolean;
      } = {};

      if (Array.isArray(body.items) && body.items.length > 0) {
        const dbProds = await prisma.product.findMany();
        const prodMap = new Map(dbProds.map((p) => [p.id, p]));
        let sub = 0;
        let hasFood = false;
        let hasDrinks = false;
        for (const it of body.items) {
          const baseId = it.baseProductId || String(it.productId || '').split('::')[0];
          const prod = prodMap.get(baseId);
          const qty = Math.max(0.01, Math.min(200, Number(it.quantity) || 1));
          const unitPrice =
            prod && !prod.isCustom && !it.optionsLabel
              ? prod.price
              : Math.max(0, Number(it.price) || 0);
          sub += unitPrice * qty;
          if (isDrinkProduct({ category: prod?.categoryName || '', name: it.name })) {
            hasDrinks = true;
          } else {
            hasFood = true;
          }
        }
        sub = Number(sub.toFixed(2));
        const disc = Math.max(0, Math.min(sub, Number(body.discount ?? existing.discount) || 0));
        const fee = Math.max(0, Number(body.deliveryFee ?? existing.deliveryFee) || 0);
        const tot = Math.max(0, Number((sub - disc + fee).toFixed(2)));
        computedTotals = {
          subtotal: sub,
          total: tot,
          tax: Number(((tot * 15) / 115).toFixed(2)),
          sentToKitchen: existing.sentToKitchen || hasFood,
          sentToBar: existing.sentToBar || hasDrinks,
        };
      }

      const updated = await prisma.posOrder.update({
        where: { id },
        data: {
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.kitchenStage !== undefined ? { kitchenStage: body.kitchenStage } : {}),
          ...(body.tabSettled !== undefined ? { tabSettled: body.tabSettled } : {}),
          ...(body.paymentMethod !== undefined ? { paymentMethod: body.paymentMethod } : {}),
          ...(body.items !== undefined ? { itemsJson: body.items as unknown as Prisma.InputJsonValue } : {}),
          ...(computedTotals.subtotal !== undefined ? { subtotal: computedTotals.subtotal } : {}),
          ...(computedTotals.tax !== undefined ? { tax: computedTotals.tax } : {}),
          ...(computedTotals.total !== undefined ? { total: computedTotals.total } : {}),
          ...(computedTotals.sentToKitchen !== undefined ? { sentToKitchen: computedTotals.sentToKitchen } : {}),
          ...(computedTotals.sentToBar !== undefined ? { sentToBar: computedTotals.sentToBar } : {}),
          ...(body.items !== undefined ? { currentRound: existing.currentRound + 1 } : {}),
          ...(body.balanceDue !== undefined ? { balanceDue: Math.max(0, Number(body.balanceDue)) } : {}),
          ...(body.notes !== undefined ? { notes: String(body.notes).slice(0, 500) } : {}),
          ...(body.waiterName !== undefined ? { waiterName: body.waiterName } : {}),
          ...(body.tableOrCustomer !== undefined ? { tableOrCustomer: body.tableOrCustomer } : {}),
          ...(body.deliveryStatus !== undefined ? { deliveryStatus: body.deliveryStatus } : {}),
          ...(body.driver !== undefined ? { driverJson: body.driver as unknown as Prisma.InputJsonValue } : {}),
          ...(body.splitEntries !== undefined ? { splitEntriesJson: body.splitEntries as unknown as Prisma.InputJsonValue } : {}),
        },
      });

      const mapped = mapDbOrderToClient(updated);
      broadcastPosEvent('order:updated', mapped, ['tills', 'waiters', 'kitchen', 'bar']);
      if (body.items !== undefined || body.notes !== undefined) {
        broadcastPosEvent('order:modified', mapped, ['tills', 'waiters', 'kitchen', 'bar']);
        if (mapped.sentToKitchen) broadcastPosEvent('kitchen:ticket', mapped, ['kitchen']);
        if (mapped.sentToBar) broadcastPosEvent('bar:ticket', mapped, ['bar']);
      }
      broadcastQrOrderUpdate(id, {
        id: mapped.id,
        orderNumber: mapped.orderNumber,
        status: mapped.status,
        kitchenStage: mapped.kitchenStage,
        etaMinutes: mapped.etaMinutes,
      });
      res.json({ ok: true, order: mapped });
    } catch (err) {
      handlePrismaError(err, res, 'Failed to update order.');
    }
  });

  router.post(
    '/orders/:id/request-bill',
    requireAuth,
    requireStaffAccess({
      permissions: ['menu_till', 'till_payment', 'table_map', 'bar_till', 'admin_security'],
      adminFunction: 'tables_areas',
      minAdminLevel: 'operate',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const id = String(req.params.id || '');
      const note = String((req.body as { note?: string })?.note || '').trim().slice(0, 160);
      try {
        const order = await prisma.posOrder.findUnique({ where: { id } });
        if (!order) {
          res.status(404).json({ ok: false, error: 'Order not found.' });
          return;
        }

        const billEvent = {
          orderId: order.id,
          orderNumber: order.orderNumber,
          tableOrCustomer: order.tableOrCustomer,
          total: order.total,
          balanceDue: order.balanceDue ?? order.total,
          requestedBy: req.authContext!.staff.name,
          source: 'staff',
          note: note || undefined,
          requestedAtIso: new Date().toISOString(),
        };

        const matchedTable = await prisma.restaurantTable.findFirst({
          where: {
            OR: [{ activeOrderId: order.id }, { tableNumber: order.tableOrCustomer }],
          },
        });
        if (matchedTable) {
          const updatedTable = await prisma.restaurantTable.update({
            where: { id: matchedTable.id },
            data: { status: 'Pending Payment' },
          });
          broadcastPosEvent('table:updated', updatedTable, ['tills', 'waiters']);
        }

        await prisma.auditLog.create({
          data: {
            actionType: 'sale',
            actorName: req.authContext!.staff.name,
            actorRole: req.authContext!.staff.role,
            deviceId: req.authContext!.deviceId,
            deviceName: req.authContext!.deviceName,
            deviceMode: 'waiter',
            summary: `Bill requested for #${order.orderNumber} (${order.tableOrCustomer})`,
            amount: order.balanceDue ?? order.total,
          },
        });

        broadcastPosEvent('order:bill_requested', billEvent, ['tills', 'waiters', 'bar']);
        res.json({ ok: true, billRequest: billEvent });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to broadcast bill request.');
      }
    }
  );

  router.post(
    '/orders/:id/payments',
    requireAuth,
    requireStaffAccess({
      permissions: ['till_payment', 'bar_till', 'bnb_rooms', 'admin_security'],
      adminFunction: 'till',
      minAdminLevel: 'operate',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const orderId = String(req.params.id || '');
      const body = req.body as Partial<{
        idempotencyKey: string;
        amount: number;
        tipAmount: number;
        cashTendered: number;
        cardAmount: number;
        method: string;
        settleTab: boolean;
      }>;
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ ok: false, error: 'Valid positive payment amount required.' });
        return;
      }
      const idempotencyKey =
        String(body.idempotencyKey || '').trim() || `pay_${orderId}_${Date.now()}`;

      try {
        const result = await prisma.$transaction(async (tx) => {
          const dup = await tx.paymentTransaction.findUnique({ where: { idempotencyKey } });
          if (dup) {
            const ord = await tx.posOrder.findUnique({ where: { id: orderId } });
            return { payment: dup, order: ord, duplicate: true };
          }
          const ord = await tx.posOrder.findUnique({ where: { id: orderId } });
          if (!ord) throw new Error('ORDER_NOT_FOUND');

          const payment = await tx.paymentTransaction.create({
            data: {
              idempotencyKey,
              orderId,
              amount: Number(amount.toFixed(2)),
              tipAmount: Number(body.tipAmount || 0),
              cashTendered: body.cashTendered ?? null,
              cardAmount: body.cardAmount ?? null,
              method: String(body.method || ord.paymentMethod || 'Card'),
              provider: 'local_pos',
              status: 'completed',
              verifiedServerSide: true,
              authorizedBy: req.authContext!.staff.name,
            },
          });

          const nextBalance = Math.max(0, Number(((ord.balanceDue ?? ord.total) - amount).toFixed(2)));
          const updatedOrd = await tx.posOrder.update({
            where: { id: orderId },
            data: {
              balanceDue: nextBalance,
              tabSettled: body.settleTab ?? nextBalance <= 0.01,
              paymentMethod: String(body.method || ord.paymentMethod),
              tipAmount: ord.tipAmount + Number(body.tipAmount || 0),
            },
          });

          await tx.auditLog.create({
            data: {
              actionType: 'sale',
              actorName: req.authContext!.staff.name,
              actorRole: req.authContext!.staff.role,
              deviceId: req.authContext!.deviceId,
              deviceName: req.authContext!.deviceName,
              deviceMode: 'till',
              summary: `Processed ${payment.method} payment for Order #${ord.orderNumber}`,
              amount: payment.amount,
            },
          });

          return { payment, order: updatedOrd, duplicate: false };
        });

        if (result.order) {
          const mapped = mapDbOrderToClient(result.order);
          broadcastPosEvent('order:settled', mapped, ['tills', 'waiters', 'bar']);
          if (!result.duplicate) {
            broadcastPosEvent(
              'payment:completed',
              {
                orderId: mapped.id,
                orderNumber: mapped.orderNumber,
                tableOrCustomer: mapped.tableOrCustomer,
                amount: result.payment.amount,
                tipAmount: result.payment.tipAmount,
                method: result.payment.method,
                balanceDue: mapped.balanceDue ?? 0,
                tabSettled: mapped.tabSettled,
                authorizedBy: req.authContext!.staff.name,
                createdAtIso: new Date().toISOString(),
              },
              ['tills', 'waiters', 'bar']
            );
          }
          res.json({ ok: true, duplicate: result.duplicate, payment: result.payment, order: mapped });
        } else {
          res.json({ ok: true, duplicate: result.duplicate, payment: result.payment });
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'ORDER_NOT_FOUND') {
          res.status(404).json({ ok: false, error: 'Order not found.' });
          return;
        }
        handlePrismaError(err, res, 'Payment transaction failed.');
      }
    }
  );

  router.post(
    '/orders/:id/refund',
    requireAuth,
    requireStaffAccess({
      permissions: ['till_payment', 'admin_security'],
      adminFunction: 'cash_up',
      minAdminLevel: 'approve',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const orderId = String(req.params.id || '');
      const body = req.body as Partial<{ amount: number; reason: string; idempotencyKey: string }>;
      const reason = String(body.reason || '').trim();
      const amount = Number(body.amount);
      if (!reason || !Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ ok: false, error: 'Refund amount and authorization reason are required.' });
        return;
      }
      const idempotencyKey = String(body.idempotencyKey || `ref_${orderId}_${Date.now()}`);
      const refund = await prisma.paymentTransaction.create({
        data: {
          idempotencyKey,
          orderId,
          amount: -Math.abs(Number(amount.toFixed(2))),
          method: 'Refund',
          provider: 'local_pos',
          status: 'refunded',
          verifiedServerSide: true,
          authorizedBy: req.authContext!.staff.name,
          reason,
        },
      });
      await prisma.auditLog.create({
        data: {
          actionType: 'void',
          actorName: req.authContext!.staff.name,
          actorRole: req.authContext!.staff.role,
          approvedBy: req.authContext!.staff.name,
          deviceId: req.authContext!.deviceId,
          deviceName: req.authContext!.deviceName,
          deviceMode: 'till',
          summary: `Refunded R${amount.toFixed(2)} on order ${orderId}: ${reason}`,
          amount: -Math.abs(amount),
        },
      });
      res.json({ ok: true, refund });
    }
  );

  /* ---------------- Customer Public QR Menu & Ordering (Strict Price Validation) ---------------- */
  router.get('/public/qr/menu', async (req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    try {
      const tableId = String(req.query.tableId || '').trim();
      const token = String(req.query.token || '').trim();
      const [products, categories, tables, settingsRows] = await Promise.all([
        prisma.product.findMany({ where: { available: true }, orderBy: { name: 'asc' } }),
        prisma.menuCategory.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
        prisma.restaurantTable.findMany({ orderBy: { tableNumber: 'asc' } }),
        prisma.systemSetting.findMany({
          where: { key: { in: ['restaurant_name', 'tax_rate', 'qr_settings'] } },
        }),
      ]);

      const selectedTable = token
        ? tables.find((t) => t.qrToken === token)
        : tableId
          ? tables.find(
              (t) =>
                t.id === tableId || t.tableNumber.toLowerCase() === tableId.toLowerCase()
            )
          : undefined;
      if (selectedTable && token && selectedTable.qrToken !== token) {
        res.status(403).json({ ok: false, error: 'Invalid or expired table QR code.' });
        return;
      }
      if (!selectedTable && token) {
        res.status(403).json({ ok: false, error: 'QR code does not match an active table.' });
        return;
      }

      const settings: Record<string, unknown> = {};
      for (const s of settingsRows) settings[s.key] = s.valueJson;

      res.json({
        ok: true,
        restaurantName: settings.restaurant_name || 'NPS SUMMERBREEZE POS',
        taxRate: typeof settings.tax_rate === 'number' ? settings.tax_rate : 15,
        qrSettings: settings.qr_settings || null,
        table: selectedTable
          ? {
              id: selectedTable.id,
              tableNumber: selectedTable.tableNumber,
              area: selectedTable.areaName,
              seats: selectedTable.seats,
              qrToken: selectedTable.qrToken,
            }
          : null,
        categories: categories.map((c) => c.name),
        // Public menu excludes confidential cost/margin data
        products: products.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          category: p.categoryName,
          price: p.price,
          available: p.available,
          imageUrl: p.imageUrl,
          imageKey: p.imageKey,
          prepMinutes: p.prepMinutes,
          portionSize: p.portionSize,
        })),
      });
    } catch (err) {
      handlePrismaError(err, res, 'Failed to load public QR menu.');
    }
  });

  router.post('/public/qr/orders', async (req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const body = req.body as Partial<{
      tableId: string;
      tableNumber: string;
      qrToken: string;
      customerName: string;
      notes: string;
      tipPercent: number;
      qrOrderMode: string;
      items: Array<{ productId: string; quantity: number; optionsLabel?: string; itemNote?: string }>;
      clientMutationId: string;
    }>;

    const reqItems = Array.isArray(body.items) ? body.items : [];
    if (reqItems.length === 0) {
      res.status(400).json({ ok: false, error: 'Select at least one menu item.' });
      return;
    }

    const clientMutationId =
      String(body.clientMutationId || '').trim() || `qr_${crypto.randomUUID()}`;

    try {
      const existing = await prisma.posOrder.findFirst({ where: { clientMutationId } });
      if (existing) {
        res.json({ ok: true, duplicate: true, order: mapDbOrderToClient(existing) });
        return;
      }

      const [dbProducts, tables, qrSettingRow] = await Promise.all([
        prisma.product.findMany({ where: { available: true } }),
        prisma.restaurantTable.findMany(),
        prisma.systemSetting.findUnique({ where: { key: 'qr_settings' } }),
      ]);

      const qrTokenInput = String(body.qrToken || '').trim();
      const rawTableRef = String(body.tableId || body.tableNumber || '').trim();

      let matchedTable = qrTokenInput
        ? tables.find((t) => t.qrToken === qrTokenInput)
        : undefined;
      if (!matchedTable && rawTableRef) {
        matchedTable = tables.find(
          (t) =>
            t.id === rawTableRef ||
            t.tableNumber.toLowerCase() === rawTableRef.toLowerCase()
        );
      }

      if (qrTokenInput && matchedTable && matchedTable.qrToken !== qrTokenInput) {
        res.status(403).json({ ok: false, error: 'Invalid table QR token.' });
        return;
      }
      if (qrTokenInput && !matchedTable) {
        res.status(403).json({ ok: false, error: 'Table QR token not recognized.' });
        return;
      }

      const prodMap = new Map(dbProducts.map((p) => [p.id, p]));
      let serverSubtotal = 0;
      let hasFood = false;
      let hasDrinks = false;
      const validatedItems: OrderLineItem[] = [];

      for (const item of reqItems) {
        const baseId = String(item.productId || '').split('::')[0];
        const prod = prodMap.get(baseId);
        const qty = Math.max(1, Math.min(50, Math.floor(Number(item.quantity) || 1)));
        if (!prod) {
          res.status(400).json({ ok: false, error: 'One or more selected menu items are unavailable.' });
          return;
        }
        // Server-enforced price prevents client price tampering
        serverSubtotal += prod.price * qty;
        if (isDrinkProduct({ category: prod.categoryName, name: prod.name })) hasDrinks = true;
        else hasFood = true;
        validatedItems.push({
          productId: prod.id,
          baseProductId: prod.id,
          name: prod.name,
          price: prod.price,
          quantity: qty,
          optionsLabel: item.optionsLabel ? String(item.optionsLabel).slice(0, 120) : undefined,
          itemNote: item.itemNote ? String(item.itemNote).slice(0, 160) : undefined,
        });
      }

      const qrCfg = (qrSettingRow?.valueJson || {}) as {
        serviceChargePercent?: number;
        maxTipPercent?: number;
      };
      const serviceChargePct = Math.max(0, Math.min(25, Number(qrCfg.serviceChargePercent) || 0));
      const serviceChargeAmt = Number(((serverSubtotal * serviceChargePct) / 100).toFixed(2));
      const maxTip = Math.max(0, Math.min(30, Number(qrCfg.maxTipPercent) || 20));
      const safeTipPct = Math.max(0, Math.min(maxTip, Number(body.tipPercent) || 0));
      const safeTipAmount = Number(((serverSubtotal * safeTipPct) / 100).toFixed(2));

      const tableNum = matchedTable
        ? matchedTable.tableNumber
        : String(body.tableNumber || body.tableId || 'QR Guest').slice(0, 40);
      const total = Number((serverSubtotal + serviceChargeAmt + safeTipAmount).toFixed(2));
      const tax = Number((((serverSubtotal + serviceChargeAmt) * 15) / 115).toFixed(2));

      const created = await prisma.posOrder.create({
        data: {
          clientMutationId,
          orderNumber: `QR-${Date.now().toString().slice(-5)}`,
          tableId: matchedTable?.id || null,
          tableOrCustomer: tableNum,
          orderType: 'Dine-In',
          paymentMethod: 'Tab',
          status: 'Preparing',
          kitchenStage: 'New',
          isOpenTab: true,
          tabSettled: false,
          itemsJson: validatedItems as unknown as Prisma.InputJsonValue,
          subtotal: Number(serverSubtotal.toFixed(2)),
          discount: 0,
          tax,
          total,
          balanceDue: total,
          tipAmount: safeTipAmount,
          tipPercent: safeTipPct > 0 ? safeTipPct : null,
          tipType: safeTipAmount > 0 ? 'qr' : null,
          notes: String(body.notes || '').slice(0, 300),
          customerName: body.customerName ? String(body.customerName).slice(0, 80) : null,
          sentToKitchen: hasFood,
          sentToBar: hasDrinks,
          sentAt: new Date(),
          qrOrderMode: body.qrOrderMode === 'hybrid_deposit' ? 'hybrid_deposit' : 'pay_after',
        },
      });

      if (matchedTable) {
        const updatedTbl = await prisma.restaurantTable.update({
          where: { id: matchedTable.id },
          data: {
            status: 'Occupied',
            activeOrderId: created.id,
            activeOrderTotal: created.total,
            occupiedSinceAt: matchedTable.occupiedSinceAt || new Date(),
          },
        });
        broadcastPosEvent('table:updated', updatedTbl, ['tills', 'waiters']);
      }

      const mapped = mapDbOrderToClient(created);
      broadcastPosEvent('order:created', mapped, ['tills', 'waiters']);
      if (hasFood) broadcastPosEvent('kitchen:ticket', mapped, ['kitchen']);
      if (hasDrinks) broadcastPosEvent('bar:ticket', mapped, ['bar']);

      res.status(201).json({
        ok: true,
        order: {
          id: mapped.id,
          orderNumber: mapped.orderNumber,
          tableOrCustomer: mapped.tableOrCustomer,
          status: mapped.status,
          kitchenStage: mapped.kitchenStage,
          total: mapped.total,
          items: mapped.items,
          createdAtIso: mapped.createdAtIso,
        },
      });
    } catch (err) {
      handlePrismaError(err, res, 'Failed to submit QR order.');
    }
  });

  router.post('/public/qr/orders/:id/request-bill', async (req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const id = String(req.params.id || '');
    const note = String((req.body as { note?: string })?.note || '').trim().slice(0, 160);
    try {
      const order = await prisma.posOrder.findUnique({ where: { id } });
      if (!order || !order.qrOrderMode) {
        res.status(404).json({ ok: false, error: 'QR order not found.' });
        return;
      }

      const billEvent = {
        orderId: order.id,
        orderNumber: order.orderNumber,
        tableOrCustomer: order.tableOrCustomer,
        total: order.total,
        balanceDue: order.balanceDue ?? order.total,
        requestedBy: order.customerName || `Guest (${order.tableOrCustomer})`,
        source: 'qr_customer',
        note: note || undefined,
        requestedAtIso: new Date().toISOString(),
      };

      const matchedTable = await prisma.restaurantTable.findFirst({
        where: {
          OR: [
            ...(order.tableId ? [{ id: order.tableId }] : []),
            { activeOrderId: order.id },
            { tableNumber: order.tableOrCustomer },
          ],
        },
      });
      if (matchedTable) {
        const updatedTbl = await prisma.restaurantTable.update({
          where: { id: matchedTable.id },
          data: { status: 'Pending Payment' },
        });
        broadcastPosEvent('table:updated', updatedTbl, ['tills', 'waiters']);
      }

      broadcastPosEvent('order:bill_requested', billEvent, ['tills', 'waiters', 'bar']);
      broadcastQrOrderUpdate(order.id, {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        kitchenStage: order.kitchenStage,
        billRequested: true,
      });

      res.json({ ok: true, billRequest: billEvent });
    } catch (err) {
      handlePrismaError(err, res, 'Failed to request bill.');
    }
  });

  router.get('/public/qr/orders/:id', async (req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    try {
      const id = String(req.params.id || '');
      const order = await prisma.posOrder.findUnique({ where: { id } });
      if (!order) {
        res.status(404).json({ ok: false, error: 'Order not found.' });
        return;
      }
      res.json({
        ok: true,
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          kitchenStage: order.kitchenStage,
          total: order.total,
          etaMinutes: order.etaMinutes,
          createdAtIso: order.createdAt.toISOString(),
        },
      });
    } catch (err) {
      handlePrismaError(err, res, 'Failed to read QR order status.');
    }
  });

  /* ---------------- Inventory, Suppliers, GRVs & Adjustments ---------------- */
  router.get('/inventory/overview', requireAuth, async (_req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const [ingredients, suppliers, recipes, grvs, movements] = await Promise.all([
      prisma.ingredient.findMany({ orderBy: { name: 'asc' } }),
      prisma.supplier.findMany({ orderBy: { name: 'asc' } }),
      prisma.recipe.findMany({ orderBy: { productName: 'asc' } }),
      prisma.grvRecord.findMany({ take: 100, orderBy: { createdAt: 'desc' } }),
      prisma.stockMovement.findMany({ take: 200, orderBy: { createdAt: 'desc' } }),
    ]);
    const lowStock = ingredients.filter((i) => i.stockQty <= i.lowStockThreshold);
    res.json({ ok: true, ingredients, suppliers, recipes, grvs, movements, lowStock });
  });

  router.post(
    '/inventory/adjustments',
    requireAuth,
    requireStaffAccess({
      permissions: ['kitchen_stock', 'bar_stock', 'receiving_goods', 'buyer_ordering', 'admin_security'],
      adminFunction: 'stock',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const body = req.body as Partial<{
        ingredientId: string;
        quantityDelta: number;
        reason: string;
        movementType: string;
      }>;
      const ingredientId = String(body.ingredientId || '');
      const delta = Number(body.quantityDelta);
      if (!ingredientId || !Number.isFinite(delta) || delta === 0) {
        res.status(400).json({ ok: false, error: 'Ingredient and non-zero adjustment quantity required.' });
        return;
      }

      const result = await prisma.$transaction(async (tx) => {
        const ing = await tx.ingredient.findUnique({ where: { id: ingredientId } });
        if (!ing) throw new Error('NOT_FOUND');
        const nextStock = roundStock(Math.max(0, ing.stockQty + delta));
        const updated = await tx.ingredient.update({
          where: { id: ingredientId },
          data: { stockQty: nextStock },
        });
        const movement = await tx.stockMovement.create({
          data: {
            ingredientId,
            movementType: body.movementType || 'adjustment',
            quantityDelta: roundStock(delta),
            unit: ing.baseUnit,
            referenceType: 'manual',
            performedBy: req.authContext!.staff.name,
            notes: String(body.reason || 'Manual stock count adjustment').slice(0, 200),
          },
        });
        return { updated, movement };
      });
      broadcastPosEvent('inventory:updated', result.updated, ['inventory']);
      res.json({ ok: true, ...result });
    }
  );

  /* ---------------- Reservations (Double-Booking Prevention) ---------------- */
  router.post('/reservations', async (req: Request, res: Response) => {
    if (!ensureDatabaseAvailable(res)) return;
    const staffCtx = await tryResolveOptionalAuth(req);
    const body = req.body as Record<string, unknown>;
    const tableId = String(body.tableId || '');
    const bookingDate = String(body.date || '');
    const bookingTime = String(body.time || '');
    const customerName = String(body.customerName || '').trim();
    const phone = String(body.phone || '').trim();
    const partySize = Math.max(1, Number(body.partySize) || 2);

    if (!tableId || !bookingDate || !bookingTime || !customerName || !phone) {
      res.status(400).json({ ok: false, error: 'Complete reservation details are required.' });
      return;
    }

    const policySetting = await prisma.systemSetting.findUnique({ where: { key: 'reservation_policy' } });
    const policy = (policySetting?.valueJson as ReservationPolicyConfig | undefined) || DEFAULT_RESERVATION_POLICY;
    const duration = Number(body.durationMinutes) || policy.bookingDurationMinutes || 120;
    const buffer = Number(body.bufferMinutes) || policy.cleaningBufferMinutes || 15;
    const buckets = buildOverlappingSlotLockKeys(tableId, bookingDate, bookingTime, duration, buffer);
    const bookingId = String(body.id || `res_${crypto.randomUUID().slice(0, 12)}`);

    const depositRequired = Math.max(0, Number(body.depositRequired || 0));
    // Unauthenticated guests cannot self-mark deposits as paid or confirm bookings without staff/PayFast ITN
    const safeDepositPaid = staffCtx ? Math.max(0, Number(body.depositPaid || 0)) : 0;
    const safePaymentStatus = staffCtx
      ? String(body.paymentStatus || (depositRequired > 0 ? 'pending' : 'not_required'))
      : depositRequired > 0
        ? 'pending'
        : 'not_required';
    const safeStatus = staffCtx
      ? String(body.status || 'Reserved')
      : depositRequired > 0
        ? 'Pending Payment'
        : 'Reserved';
    const isPending = safeStatus === 'Pending Payment';

    try {
      const created = await prisma.$transaction(async (tx) => {
        const table = await tx.restaurantTable.findUnique({ where: { id: tableId } });
        if (!table) throw new Error('TABLE_NOT_FOUND');
        if (partySize > table.seats) {
          throw new Error(`Selected table only seats ${table.seats} guest(s).`);
        }

        const existingHolds = await tx.tableHold.findMany({
          where: { slotKey: { in: buckets.map((b) => b.key) } },
        });
        const nowMs = Date.now();
        for (const h of existingHolds) {
          const active =
            h.status === 'active' ||
            (h.status === 'pending_payment' && (!h.expiresAt || nowMs <= h.expiresAt.getTime()));
          if (active && h.bookingId !== bookingId) {
            throw new Error('Selected table overlaps an existing reservation or active hold.');
          }
        }

        const holdExpiresAt = new Date(nowMs + (policy.holdTimeoutMinutes || 15) * 60_000);

        for (const b of buckets) {
          await tx.tableHold.upsert({
            where: { slotKey: b.key },
            create: {
              slotKey: b.key,
              tableId,
              bookingDate,
              bookingTime,
              bookingId,
              status: isPending ? 'pending_payment' : 'active',
              expiresAt: isPending ? holdExpiresAt : null,
            },
            update: {
              bookingId,
              status: isPending ? 'pending_payment' : 'active',
              expiresAt: isPending ? holdExpiresAt : null,
            },
          });
        }

        return tx.tableBooking.create({
          data: {
            id: bookingId,
            referenceCode: body.referenceCode ? String(body.referenceCode) : `NPS-${Date.now().toString(36).toUpperCase()}`,
            channel: staffCtx ? String(body.channel || 'staff') : String(body.channel === 'qr' ? 'qr' : 'online'),
            tableId,
            tableNumber: table.tableNumber,
            area: table.areaName,
            customerName,
            phone,
            email: body.email ? String(body.email) : null,
            bookingDate,
            bookingTime,
            durationMinutes: duration,
            bufferMinutes: buffer,
            partySize,
            bookedBy: staffCtx ? staffCtx.staff.name : null,
            notes: body.notes ? String(body.notes) : null,
            depositRequired,
            depositPaid: safeDepositPaid,
            paymentStatus: safePaymentStatus,
            paymentReference: body.paymentReference ? String(body.paymentReference) : null,
            status: safeStatus,
            holdExpiresAt: isPending ? holdExpiresAt : null,
          },
        });
      });

      broadcastPosEvent('reservation:updated', created, ['reservations', 'tills', 'waiters']);
      res.status(201).json({ ok: true, booking: created });
    } catch (err) {
      res.status(409).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Reservation conflict.',
      });
    }
  });

  /* ---------------- Cash-Up & Reports ---------------- */
  router.post(
    '/cashups',
    requireAuth,
    requireStaffAccess({
      permissions: ['till_payment', 'bar_till', 'bnb_rooms', 'admin_security'],
      adminFunction: 'cash_up',
      minAdminLevel: 'operate',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const b = req.body as Record<string, unknown>;
      const created = await prisma.cashUpSubmission.create({
        data: {
          id: typeof b.id === 'string' ? b.id : undefined,
          businessDate: String(b.businessDate || new Date().toISOString().slice(0, 10)),
          department: String(b.department || 'cashier'),
          staffName: String(b.staffName || req.authContext!.staff.name),
          staffRole: String(b.staffRole || req.authContext!.staff.role),
          supervisorName: String(b.supervisorName || ''),
          managerName: String(b.managerName || ''),
          shiftLabel: String(b.shiftLabel || 'Full Day'),
          shiftStartTime: String(b.shiftStartTime || '08:00'),
          shiftEndTime: String(b.shiftEndTime || '22:00'),
          expectedJson: (b.expected || {}) as Prisma.InputJsonValue,
          countedJson: (b.counted || {}) as Prisma.InputJsonValue,
          differencesJson: (b.differences || {}) as Prisma.InputJsonValue,
          payouts: Number(b.payouts || 0),
          notes: String(b.notes || ''),
          status: String(b.status || 'Pending'),
        },
      });
      res.status(201).json({ ok: true, cashUp: created });
    }
  );

  router.get(
    '/reports/summary',
    requireAuth,
    requireStaffAccess({
      permissions: ['admin_security', 'till_payment'],
      adminFunction: 'reports',
      minAdminLevel: 'view',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10));
      const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
      const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);
      const [orders, payments, cashUps] = await Promise.all([
        prisma.posOrder.findMany({
          where: { createdAt: { gte: dayStart, lte: dayEnd }, status: { not: 'Voided' } },
        }),
        prisma.paymentTransaction.findMany({
          where: { createdAt: { gte: dayStart, lte: dayEnd } },
        }),
        prisma.cashUpSubmission.findMany({ where: { businessDate: dateStr } }),
      ]);
      const totals: CashUpAmounts = { cash: 0, card: 0, eft: 0, room: 0, tips: 0 };
      let revenue = 0;
      for (const o of orders) {
        revenue += o.total;
        totals.tips += o.tipAmount || 0;
        if (o.paymentMethod === 'Cash') totals.cash += o.total;
        else if (o.paymentMethod === 'Card') totals.card += o.total;
        else if (o.paymentMethod === 'EFT' || o.paymentMethod === 'SnapScan') totals.eft += o.total;
        else if (o.paymentMethod === 'Room Folio') totals.room += o.total;
        else if (o.paymentMethod === 'Split') {
          totals.cash += o.splitCashAmount || 0;
          totals.card += o.splitCardAmount || 0;
        }
      }
      res.json({
        ok: true,
        businessDate: dateStr,
        orderCount: orders.length,
        revenue: Number(revenue.toFixed(2)),
        breakdown: totals,
        paymentTransactionsCount: payments.length,
        cashUpsCount: cashUps.length,
      });
    }
  );

  /* ---------------- Migration from IndexedDB / Firebase -> PostgreSQL ---------------- */
  router.post(
    '/migration/import',
    requireAuth,
    requireStaffAccess({ developerOnly: true }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const body = req.body as Record<string, unknown>;
      const counts: Record<string, number> = {};

      await prisma.$transaction(async (tx) => {
        if (Array.isArray(body.categories)) {
          for (let i = 0; i < body.categories.length; i += 1) {
            const name = String(body.categories[i]).trim();
            if (!name) continue;
            await tx.menuCategory.upsert({
              where: { name },
              create: { name, sortOrder: i, active: true },
              update: { sortOrder: i },
            });
          }
          counts.categories = body.categories.length;
        }
        if (Array.isArray(body.products)) {
          for (const p of body.products as Array<Record<string, unknown>>) {
            const id = String(p.id || '');
            if (!id) continue;
            await tx.product.upsert({
              where: { id },
              create: {
                id,
                name: String(p.name || 'Item'),
                description: String(p.description || ''),
                categoryName: String(p.category || 'Burgers'),
                price: Number(p.price || 0),
                available: p.available !== false,
                barcode: p.barcode ? String(p.barcode) : null,
                comboItemsJson: Array.isArray(p.comboItems)
                  ? (p.comboItems as Prisma.InputJsonValue)
                  : Prisma.JsonNull,
                imageUrl: p.imageUrl ? String(p.imageUrl) : null,
                imageKey: String(p.imageKey || 'custom'),
                prepMinutes: Number(p.prepMinutes || 10),
                portionSize: p.portionSize ? String(p.portionSize) : null,
                portionsYield: p.portionsYield ? Number(p.portionsYield) : null,
                isCustom: Boolean(p.isCustom),
              },
              update: {
                name: String(p.name || 'Item'),
                price: Number(p.price || 0),
                available: p.available !== false,
                barcode: p.barcode ? String(p.barcode) : null,
              },
            });
          }
          counts.products = body.products.length;
        }
        if (Array.isArray(body.orders)) {
          for (const o of body.orders as Array<PosOrder>) {
            if (!o.id) continue;
            await tx.posOrder.upsert({
              where: { id: o.id },
              create: {
                id: o.id,
                clientMutationId: `mig_${o.id}`,
                orderNumber: o.orderNumber || o.id.slice(0, 8),
                tableOrCustomer: o.tableOrCustomer || 'Walk-in',
                orderType: o.orderType || 'In-Store',
                paymentMethod: o.paymentMethod || 'Cash',
                status: o.status || 'Completed',
                kitchenStage: o.kitchenStage || 'Ready',
                tabSettled: Boolean(o.tabSettled),
                isOpenTab: Boolean(o.isOpenTab),
                itemsJson: (o.items || []) as unknown as Prisma.InputJsonValue,
                subtotal: Number(o.subtotal || 0),
                discount: Number(o.discount || 0),
                tax: Number(o.tax || 0),
                total: Number(o.total || 0),
                notes: o.notes || '',
                tipAmount: Number(o.tipAmount || 0),
                cashierName: o.cashierName || null,
                waiterName: o.waiterName || null,
                stockDeducted: true,
                createdAt: o.createdAtIso ? new Date(o.createdAtIso) : new Date(),
              },
              update: {},
            });
          }
          counts.orders = body.orders.length;
        }
      });

      await prisma.auditLog.create({
        data: {
          actionType: 'device',
          actorName: req.authContext!.staff.name,
          actorRole: req.authContext!.staff.role,
          deviceId: req.authContext!.deviceId,
          deviceName: req.authContext!.deviceName,
          deviceMode: 'back_office',
          summary: `Migrated local/Firebase POS data into PostgreSQL (${JSON.stringify(counts)})`,
        },
      });

      res.json({ ok: true, migratedCounts: counts });
    }
  );

  /* ---------------- Database Backups (Admin / Developer Only) ---------------- */
  router.get(
    '/backups',
    requireAuth,
    requireStaffAccess({
      permissions: ['admin_security'],
      adminFunction: 'settings',
      minAdminLevel: 'view',
    }),
    async (_req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const [config, history] = await Promise.all([
        readBackupConfig(),
        prisma.backupHistory.findMany({ take: 50, orderBy: { createdAt: 'desc' } }),
      ]);
      res.json({ ok: true, config, history });
    }
  );

  router.get(
    '/config/status',
    requireAuth,
    requireStaffAccess({ developerOnly: true }),
    async (_req: Request, res: Response) => {
      const backupCfg = await readBackupConfig().catch(() => null);
      const report = validateServerConfiguration({
        backupDirOverride: backupCfg?.directory,
        pgDumpOverride: backupCfg?.pgDumpPath,
        forceRefresh: true,
      });
      res.json({
        ok: true,
        ...report,
      });
    }
  );

  router.post(
    '/config/validate',
    requireAuth,
    requireStaffAccess({ developerOnly: true }),
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as Partial<{
        backupDir: string;
        pgDumpPath: string;
      }>;
      const report = validateServerConfiguration({
        backupDirOverride: body.backupDir,
        pgDumpOverride: body.pgDumpPath,
        forceRefresh: true,
      });
      res.json({
        ok: report.valid,
        ...report,
      });
    }
  );

  router.put(
    '/backups/config',
    requireAuth,
    requireStaffAccess({ developerOnly: true }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      try {
        const cfg = await saveBackupConfig(req.body || {}, req.authContext!.staff.name);
        res.json({ ok: true, config: cfg });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid backup configuration.',
        });
      }
    }
  );

  router.post(
    '/backups/run',
    requireAuth,
    requireStaffAccess({ developerOnly: true }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const body = req.body as Partial<{ directory: string }>;
      const result = await runDatabaseBackup({
        triggerType: 'manual',
        createdBy: req.authContext!.staff.name,
        targetDirectory: body.directory,
      });
      if (!result.ok) {
        res.status(500).json(result);
        return;
      }
      broadcastPosEvent('backup:completed', result, ['admin']);
      res.json(result);
    }
  );

  router.post(
    '/backups/verify',
    requireAuth,
    requireStaffAccess({ developerOnly: true }),
    async (req: Request, res: Response) => {
      if (!ensureDatabaseAvailable(res)) return;
      const filename = String((req.body as { filename?: string })?.filename || '');
      if (!filename) {
        res.status(400).json({ ok: false, error: 'Backup filename is required.' });
        return;
      }
      const resVerify = await verifyBackupIntegrity(filename);
      res.status(resVerify.ok ? 200 : 404).json(resVerify);
    }
  );

  return router;
}

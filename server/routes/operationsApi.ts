import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { MeasurementUnit } from '../../src/types/pos';
import { convertToBaseUnit, roundStock } from '../../src/utils/units';
import { requireAuth, requireStaffAccess } from '../auth';
import {
  readBackupConfig,
  resolveBackupDirectory,
  runDatabaseBackup,
} from '../backup';
import { getDatabaseStatus, handlePrismaError, prisma } from '../db';
import { broadcastPosEvent } from '../socket';

function ensureDb(res: Response): boolean {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({
      ok: false,
      error: 'Central PostgreSQL database is not connected.',
    });
    return false;
  }
  return true;
}

export function createOperationsApiRouter(): express.Router {
  const router = express.Router();

  /* ---------------- Suppliers, Recipes, GRVs, Wastage & Stock Requests ---------------- */
  router.post(
    '/inventory/suppliers',
    requireAuth,
    requireStaffAccess({
      permissions: ['buyer_ordering', 'admin_security'],
      adminFunction: 'buyer',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const b = req.body as Record<string, unknown>;
        const supplier = await prisma.supplier.upsert({
          where: { id: String(b.id || `sup_${Date.now()}`) },
          create: {
            id: typeof b.id === 'string' ? b.id : undefined,
            name: String(b.name || '').trim(),
            contactName: String(b.contactName || ''),
            phone: String(b.phone || ''),
            email: String(b.email || ''),
            address: String(b.address || ''),
          },
          update: {
            name: String(b.name || '').trim(),
            contactName: String(b.contactName || ''),
            phone: String(b.phone || ''),
            email: String(b.email || ''),
            address: String(b.address || ''),
          },
        });
        res.json({ ok: true, supplier });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to save supplier.');
      }
    }
  );

  router.put(
    '/inventory/recipes',
    requireAuth,
    requireStaffAccess({
      permissions: ['kitchen_stock', 'recipes_stock_req', 'admin_security'],
      adminFunction: 'stock',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const b = req.body as {
          id?: string;
          productId: string;
          productName: string;
          items: unknown[];
        };
        if (!b.productId) {
          res.status(400).json({ ok: false, error: 'productId is required.' });
          return;
        }
        const recipe = await prisma.recipe.upsert({
          where: { productId: b.productId },
          create: {
            id: b.id || undefined,
            productId: b.productId,
            productName: String(b.productName || ''),
            itemsJson: (b.items || []) as Prisma.InputJsonValue,
          },
          update: {
            productName: String(b.productName || ''),
            itemsJson: (b.items || []) as Prisma.InputJsonValue,
          },
        });
        broadcastPosEvent('inventory:updated', { reason: 'recipe', recipeId: recipe.id }, ['inventory']);
        res.json({ ok: true, recipe });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to save recipe.');
      }
    }
  );

  router.post(
    '/inventory/grvs',
    requireAuth,
    requireStaffAccess({
      permissions: ['receiving_goods', 'buyer_ordering', 'admin_security'],
      adminFunction: 'stock',
      minAdminLevel: 'operate',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const b = req.body as {
          id?: string;
          grvNumber: string;
          supplierId: string;
          supplierName: string;
          invoiceNumber?: string;
          receivedDate: string;
          notes?: string;
          items: Array<{
            ingredientId: string;
            ingredientName: string;
            quantity: number;
            unit: MeasurementUnit;
            cost: number;
          }>;
          totalCost: number;
        };
        const items = Array.isArray(b.items) ? b.items : [];
        if (!b.grvNumber || !b.supplierId || items.length === 0) {
          res.status(400).json({ ok: false, error: 'GRV number, supplier, and items are required.' });
          return;
        }

        const grv = await prisma.$transaction(async (tx) => {
          const dup = await tx.grvRecord.findUnique({ where: { grvNumber: b.grvNumber } });
          if (dup) return dup;

          const created = await tx.grvRecord.create({
            data: {
              id: b.id || undefined,
              grvNumber: b.grvNumber,
              supplierId: b.supplierId,
              supplierName: b.supplierName,
              invoiceNumber: b.invoiceNumber || '',
              receivedDate: b.receivedDate,
              notes: b.notes || '',
              itemsJson: items as unknown as Prisma.InputJsonValue,
              totalCost: Number(b.totalCost || 0),
            },
          });

          for (const item of items) {
            const ing = await tx.ingredient.findUnique({ where: { id: item.ingredientId } });
            if (!ing) continue;
            const addBase = convertToBaseUnit(item.quantity, item.unit, ing.baseUnit as MeasurementUnit);
            await tx.ingredient.update({
              where: { id: ing.id },
              data: { stockQty: roundStock(ing.stockQty + addBase) },
            });
            await tx.stockMovement.create({
              data: {
                ingredientId: ing.id,
                movementType: 'grv_receive',
                quantityDelta: roundStock(addBase),
                unit: ing.baseUnit,
                referenceType: 'grv',
                referenceId: created.id,
                performedBy: req.authContext!.staff.name,
                notes: `GRV ${b.grvNumber}`,
              },
            });
          }
          return created;
        });
        broadcastPosEvent('inventory:updated', { reason: 'grv', grvId: grv.id }, ['inventory']);
        res.status(201).json({ ok: true, grv });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to record GRV.');
      }
    }
  );

  router.post(
    '/inventory/wastage',
    requireAuth,
    requireStaffAccess({
      permissions: ['kitchen_stock', 'bar_stock', 'admin_security'],
      adminFunction: 'stock',
      minAdminLevel: 'operate',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const b = req.body as {
          ingredientId: string;
          ingredientName: string;
          quantity: number;
          unit: MeasurementUnit;
          randLoss: number;
          reason: string;
        };
        const entry = await prisma.$transaction(async (tx) => {
          const ing = await tx.ingredient.findUnique({ where: { id: b.ingredientId } });
          if (!ing) throw new Error('INGREDIENT_NOT_FOUND');
          const lossBase = convertToBaseUnit(b.quantity, b.unit, ing.baseUnit as MeasurementUnit);
          await tx.ingredient.update({
            where: { id: ing.id },
            data: { stockQty: roundStock(Math.max(0, ing.stockQty - lossBase)) },
          });
          const w = await tx.wastageEntry.create({
            data: {
              ingredientId: b.ingredientId,
              ingredientName: b.ingredientName || ing.name,
              quantity: Number(b.quantity),
              unit: b.unit,
              randLoss: Number(b.randLoss || 0),
              reason: String(b.reason || 'Spoilage'),
              reportedBy: req.authContext!.staff.name,
            },
          });
          await tx.stockMovement.create({
            data: {
              ingredientId: ing.id,
              movementType: 'wastage',
              quantityDelta: -roundStock(lossBase),
              unit: ing.baseUnit,
              referenceType: 'wastage',
              referenceId: w.id,
              performedBy: req.authContext!.staff.name,
              notes: w.reason,
            },
          });
          return w;
        });
        broadcastPosEvent('inventory:updated', { reason: 'wastage', id: entry.id }, ['inventory']);
        res.status(201).json({ ok: true, wastage: entry });
      } catch (err) {
        if (err instanceof Error && err.message === 'INGREDIENT_NOT_FOUND') {
          res.status(404).json({ ok: false, error: 'Ingredient not found.' });
          return;
        }
        handlePrismaError(err, res, 'Failed to record wastage entry.');
      }
    }
  );

  /* ---------------- B&B Rooms & Guest Folios ---------------- */
  router.patch(
    '/bnb/rooms/:id',
    requireAuth,
    requireStaffAccess({
      permissions: ['bnb_rooms', 'housekeeping', 'admin_security'],
      adminFunction: 'bnb',
      minAdminLevel: 'operate',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const id = String(req.params.id || '');
        const b = req.body as Record<string, unknown>;
        const updated = await prisma.bnbRoom.update({
          where: { id },
          data: {
            ...(b.status !== undefined ? { status: String(b.status) } : {}),
            ...(b.guestName !== undefined ? { guestName: b.guestName ? String(b.guestName) : null } : {}),
            ...(b.guestPhone !== undefined ? { guestPhone: b.guestPhone ? String(b.guestPhone) : null } : {}),
            ...(b.guestCount !== undefined ? { guestCount: b.guestCount !== null ? Number(b.guestCount) : null } : {}),
            ...(b.checkInDate !== undefined ? { checkInDate: b.checkInDate ? String(b.checkInDate) : null } : {}),
            ...(b.checkOutDate !== undefined ? { checkOutDate: b.checkOutDate ? String(b.checkOutDate) : null } : {}),
            ...(b.nights !== undefined ? { nights: Math.max(1, Number(b.nights) || 1) } : {}),
            ...(b.depositPaid !== undefined ? { depositPaid: Number(b.depositPaid || 0) } : {}),
            ...(b.notes !== undefined ? { notes: b.notes ? String(b.notes) : null } : {}),
            ...(b.folioCharges !== undefined
              ? { folioChargesJson: b.folioCharges as Prisma.InputJsonValue }
              : {}),
          },
        });
        broadcastPosEvent('bnb:updated', updated, ['tills', 'waiters']);
        res.json({ ok: true, room: updated });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to update B&B room.');
      }
    }
  );

  /* ---------------- HR & Payroll ---------------- */
  router.post(
    '/hr/clock',
    requireAuth,
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const b = req.body as { staffId?: string; action: 'clock_in' | 'clock_out' };
        const targetId = b.staffId || req.authContext!.staff.id;
        const staff = await prisma.staffUser.findUnique({ where: { id: targetId } });
        if (!staff) {
          res.status(404).json({ ok: false, error: 'Staff member not found.' });
          return;
        }

        if (b.action === 'clock_in') {
          const entry = await prisma.hrClockEntry.create({
            data: {
              staffId: staff.id,
              staffName: staff.name,
              role: staff.role,
              clockInAt: new Date(),
            },
          });
          await prisma.staffUser.update({
            where: { id: staff.id },
            data: { clockedIn: true, lastClockInAt: entry.clockInAt },
          });
          res.json({ ok: true, entry });
          return;
        }

        const openEntry = await prisma.hrClockEntry.findFirst({
          where: { staffId: staff.id, clockOutAt: null },
          orderBy: { clockInAt: 'desc' },
        });
        if (openEntry) {
          const now = new Date();
          const hours = (now.getTime() - openEntry.clockInAt.getTime()) / 3600000;
          await prisma.hrClockEntry.update({
            where: { id: openEntry.id },
            data: {
              clockOutAt: now,
              overtimeHours: Math.max(0, Number((hours - 8).toFixed(2))),
            },
          });
        }
        await prisma.staffUser.update({
          where: { id: staff.id },
          data: { clockedIn: false },
        });
        res.json({ ok: true });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to record clock action.');
      }
    }
  );

  /* ---------------- System Settings & Devices ---------------- */
  router.put(
    '/settings/:key',
    requireAuth,
    requireStaffAccess({
      permissions: ['admin_security'],
      adminFunction: 'settings',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const key = String(req.params.key || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (!key) {
          res.status(400).json({ ok: false, error: 'Invalid settings key.' });
          return;
        }
        const saved = await prisma.systemSetting.upsert({
          where: { key },
          create: {
            key,
            valueJson: req.body as Prisma.InputJsonValue,
            updatedBy: req.authContext!.staff.name,
          },
          update: {
            valueJson: req.body as Prisma.InputJsonValue,
            updatedBy: req.authContext!.staff.name,
          },
        });
        broadcastPosEvent('settings:updated', { key, value: saved.valueJson });
        res.json({ ok: true, setting: saved });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to save system setting.');
      }
    }
  );

  router.post('/devices/register', requireAuth, async (req: Request, res: Response) => {
    if (!ensureDb(res)) return;
    try {
      const b = req.body as Partial<{
        deviceId: string;
        deviceName: string;
        deviceRole: string;
        deviceMode: string;
      }>;
      const deviceId = String(b.deviceId || req.authContext!.deviceId).slice(0, 80);
      const saved = await prisma.deviceTerminal.upsert({
        where: { deviceId },
        create: {
          deviceId,
          deviceName: String(b.deviceName || req.authContext!.deviceName).slice(0, 80),
          deviceRole: b.deviceRole || null,
          deviceMode: b.deviceMode || 'unrestricted',
          lastStaffName: req.authContext!.staff.name,
        },
        update: {
          ...(b.deviceName ? { deviceName: String(b.deviceName).slice(0, 80) } : {}),
          ...(b.deviceRole ? { deviceRole: b.deviceRole } : {}),
          ...(b.deviceMode ? { deviceMode: b.deviceMode } : {}),
          lastStaffName: req.authContext!.staff.name,
          lastSeenAt: new Date(),
        },
      });
      res.json({ ok: true, device: saved });
    } catch (err) {
      handlePrismaError(err, res, 'Failed to register device terminal.');
    }
  });

  /* ---------------- Path-Confined JSON Backup Restore ---------------- */
  router.post(
    '/backups/restore',
    requireAuth,
    requireStaffAccess({ developerOnly: true }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      const filename = path.basename(String((req.body as { filename?: string })?.filename || ''));
      if (!filename || !filename.endsWith('.json')) {
        res.status(400).json({
          ok: false,
          error: 'Select a valid verified JSON snapshot backup filename.',
        });
        return;
      }

      const cfg = await readBackupConfig();
      const baseDir = resolveBackupDirectory(cfg.directory);
      const resolved = path.resolve(baseDir, filename);
      if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
        res.status(404).json({ ok: false, error: 'Backup file not found in backup directory.' });
        return;
      }

      // Take safety pre-restore backup first
      await runDatabaseBackup({
        triggerType: 'pre_restore',
        createdBy: req.authContext!.staff.name,
      });

      const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as {
        format?: string;
        tables?: Record<string, Array<Record<string, unknown>>>;
      };
      if (parsed.format !== 'nps_postgres_snapshot_v1' || !parsed.tables) {
        res.status(400).json({ ok: false, error: 'Unsupported snapshot format.' });
        return;
      }

      const t = parsed.tables;
      await prisma.$transaction(async (tx) => {
        if (Array.isArray(t.systemSettings)) {
          for (const row of t.systemSettings) {
            await tx.systemSetting.upsert({
              where: { key: String(row.key) },
              create: {
                key: String(row.key),
                valueJson: row.valueJson as Prisma.InputJsonValue,
                updatedBy: (row.updatedBy as string) || 'Restore',
              },
              update: {
                valueJson: row.valueJson as Prisma.InputJsonValue,
                updatedBy: (row.updatedBy as string) || 'Restore',
              },
            });
          }
        }
        if (Array.isArray(t.products)) {
          for (const row of t.products) {
            await tx.product.upsert({
              where: { id: String(row.id) },
              create: row as never,
              update: row as never,
            });
          }
        }
        if (Array.isArray(t.ingredients)) {
          for (const row of t.ingredients) {
            await tx.ingredient.upsert({
              where: { id: String(row.id) },
              create: row as never,
              update: row as never,
            });
          }
        }
      });

      res.json({ ok: true, message: `Restored verified snapshot ${filename}.` });
    }
  );

  /* ---------------- Tables, Floor Areas, Menu Delete & Cash-Up Clear ---------------- */
  router.post(
    '/tables',
    requireAuth,
    requireStaffAccess({
      permissions: ['table_map', 'admin_security'],
      adminFunction: 'tables_areas',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const b = req.body as Record<string, unknown>;
        const tableNumber = String(b.tableNumber || '').trim().slice(0, 32);
        if (!tableNumber) {
          res.status(400).json({ ok: false, error: 'tableNumber is required.' });
          return;
        }
        const created = await prisma.restaurantTable.create({
          data: {
            id: typeof b.id === 'string' ? b.id : undefined,
            tableNumber,
            areaName: String(b.area || 'Main Restaurant'),
            seats: Math.max(1, Number(b.seats) || 4),
            status: String(b.status || 'Available'),
            locationNote: String(b.locationNote || ''),
            photoUrl: b.photoUrl ? String(b.photoUrl) : null,
            waiterName: b.waiterName ? String(b.waiterName) : null,
            x: Number(b.x ?? 50),
            y: Number(b.y ?? 50),
            qrToken: typeof b.qrToken === 'string' && b.qrToken ? b.qrToken : `tbl_${crypto.randomBytes(6).toString('hex')}`,
          },
        });
        broadcastPosEvent('table:updated', created, ['tills', 'waiters']);
        res.status(201).json({ ok: true, table: created });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to create table.');
      }
    }
  );

  router.delete(
    '/tables/:id',
    requireAuth,
    requireStaffAccess({
      permissions: ['table_map', 'admin_security'],
      adminFunction: 'tables_areas',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const id = String(req.params.id || '');
        await prisma.restaurantTable.deleteMany({ where: { id } });
        broadcastPosEvent('table:updated', { id, deleted: true }, ['tills', 'waiters']);
        res.json({ ok: true });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to delete table.');
      }
    }
  );

  router.post(
    '/areas',
    requireAuth,
    requireStaffAccess({
      permissions: ['table_map', 'admin_security'],
      adminFunction: 'tables_areas',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const b = req.body as Record<string, unknown>;
        const name = String(b.name || '').trim().slice(0, 60);
        if (!name) {
          res.status(400).json({ ok: false, error: 'Area name is required.' });
          return;
        }
        const saved = await prisma.floorArea.upsert({
          where: { name },
          create: {
            id: typeof b.id === 'string' ? b.id : undefined,
            name,
            subtitle: String(b.subtitle || 'Custom Dining Zone'),
            iconKey: b.iconKey ? String(b.iconKey) : null,
            boundsJson: (b.bounds || { xMin: 5, xMax: 95, yMin: 5, yMax: 95 }) as Prisma.InputJsonValue,
          },
          update: {
            subtitle: String(b.subtitle || 'Custom Dining Zone'),
          },
        });
        broadcastPosEvent('table:updated', { area: saved }, ['tills', 'waiters']);
        res.status(201).json({ ok: true, area: saved });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to save floor area.');
      }
    }
  );

  router.delete(
    '/menu/products/:id',
    requireAuth,
    requireStaffAccess({
      permissions: ['food_menu', 'drinks_menu', 'admin_security'],
      adminFunction: 'menu_edit',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const id = String(req.params.id || '');
        await prisma.product.deleteMany({ where: { id } });
        broadcastPosEvent('menu:updated', { action: 'delete', productId: id });
        res.json({ ok: true });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to delete product.');
      }
    }
  );

  router.post(
    '/bnb/rooms',
    requireAuth,
    requireStaffAccess({
      permissions: ['bnb_rooms', 'admin_security'],
      adminFunction: 'bnb',
      minAdminLevel: 'manage',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const b = req.body as Record<string, unknown>;
        const roomNumber = String(b.roomNumber || '').trim();
        if (!roomNumber) {
          res.status(400).json({ ok: false, error: 'roomNumber is required.' });
          return;
        }
        const created = await prisma.bnbRoom.upsert({
          where: { roomNumber },
          create: {
            id: typeof b.id === 'string' ? b.id : undefined,
            roomNumber,
            name: String(b.name || `Room ${roomNumber}`),
            ratePerNight: Number(b.ratePerNight || 0),
            capacity: b.capacity ? Number(b.capacity) : 2,
            beds: b.beds ? String(b.beds) : null,
            status: String(b.status || 'Vacant'),
            folioChargesJson: [] as Prisma.InputJsonValue,
          },
          update: {
            name: String(b.name || `Room ${roomNumber}`),
            ratePerNight: Number(b.ratePerNight || 0),
          },
        });
        broadcastPosEvent('bnb:updated', created, ['tills', 'waiters']);
        res.status(201).json({ ok: true, room: created });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to save B&B room.');
      }
    }
  );

  router.post(
    '/cashups/:id/clear',
    requireAuth,
    requireStaffAccess({
      permissions: ['till_payment', 'admin_security'],
      adminFunction: 'cash_up',
      minAdminLevel: 'approve',
    }),
    async (req: Request, res: Response) => {
      if (!ensureDb(res)) return;
      try {
        const id = String(req.params.id || '');
        const updated = await prisma.cashUpSubmission.update({
          where: { id },
          data: {
            status: 'Cleared',
            clearedBy: req.authContext!.staff.name,
            clearedAt: new Date(),
          },
        });
        res.json({ ok: true, cashUp: updated });
      } catch (err) {
        handlePrismaError(err, res, 'Failed to clear cash-up.');
      }
    }
  );

  return router;
}

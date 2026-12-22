import 'dotenv/config';
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { DEFAULT_CATEGORIES, DEFAULT_PRODUCTS } from '../src/data/defaultMenu';
import { DEFAULT_INGREDIENTS, DEFAULT_RECIPES, DEFAULT_SUPPLIERS } from '../src/data/defaultInventory';
import { DEFAULT_BNB_ROOMS } from '../src/data/defaultRooms';
import { DEFAULT_STAFF } from '../src/data/defaultStaff';
import { DEFAULT_AREAS, DEFAULT_TABLES } from '../src/data/defaultTables';
import { hashSecretScrypt } from '../server/auth';
import { validateBootstrapPinFormat } from '../server/config';

const prisma = new PrismaClient();

async function main() {
  console.log('[Seed] Checking NPS SUMMERBREEZE PostgreSQL initial data...');

  const existingStaffCount = await prisma.staffUser.count();
  if (existingStaffCount === 0) {
    const bootstrapAdminPin = (process.env.ADMIN_BOOTSTRAP_PIN || '').trim();
    const requirePin = process.env.NPS_REQUIRE_BOOTSTRAP_PIN === '1';

    if (requirePin && !bootstrapAdminPin) {
      throw new Error(
        'ADMIN_BOOTSTRAP_PIN is required during initial Windows installation. Run scripts\\windows\\install.bat to configure it securely.'
      );
    }

    if (bootstrapAdminPin) {
      const pinValidation = validateBootstrapPinFormat(bootstrapAdminPin);
      if (!pinValidation.valid) {
        throw new Error(`Invalid ADMIN_BOOTSTRAP_PIN: ${pinValidation.error}`);
      }
    } else {
      console.warn(
        '[Seed] ADMIN_BOOTSTRAP_PIN not provided — Admin account will use default preview PIN hash until updated in Staff & Clock.'
      );
    }

    for (const s of DEFAULT_STAFF) {
      const effectivePinHash =
        s.role === 'Admin' && bootstrapAdminPin
          ? hashSecretScrypt(bootstrapAdminPin)
          : s.pinHash;
      await prisma.staffUser.create({
        data: {
          id: s.id,
          name: s.name,
          title: s.title,
          role: s.role,
          department: s.department,
          permissionsJson: s.permissions || [],
          pinHash: effectivePinHash,
          active: s.active,
          clockedIn: Boolean(s.clockedIn),
          lastClockInAt: s.lastClockInIso ? new Date(s.lastClockInIso) : null,
        },
      });
    }
    console.log(`[Seed] Inserted ${DEFAULT_STAFF.length} staff profiles.`);
  }

  const existingCatCount = await prisma.menuCategory.count();
  if (existingCatCount === 0) {
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i += 1) {
      await prisma.menuCategory.create({
        data: {
          name: DEFAULT_CATEGORIES[i],
          sortOrder: i,
          active: true,
        },
      });
    }
  }

  const existingProdCount = await prisma.product.count();
  if (existingProdCount === 0) {
    for (const p of DEFAULT_PRODUCTS) {
      await prisma.product.create({
        data: {
          id: p.id,
          name: p.name,
          description: p.description,
          categoryName: p.category,
          price: p.price,
          available: p.available,
          barcode: p.barcode || null,
          comboItemsJson: p.comboItems ? (p.comboItems as unknown as object) : undefined,
          imageUrl: p.imageUrl || null,
          imageKey: p.imageKey,
          prepMinutes: p.prepMinutes,
          portionSize: p.portionSize || null,
          portionsYield: p.portionsYield || null,
          isCustom: Boolean(p.isCustom),
        },
      });
    }
    console.log(`[Seed] Inserted ${DEFAULT_PRODUCTS.length} menu products.`);
  }

  const existingSupCount = await prisma.supplier.count();
  if (existingSupCount === 0) {
    for (const sup of DEFAULT_SUPPLIERS) {
      await prisma.supplier.create({ data: sup });
    }
  }

  const existingIngCount = await prisma.ingredient.count();
  if (existingIngCount === 0) {
    for (const ing of DEFAULT_INGREDIENTS) {
      await prisma.ingredient.create({ data: ing });
    }
  }

  const existingRecCount = await prisma.recipe.count();
  if (existingRecCount === 0) {
    for (const rec of DEFAULT_RECIPES) {
      await prisma.recipe.create({
        data: {
          id: rec.id,
          productId: rec.productId,
          productName: rec.productName,
          itemsJson: rec.items as unknown as object,
        },
      });
    }
  }

  const existingAreaCount = await prisma.floorArea.count();
  if (existingAreaCount === 0) {
    for (const area of DEFAULT_AREAS) {
      await prisma.floorArea.create({
        data: {
          id: area.id,
          name: area.name,
          subtitle: area.subtitle,
          iconKey: area.iconKey || null,
          boundsJson: area.bounds as unknown as object,
        },
      });
    }
  }

  const existingTableCount = await prisma.restaurantTable.count();
  if (existingTableCount === 0) {
    for (const tbl of DEFAULT_TABLES) {
      await prisma.restaurantTable.create({
        data: {
          id: tbl.id,
          tableNumber: tbl.tableNumber,
          areaName: tbl.area,
          seats: tbl.seats,
          status: tbl.status,
          locationNote: tbl.locationNote,
          photoUrl: tbl.photoUrl || null,
          waiterName: tbl.waiterName || null,
          x: tbl.x,
          y: tbl.y,
          qrToken: `qr_${tbl.id}_${crypto.randomBytes(6).toString('hex')}`,
        },
      });
    }
  }

  const existingRoomCount = await prisma.bnbRoom.count();
  if (existingRoomCount === 0) {
    for (const room of DEFAULT_BNB_ROOMS) {
      await prisma.bnbRoom.create({
        data: {
          id: room.id,
          roomNumber: room.roomNumber,
          name: room.name,
          ratePerNight: room.ratePerNight,
          capacity: room.capacity ?? null,
          beds: room.beds ?? null,
          photoUrl: room.photoUrl ?? null,
          status: room.status,
          nights: room.nights,
          folioChargesJson: room.folioCharges as unknown as object,
        },
      });
    }
  }

  console.log('[Seed] Completed successfully.');
}

main()
  .catch((err) => {
    console.error('[Seed] Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

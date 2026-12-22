import { FloorArea, FloorAreaConfig, RestaurantTable, TableBooking } from '../types/pos';

export const DEFAULT_AREAS: FloorAreaConfig[] = [
  {
    id: 'area_patio',
    name: 'Patio',
    subtitle: 'Open-air terrace & braai deck',
    iconKey: 'patio',
    bounds: { xMin: 66, xMax: 98, yMin: 52, yMax: 96 },
  },
  {
    id: 'area_coffee_bar',
    name: 'Coffee Bar',
    subtitle: 'Espresso, bakery & artisan counter',
    iconKey: 'coffee',
    bounds: { xMin: 2, xMax: 48, yMin: 4, yMax: 48 },
  },
  {
    id: 'area_bar',
    name: 'Bar',
    subtitle: 'Craft drinks & cocktail counter',
    iconKey: 'bar',
    bounds: { xMin: 2, xMax: 30, yMin: 52, yMax: 96 },
  },
  {
    id: 'area_conference_room',
    name: 'Conference Room',
    subtitle: 'Executive meetings & private dining',
    iconKey: 'conference',
    bounds: { xMin: 52, xMax: 98, yMin: 4, yMax: 48 },
  },
  {
    id: 'area_vip_booths',
    name: 'VIP Booths (2 booths)',
    subtitle: '2 Luxury private gold booths',
    iconKey: 'vip',
    bounds: { xMin: 33, xMax: 63, yMin: 52, yMax: 96 },
  },
];

// Compatibility alias
export const FLOOR_AREAS = DEFAULT_AREAS;

function boundsOverlap(
  a: FloorAreaConfig['bounds'],
  b: FloorAreaConfig['bounds'],
  gap = 1.5
): boolean {
  return !(
    a.xMax + gap <= b.xMin ||
    a.xMin >= b.xMax + gap ||
    a.yMax + gap <= b.yMin ||
    a.yMin >= b.yMax + gap
  );
}

/**
 * Finds a free non-overlapping area slot so newly added areas always appear as
 * separate areas rather than inside or overlapping another area.
 * Expands downward into clean rows (y >= 100) if existing floor space is full.
 */
export function findSeparateAreaSlot(
  existingAreas: FloorAreaConfig[]
): FloorAreaConfig['bounds'] {
  if (existingAreas.length === 0) {
    return { xMin: 2, xMax: 48, yMin: 4, yMax: 48 };
  }

  // First check standard 2-row grid candidates (if an earlier default area was deleted/moved)
  const primaryCandidates: FloorAreaConfig['bounds'][] = [
    { xMin: 2, xMax: 48, yMin: 4, yMax: 48 },
    { xMin: 52, xMax: 98, yMin: 4, yMax: 48 },
    { xMin: 2, xMax: 30, yMin: 52, yMax: 96 },
    { xMin: 33, xMax: 63, yMin: 52, yMax: 96 },
    { xMin: 66, xMax: 98, yMin: 52, yMax: 96 },
    { xMin: 2, xMax: 32, yMin: 4, yMax: 48 },
    { xMin: 34, xMax: 66, yMin: 4, yMax: 48 },
    { xMin: 68, xMax: 98, yMin: 4, yMax: 48 },
  ];
  for (const cand of primaryCandidates) {
    if (!existingAreas.some((a) => boundsOverlap(cand, a.bounds, 1.5))) {
      return cand;
    }
  }

  // Check clean 3-column rows starting below y=96 (or below the lowest existing row)
  const xCols: Array<[number, number]> = [
    [2, 32],
    [34, 64],
    [66, 98],
  ];
  for (let rowStart = 100; rowStart <= 440; rowStart += 48) {
    for (const [xMin, xMax] of xCols) {
      const cand = { xMin, xMax, yMin: rowStart, yMax: rowStart + 44 };
      if (!existingAreas.some((a) => boundsOverlap(cand, a.bounds, 1.5))) {
        return cand;
      }
    }
  }

  const maxY = Math.max(96, ...existingAreas.map((a) => a.bounds.yMax));
  const nextTop = Math.min(440, Math.round(maxY) + 4);
  return { xMin: 2, xMax: 32, yMin: nextTop, yMax: nextTop + 44 };
}

export function resolveAreaFromCoordinates(
  x: number,
  y: number,
  areasList: FloorAreaConfig[] = DEFAULT_AREAS
): FloorArea {
  for (const a of areasList) {
    if (x >= a.bounds.xMin && x <= a.bounds.xMax && y >= a.bounds.yMin && y <= a.bounds.yMax) {
      return a.name;
    }
  }
  // Fall back to nearest area center if dropped slightly outside border
  let nearestName = areasList[0]?.name ?? 'Patio';
  let bestDist = Number.POSITIVE_INFINITY;
  for (const a of areasList) {
    const cx = (a.bounds.xMin + a.bounds.xMax) / 2;
    const cy = (a.bounds.yMin + a.bounds.yMax) / 2;
    const dist = Math.hypot(x - cx, y - cy);
    if (dist < bestDist) {
      bestDist = dist;
      nearestName = a.name;
    }
  }
  return nearestName;
}

export function findOpenSpotInArea(
  areaName: string,
  existingTables: RestaurantTable[],
  areasList: FloorAreaConfig[] = DEFAULT_AREAS
): { x: number; y: number } {
  const clean = areaName.trim().toLowerCase();
  const areaMeta =
    areasList.find(
      (a) => a.name.toLowerCase() === clean || a.id.toLowerCase() === clean || a.name.toLowerCase().includes(clean)
    ) ?? areasList[0];

  const { xMin, xMax, yMin, yMax } = areaMeta.bounds;
  const inArea = existingTables.filter(
    (t) => t.area.trim().toLowerCase() === areaMeta.name.trim().toLowerCase()
  );

  const cols = 3;
  const rows = 3;
  const padX = Math.max(3, (xMax - xMin) * 0.16);
  const padTop = Math.max(7, (yMax - yMin) * 0.24);
  const padBot = Math.max(4, (yMax - yMin) * 0.16);

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cx = xMin + padX + ((xMax - xMin - padX * 2) * (cols > 1 ? c / (cols - 1) : 0.5));
      const cy =
        yMin + padTop + ((yMax - yMin - padTop - padBot) * (rows > 1 ? r / (rows - 1) : 0.5));
      const occupied = inArea.some(
        (t) => Math.abs(t.x - cx) < 6.5 && Math.abs(t.y - cy) < 7.5
      );
      if (!occupied) {
        return { x: Number(cx.toFixed(1)), y: Number(cy.toFixed(1)) };
      }
    }
  }

  // Fallback jittered spot inside bounds
  const idx = inArea.length;
  const fallbackX = xMin + padX + ((idx * 11) % Math.max(6, xMax - xMin - padX * 2));
  const fallbackY =
    yMin + padTop + ((idx * 13) % Math.max(6, yMax - yMin - padTop - padBot));
  return {
    x: Number(fallbackX.toFixed(1)),
    y: Number(fallbackY.toFixed(1)),
  };
}

export const DEFAULT_TABLES: RestaurantTable[] = [
  // 1. Patio (3 tables)
  {
    id: 'table_p1',
    tableNumber: 'P1',
    area: 'Patio',
    seats: 4,
    status: 'Available',
    locationNote: 'pergola terrace table',
    x: 75,
    y: 68,
  },
  {
    id: 'table_p2',
    tableNumber: 'P2',
    area: 'Patio',
    seats: 4,
    status: 'Available',
    locationNote: 'open-air deck',
    x: 91,
    y: 68,
  },
  {
    id: 'table_p3',
    tableNumber: 'P3',
    area: 'Patio',
    seats: 6,
    status: 'Available',
    locationNote: 'garden terrace family table',
    x: 83,
    y: 84,
  },

  // 2. Coffee Bar (3 tables)
  {
    id: 'table_c1',
    tableNumber: 'C1',
    area: 'Coffee Bar',
    seats: 2,
    status: 'Available',
    locationNote: 'window espresso nook',
    x: 14,
    y: 20,
  },
  {
    id: 'table_c2',
    tableNumber: 'C2',
    area: 'Coffee Bar',
    seats: 4,
    status: 'Available',
    locationNote: 'bakery lounge table',
    x: 34,
    y: 20,
  },
  {
    id: 'table_c3',
    tableNumber: 'C3',
    area: 'Coffee Bar',
    seats: 2,
    status: 'Available',
    locationNote: 'artisan coffee table',
    x: 24,
    y: 36,
  },

  // 3. Bar (2 tables)
  {
    id: 'table_b1',
    tableNumber: 'B1',
    area: 'Bar',
    seats: 4,
    status: 'Available',
    locationNote: 'craft beer counter table',
    x: 16,
    y: 68,
  },
  {
    id: 'table_b2',
    tableNumber: 'B2',
    area: 'Bar',
    seats: 4,
    status: 'Available',
    locationNote: 'cocktail bar stools',
    x: 16,
    y: 84,
  },

  // 4. Conference Room (2 tables)
  {
    id: 'table_conf1',
    tableNumber: 'CONF 1',
    area: 'Conference Room',
    seats: 12,
    status: 'Available',
    locationNote: 'executive boardroom table',
    x: 70,
    y: 24,
  },
  {
    id: 'table_conf2',
    tableNumber: 'CONF 2',
    area: 'Conference Room',
    seats: 8,
    status: 'Available',
    locationNote: 'private conference group',
    x: 86,
    y: 34,
  },

  // 5. VIP Booths (2 booths)
  {
    id: 'table_booth1',
    tableNumber: 'Booth 1',
    area: 'VIP Booths (2 booths)',
    seats: 6,
    status: 'Available',
    locationNote: 'luxury private VIP booth 1',
    x: 42,
    y: 74,
  },
  {
    id: 'table_booth2',
    tableNumber: 'Booth 2',
    area: 'VIP Booths (2 booths)',
    seats: 6,
    status: 'Available',
    locationNote: 'luxury private VIP booth 2',
    x: 54,
    y: 74,
  },
];

export const DEFAULT_BOOKINGS: TableBooking[] = [];

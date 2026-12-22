# Security Specification — NPS SUMMERBREEZE POS

## 1. Data Invariants
1. A Workspace document `/workspaces/{userId}` can only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId` (or a verified admin).
2. A MenuItem or Order subcollection document under `/workspaces/{userId}` requires the parent workspace to exist (`exists(...)`) and match `ownerId == request.auth.uid` on both the parent workspace and the child document.
3. All `createdAt` and `updatedAt` timestamps must equal `request.time`; `ownerId` and `createdAt` are immutable after creation.
4. Order `items` arrays are strictly bounded (`1 <= items.size() <= 40`) and validated for element type (`items[0] is map`).
5. Once an Order reaches terminal status (`Completed` or `Voided`), status transitions by non-admin users are blocked.
6. Suppliers, Ingredients, Recipes, and Goods Received Vouchers (GRVs) under `/workspaces/{userId}/...` are strictly tenant-isolated to the verified workspace owner, enforce numeric bounds (`stockQty >= 0`, `costPerUnit >= 0`), and bound recipe/GRV item arrays (`1 <= items.size() <= 30`).
7. GRV documents are immutable audit vouchers after creation (`allow update: if false; allow delete: if false;`).
8. Floor plan tables (`/workspaces/{userId}/tables/{tableId}`) and customer bookings (`/workspaces/{userId}/bookings/{bookingId}`) are strictly tenant-isolated to the verified workspace owner, enforce coordinate bounds (`0 <= x,y <= 100`), seat bounds (`1 <= seats,partySize <= 24`), and valid enum statuses.

## 2. Dirty Dozen Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read/write to `/workspaces/uid1/orders/ord1`.
2. Unverified email (`email_verified: false`) attempting write to `/workspaces/uid1`.
3. Cross-tenant read/list of `/workspaces/otherUid/orders`.
4. Shadow field injection: creating an Order with extra key `isAdminOverride: true`.
5. Identity spoofing: creating an Order under `/workspaces/uid1/orders/ord1` with `ownerId: "uid2"`.
6. Orphaned subcollection write: creating `/workspaces/uid1/orders/ord1` before parent `/workspaces/uid1` exists.
7. Path ID poisoning: creating `/workspaces/uid1/orders/bad$id_with_spaces`.
8. Type poisoning: updating MenuItem `price` to a string `"9.99"`.
9. Unbounded array DoS: creating an Order with `items` containing 45 elements (`> 40`).
10. Client-forged timestamp: creating an Order with `createdAt` in the past instead of `request.time`.
11. Immutable field mutation: updating Order `ownerId` or `createdAt` after creation.
12. Terminal state shortcut: non-admin updating an Order whose status is already `Completed` back to `Preparing`.

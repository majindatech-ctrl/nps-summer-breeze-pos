# NPS SUMMERBREEZE POS — Windows 10/11 Local Server Guide

This guide sets up **one central Windows 10 Home or Windows 10 Pro computer** as the restaurant's local POS server and PostgreSQL database, with all tills, waiter phones/tablets, kitchen/bar displays, and customer QR menus connecting over local Wi-Fi or Ethernet (even without internet).

> **Google AI Studio Users:** You do **not** need to enter `DATABASE_URL`, `BACKUP_DIR`, `PG_DUMP_PATH`, or `ADMIN_BOOTSTRAP_PIN` inside Google AI Studio. In AI Studio preview, the app runs automatically in **AI Studio Preview Mode** using browser IndexedDB. All Windows secrets are generated locally on your restaurant's Windows computer by the setup wizard below and remain strictly inside your local `.env` (git-ignored).

## 1. Prerequisites on the Central Windows Computer
1. **Node.js 20 LTS** (`https://nodejs.org/`)
2. **PostgreSQL 15, 16, or 17 for Windows** (`https://www.postgresql.org/download/windows/`)
   - Keep the default port `5432` and note the `postgres` superuser password chosen during setup.

## 2. Automated Windows Setup Wizard (`install.bat`)
1. Copy the project folder to the central Windows computer (for example `C:\NPS\Summerbreeze-POS`).
2. Right-click **`scripts\windows\install.bat`** and select **Run as administrator**.
3. The Windows Setup Wizard (`scripts\windows\setup-wizard.mjs`) will automatically:
   - **Detect `pg_dump.exe` & `psql.exe`** in `C:\Program Files\PostgreSQL\*\bin` and `PATH` (or ask you for a manual path if installed in a custom directory).
   - **Configure `BACKUP_DIR`** (default: `C:\NPS\Backups`, or any local/external drive such as `D:\NPS\Backups`) and verify write access.
   - **Create the PostgreSQL role & database (`nps_summerbreeze`)** and generate `DATABASE_URL` cleanly with a URL-encoded password.
   - **Securely request `ADMIN_BOOTSTRAP_PIN`** (masked console prompt, validated, hashed with `scrypt` into PostgreSQL — never hardcoded or stored in plaintext on disk).
   - **Generate your local `.env`** with a random `SESSION_SECRET` and `NODE_ENV=production`.
   - **Deploy Prisma migrations, seed starter data, and build the PWA.**
   - **Open TCP port `3000` in Windows Firewall** (`configure-firewall.bat`) and register the **`NPSSummerbreezePOS`** auto-start Scheduled Task (Home & Pro compatible).

### Reconfiguring or Validating Later
- Reconfigure `.env` paths anytime without reinstalling:
  ```bat
  scripts\windows\configure-server.bat
  ```
- Validate your `.env`, `DATABASE_URL`, `BACKUP_DIR`, and `PG_DUMP_PATH`:
  ```bat
  npm run windows:check
  ```

## 3. Connecting Tills, Waiter Phones & Kitchen/Bar Screens
1. Reserve a static local IP for the Windows server in your router.
2. Open Chrome/Edge/Safari on any device on the restaurant Wi-Fi and open `http://<WINDOWS_SERVER_IP>:3000`:
   - **Tills / Waiter Phones / Tablets**: Tap **Install App** to install as a fullscreen PWA.
   - **Kitchen / Bar / Customer Displays**: Open `http://<WINDOWS_SERVER_IP>:3000/display/customer1` or log in on a display device.
   - **Customer QR Menu**: Point table QR codes to `http://<WINDOWS_SERVER_IP>:3000/?qr=table&table=T1`.

## 4. Backups, External Drives & Restore
- **Automatic Daily Server Backups**: Configured in **Developer Console → 3. Devices / Network → Central Windows Local Server & PostgreSQL Backups** (defaults to `C:\NPS\Backups`).
- **Manual / External Drive Windows Backup**:
  ```bat
  scripts\windows\backup-database.bat D:\NPS\Backups
  ```
- **Restore from Backup**:
  ```bat
  scripts\windows\restore-database.bat C:\NPS\Backups\nps_summerbreeze_20261222-030000.dump
  ```
  `restore-database.bat` verifies the `.sha256` checksum and creates a pre-restore safety backup before restoring.

## 5. Migrating Existing Firebase / IndexedDB Data to PostgreSQL
1. Start the Windows server (`scripts\windows\start-server.bat`).
2. Sign in on Staff PIN Login with your Admin credentials, then open **Developer Console** (5 taps on the MAJINDA TECH logo).
3. Go to **3. Devices / Network** and click **Migrate Local / Firebase Data to PostgreSQL**.

import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tryResolveOptionalAuth } from './server/auth';
import { startBackupScheduler, stopBackupScheduler } from './server/backup';
import { validateServerConfiguration } from './server/config';
import { checkPostgresConnection, closeDatabase, getDatabaseStatus, handlePrismaError } from './server/db';
import { createOperationsApiRouter } from './server/routes/operationsApi';
import { createPosApiRouter } from './server/routes/posApi';
import { attachSocketServer } from './server/socket';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

interface SseClient {
  id: number;
  res: Response;
}

interface StoredInteraction {
  id: string;
  type: 'tip_payment' | 'feedback';
  displaySlug: string;
  tipPercent?: number;
  paymentChoice?: 'Card' | 'Cash';
  feedback?: {
    orderId: string;
    orderNumber: string;
    tableOrCustomer: string;
    staffId?: string;
    staffName: string;
    staffRole?: string;
    serviceRating: number;
    foodRating: number;
    comment: string;
  };
  createdAtIso: string;
}

interface ServerPaymentRecord {
  reference: string;
  bookingId: string;
  expectedAmount: number;
  currency: string;
  customerName: string;
  customerEmail?: string;
  status: 'initiated' | 'pending' | 'verified_paid' | 'failed' | 'expired';
  provider: 'payfast';
  providerPaymentId?: string;
  amountGross?: number;
  verifiedAtIso?: string;
  createdAtIso: string;
  updatedAtIso: string;
  itnEvents: Array<{
    receivedAtIso: string;
    paymentStatus: string;
    pfPaymentId?: string;
    amountGross?: number;
    verified: boolean;
    reason?: string;
  }>;
}

let latestDisplayBundle: Record<string, unknown> | null = null;
let bundleRevision = 0;
let sseClients: SseClient[] = [];
let nextClientId = 1;
const recentInteractions: StoredInteraction[] = [];
const serverPayments = new Map<string, ServerPaymentRecord>();
const processedItnIds = new Set<string>();

function getPayFastEnv() {
  const merchantId = (process.env.PAYFAST_MERCHANT_ID || '').trim();
  const merchantKey = (process.env.PAYFAST_MERCHANT_KEY || '').trim();
  const passphrase = (process.env.PAYFAST_PASSPHRASE || '').trim();
  const sandbox = (process.env.PAYFAST_SANDBOX || 'true').trim().toLowerCase() !== 'false';
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const returnUrl = (process.env.PAYFAST_RETURN_URL || (appUrl ? `${appUrl}/?view=tables&payment=returned` : '')).trim();
  const cancelUrl = (process.env.PAYFAST_CANCEL_URL || (appUrl ? `${appUrl}/?view=tables&payment=cancelled` : '')).trim();
  const notifyUrl = (process.env.PAYFAST_NOTIFY_URL || (appUrl ? `${appUrl}/api/reservations/payfast/itn` : '')).trim();
  const configured = Boolean(merchantId && merchantKey);
  const processUrl = sandbox
    ? 'https://sandbox.payfast.co.za/eng/process'
    : 'https://www.payfast.co.za/eng/process';
  return { merchantId, merchantKey, passphrase, sandbox, returnUrl, cancelUrl, notifyUrl, configured, processUrl };
}

function encodePayFastValue(value: string): string {
  return encodeURIComponent(value.trim()).replace(/%20/g, '+');
}

function buildPayFastSignature(params: Record<string, string>, passphrase: string): string {
  const entries = Object.entries(params).filter(
    ([key, val]) => key !== 'signature' && val !== undefined && val !== ''
  );
  let queryString = entries
    .map(([key, val]) => `${key}=${encodePayFastValue(val)}`)
    .join('&');
  if (passphrase) {
    queryString += `&passphrase=${encodePayFastValue(passphrase)}`;
  }
  return crypto.createHash('md5').update(queryString).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (cleanA.length !== cleanB.length || cleanA.length === 0) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(cleanA, 'utf8'), Buffer.from(cleanB, 'utf8'));
  } catch {
    return false;
  }
}

const VALID_PAYMENT_REF_RE = /^[A-Za-z0-9_-]{3,64}$/;
const VALID_BOOKING_ID_RE = /^[A-Za-z0-9_-]{3,128}$/;

function isValidPaymentReference(ref: string): boolean {
  return VALID_PAYMENT_REF_RE.test(ref);
}

function broadcastSse(eventName: string, payload: unknown): void {
  const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  sseClients = sseClients.filter((client) => {
    try {
      client.res.write(serialized);
      return true;
    } catch {
      return false;
    }
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '6mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  const httpServer = http.createServer(app);
  attachSocketServer(httpServer);

  const startupConfig = validateServerConfiguration({ forceRefresh: true });
  console.log(`[Config] Environment: ${startupConfig.environmentLabel}`);
  for (const issue of startupConfig.issues) {
    console.warn(`[Config] Issue: ${issue}`);
  }
  for (const warning of startupConfig.warnings) {
    console.log(`[Config] Note: ${warning}`);
  }

  const dbConnected = await checkPostgresConnection();
  console.log(
    dbConnected
      ? '[DB] Connected to PostgreSQL central database.'
      : startupConfig.runtimeMode === 'ai_studio_preview'
        ? '[DB] Google AI Studio Preview Mode active (IndexedDB offline-first; Windows PostgreSQL not needed here).'
        : '[DB] PostgreSQL not connected yet (running in local offline-compatible mode until configured).'
  );
  if (dbConnected) {
    startBackupScheduler();
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      revision: bundleRevision,
      connectedDisplays: sseClients.length,
      databaseConnected: dbConnected,
    });
  });

  app.use('/api/v1', createPosApiRouter(PORT));
  app.use('/api/v1', createOperationsApiRouter());

  /* ---------------- Reservation Payment & Notification APIs ---------------- */

  app.get('/api/reservations/payment-config', (_req: Request, res: Response) => {
    const pf = getPayFastEnv();
    res.json({
      payfastConfigured: pf.configured,
      payfastSandbox: pf.sandbox,
      hasPassphrase: Boolean(pf.passphrase),
      emailConfigured: Boolean((process.env.EMAIL_WEBHOOK_URL || '').trim()),
      whatsappConfigured: Boolean((process.env.WHATSAPP_WEBHOOK_URL || '').trim()),
      currency: 'ZAR',
    });
  });

  app.post('/api/reservations/payfast/checkout', (req: Request, res: Response) => {
    const body = req.body as Partial<{
      reference: string;
      bookingId: string;
      amount: number;
      customerName: string;
      customerEmail: string;
      itemName: string;
    }>;

    const reference = String(body?.reference || '').trim().slice(0, 64);
    const bookingId = String(body?.bookingId || '').trim().slice(0, 128);
    const customerName = String(body?.customerName || 'Guest').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
    const customerEmail = String(body?.customerEmail || '').trim().slice(0, 120);
    const amountNum = Number(body?.amount);

    if (
      !isValidPaymentReference(reference) ||
      !VALID_BOOKING_ID_RE.test(bookingId) ||
      !Number.isFinite(amountNum) ||
      amountNum <= 0 ||
      amountNum > 50000
    ) {
      res.status(400).json({ ok: false, error: 'Invalid reservation payment request.' });
      return;
    }

    const pf = getPayFastEnv();
    const nowIso = new Date().toISOString();

    // Prevent overwriting an already verified payment
    const existing = serverPayments.get(reference);
    if (existing && existing.status === 'verified_paid') {
      res.json({
        ok: true,
        alreadyPaid: true,
        status: 'verified_paid',
        reference,
        providerPaymentId: existing.providerPaymentId,
      });
      return;
    }

    serverPayments.set(reference, {
      reference,
      bookingId,
      expectedAmount: Number(amountNum.toFixed(2)),
      currency: 'ZAR',
      customerName,
      customerEmail: customerEmail || undefined,
      status: 'pending',
      provider: 'payfast',
      createdAtIso: existing?.createdAtIso || nowIso,
      updatedAtIso: nowIso,
      itnEvents: existing?.itnEvents || [],
    });

    if (!pf.configured) {
      res.status(200).json({
        ok: false,
        configured: false,
        status: 'pending',
        reference,
        message:
          'Online PayFast merchant credentials are not configured yet on the server. Your reservation hold stays pending until staff or PayFast verifies payment.',
      });
      return;
    }

    const nameParts = customerName.split(/\s+/);
    const firstName = (nameParts[0] || 'Guest').slice(0, 50);
    const lastName = (nameParts.slice(1).join(' ') || 'Customer').slice(0, 50);
    const itemName = String(body?.itemName || `Table Reservation Deposit ${reference}`).slice(0, 100);

    const fields: Record<string, string> = {
      merchant_id: pf.merchantId,
      merchant_key: pf.merchantKey,
      ...(pf.returnUrl ? { return_url: pf.returnUrl } : {}),
      ...(pf.cancelUrl ? { cancel_url: pf.cancelUrl } : {}),
      ...(pf.notifyUrl ? { notify_url: pf.notifyUrl } : {}),
      name_first: firstName,
      name_last: lastName,
      ...(customerEmail ? { email_address: customerEmail } : {}),
      m_payment_id: reference,
      amount: amountNum.toFixed(2),
      item_name: itemName,
      custom_str1: bookingId,
    };
    const signature = buildPayFastSignature(fields, pf.passphrase);

    res.json({
      ok: true,
      configured: true,
      sandbox: pf.sandbox,
      processUrl: pf.processUrl,
      reference,
      status: 'pending',
      fields: {
        ...fields,
        signature,
      },
    });
  });

  app.post('/api/reservations/payfast/itn', (req: Request, res: Response) => {
    const pf = getPayFastEnv();
    if (!pf.configured) {
      res.status(503).send('PayFast not configured');
      return;
    }

    const rawBody = (req.body || {}) as Record<string, unknown>;
    const params: Record<string, string> = {};
    Object.entries(rawBody).forEach(([k, v]) => {
      if (typeof v === 'string' || typeof v === 'number') {
        params[k] = String(v);
      }
    });

    const reference = (params.m_payment_id || '').trim();
    const pfPaymentId = (params.pf_payment_id || '').trim();
    const paymentStatus = (params.payment_status || '').trim().toUpperCase();
    const amountGross = Number(params.amount_gross || 0);
    const receivedSig = (params.signature || '').trim();

    if (!isValidPaymentReference(reference) || !/^[a-fA-F0-9]{32}$/.test(receivedSig)) {
      console.warn('[PayFast ITN] Rejected malformed reference or signature.');
      res.status(400).send('Invalid payment reference or signature');
      return;
    }

    const record = serverPayments.get(reference);
    if (!record) {
      console.warn(`[PayFast ITN] Rejected unknown reference: ${reference}`);
      res.status(404).send('Unknown payment reference');
      return;
    }

    const expectedSig = buildPayFastSignature(params, pf.passphrase);
    const sigValid = safeEqualHex(receivedSig, expectedSig);
    const merchantMatch = params.merchant_id === pf.merchantId;
    const amountMatches =
      Number.isFinite(amountGross) &&
      amountGross > 0 &&
      Math.abs(amountGross - record.expectedAmount) <= 0.01;

    const nowIso = new Date().toISOString();
    if (!sigValid || !merchantMatch) {
      record.itnEvents.push({
        receivedAtIso: nowIso,
        paymentStatus,
        pfPaymentId,
        amountGross,
        verified: false,
        reason: !sigValid ? 'Invalid signature' : 'Merchant ID mismatch',
      });
      record.updatedAtIso = nowIso;
      console.warn(`[PayFast ITN] Rejected ${!sigValid ? 'invalid signature' : 'merchant mismatch'} for ${reference}.`);
      res.status(403).send('Signature or merchant mismatch');
      return;
    }

    if (!amountMatches) {
      record.itnEvents.push({
        receivedAtIso: nowIso,
        paymentStatus,
        pfPaymentId,
        amountGross,
        verified: false,
        reason: `Amount mismatch: expected ${record.expectedAmount.toFixed(2)}, got ${amountGross.toFixed(2)}`,
      });
      if (record.status !== 'verified_paid') {
        record.status = 'failed';
      }
      record.updatedAtIso = nowIso;
      console.warn(`[PayFast ITN] Rejected amount mismatch for ${reference}.`);
      res.status(400).send('Amount mismatch');
      return;
    }

    // Idempotency guard: prevent duplicate processing of an already verified ITN
    const itnKey = `${pfPaymentId || reference}:${paymentStatus}`;
    if (processedItnIds.has(itnKey) && record.status === 'verified_paid') {
      console.warn(`[PayFast ITN] Ignored duplicate verified ITN for ${reference} (${pfPaymentId || 'no-pf-id'}).`);
      record.itnEvents.push({
        receivedAtIso: nowIso,
        paymentStatus,
        pfPaymentId,
        amountGross,
        verified: true,
        reason: 'Duplicate ITN ignored (idempotent)',
      });
      record.updatedAtIso = nowIso;
      res.status(200).send('OK');
      return;
    }

    if (paymentStatus === 'COMPLETE') {
      processedItnIds.add(itnKey);
      record.status = 'verified_paid';
      record.providerPaymentId = pfPaymentId || record.providerPaymentId;
      record.amountGross = amountGross;
      record.verifiedAtIso = nowIso;
      record.updatedAtIso = nowIso;
      record.itnEvents.push({
        receivedAtIso: nowIso,
        paymentStatus,
        pfPaymentId,
        amountGross,
        verified: true,
      });
      broadcastSse('reservation_payment_verified', {
        reference,
        bookingId: record.bookingId,
        providerPaymentId: record.providerPaymentId,
        amountGross,
        verifiedAtIso: nowIso,
      });
      res.status(200).send('OK');
      return;
    }

    if (paymentStatus === 'CANCELLED' || paymentStatus === 'FAILED') {
      record.status = 'failed';
      record.updatedAtIso = nowIso;
      record.itnEvents.push({
        receivedAtIso: nowIso,
        paymentStatus,
        pfPaymentId,
        amountGross,
        verified: true,
      });
    }

    res.status(200).send('OK');
  });

  app.get('/api/reservations/payfast/status/:reference', (req: Request, res: Response) => {
    const reference = String(req.params.reference || '').trim();
    if (!isValidPaymentReference(reference)) {
      res.status(400).json({ ok: false, error: 'Invalid payment reference format.' });
      return;
    }
    const record = serverPayments.get(reference);
    if (!record) {
      res.status(404).json({ ok: false, error: 'Payment reference not found on server.' });
      return;
    }
    res.json({
      ok: true,
      reference: record.reference,
      bookingId: record.bookingId,
      status: record.status,
      verifiedServerSide: record.status === 'verified_paid',
      providerPaymentId: record.providerPaymentId,
      expectedAmount: record.expectedAmount,
      amountGross: record.amountGross,
      currency: record.currency,
      verifiedAtIso: record.verifiedAtIso,
      updatedAtIso: record.updatedAtIso,
    });
  });

  app.post('/api/reservations/notify', async (req: Request, res: Response) => {
    const body = req.body as Partial<{
      channel: 'email' | 'whatsapp';
      recipient: string;
      event: string;
      referenceCode: string;
      message: string;
    }>;

    const channel = body?.channel;
    const recipient = String(body?.recipient || '').trim().slice(0, 120);
    const message = String(body?.message || '').trim().slice(0, 1200);
    if ((channel !== 'email' && channel !== 'whatsapp') || !recipient || !message) {
      res.status(400).json({ sent: false, status: 'failed', reason: 'Invalid notification payload.' });
      return;
    }

    const webhookUrl =
      channel === 'email'
        ? (process.env.EMAIL_WEBHOOK_URL || '').trim()
        : (process.env.WHATSAPP_WEBHOOK_URL || '').trim();
    const authToken =
      channel === 'email'
        ? (process.env.EMAIL_WEBHOOK_AUTH_TOKEN || '').trim()
        : (process.env.WHATSAPP_WEBHOOK_AUTH_TOKEN || '').trim();

    if (!webhookUrl) {
      res.status(200).json({
        sent: false,
        status: 'not_configured',
        reason: `${channel === 'email' ? 'Email' : 'WhatsApp'} delivery service is not configured yet.`,
      });
      return;
    }

    try {
      const parsedUrl = new URL(webhookUrl);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        res.status(400).json({ sent: false, status: 'failed', reason: 'Invalid webhook protocol.' });
        return;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      let resp: globalThis.Response;
      try {
        resp = await fetch(webhookUrl, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({
            channel,
            recipient,
            event: String(body?.event || 'confirmation').slice(0, 40),
            referenceCode: String(body?.referenceCode || '').slice(0, 40),
            message,
          }),
        });
      } finally {
        clearTimeout(timeoutId);
      }
      if (!resp.ok) {
        res.status(200).json({
          sent: false,
          status: 'failed',
          reason: `Provider returned HTTP ${resp.status}`,
        });
        return;
      }
      res.json({ sent: true, status: 'sent' });
    } catch (err) {
      res.status(200).json({
        sent: false,
        status: 'failed',
        reason: err instanceof Error ? err.message : 'Notification dispatch failed.',
      });
    }
  });

  app.get('/api/displays/state', (_req: Request, res: Response) => {
    res.json({
      revision: bundleRevision,
      bundle: latestDisplayBundle,
    });
  });

  app.post('/api/displays/state', async (req: Request, res: Response) => {
    if (getDatabaseStatus().connected) {
      const authCtx = await tryResolveOptionalAuth(req);
      if (!authCtx) {
        res.status(401).json({ ok: false, error: 'Staff authentication required to update displays.' });
        return;
      }
    }
    const incoming = req.body;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      res.status(400).json({ error: 'Invalid display payload' });
      return;
    }
    bundleRevision += 1;
    latestDisplayBundle = {
      ...(incoming as Record<string, unknown>),
      version: bundleRevision,
      serverSyncedAtIso: new Date().toISOString(),
    };
    broadcastSse('display_sync', {
      revision: bundleRevision,
      bundle: latestDisplayBundle,
    });
    res.json({ ok: true, revision: bundleRevision });
  });

  app.get('/api/displays/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const clientId = nextClientId++;
    sseClients.push({ id: clientId, res });

    if (latestDisplayBundle) {
      res.write(
        `event: display_sync\ndata: ${JSON.stringify({
          revision: bundleRevision,
          bundle: latestDisplayBundle,
        })}\n\n`
      );
    } else {
      res.write(`event: connected\ndata: ${JSON.stringify({ revision: bundleRevision })}\n\n`);
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(`event: ping\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      } catch {
        clearInterval(heartbeat);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients = sseClients.filter((c) => c.id !== clientId);
    });
  });

  app.post('/api/displays/customer-interaction', (req: Request, res: Response) => {
    const body = req.body as Partial<StoredInteraction> | undefined;
    if (!body || (body.type !== 'tip_payment' && body.type !== 'feedback')) {
      res.status(400).json({ error: 'Invalid customer display interaction' });
      return;
    }
    const item: StoredInteraction = {
      id: `ci_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: body.type,
      displaySlug: String(body.displaySlug || 'customer1').slice(0, 64),
      tipPercent: typeof body.tipPercent === 'number' ? body.tipPercent : undefined,
      paymentChoice:
        body.paymentChoice === 'Card' || body.paymentChoice === 'Cash'
          ? body.paymentChoice
          : undefined,
      feedback: body.feedback,
      createdAtIso: new Date().toISOString(),
    };
    recentInteractions.unshift(item);
    if (recentInteractions.length > 50) recentInteractions.length = 50;
    broadcastSse('customer_interaction', item);
    res.json({ ok: true, interaction: item });
  });

  app.get('/api/displays/customer-interaction', (_req: Request, res: Response) => {
    res.json({ interactions: recentInteractions });
  });

  if (!isProduction) {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      startupConfig.runtimeMode === 'ai_studio_preview';
    if (disableHmr) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: disableHmr ? false : undefined,
        hmr: disableHmr ? false : { server: httpServer, path: '/__vite_hmr' },
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });

    if (disableHmr) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript');
        res.send(`
const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
class ErrorOverlay {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    handlePrismaError(err, res, 'Unexpected server error.');
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NPS SUMMERBREEZE POS listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    stopBackupScheduler();
    void closeDatabase().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void startServer();

import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { verifySessionToken } from './auth';

export type PosRealtimeChannel =
  | 'tills'
  | 'waiters'
  | 'kitchen'
  | 'bar'
  | 'displays'
  | 'inventory'
  | 'reservations'
  | 'admin';

let ioInstance: SocketIOServer | null = null;

export function attachSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    destroyUpgrade: false,
    cors: {
      origin: (origin, callback) => {
        // Local restaurant LAN terminals & localhost connect over Wi-Fi/Ethernet
        callback(null, origin || true);
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 20000,
    pingTimeout: 25000,
  });

  io.on('connection', (socket) => {
    const authToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : '';
    const verified = authToken ? verifySessionToken(authToken) : null;

    socket.on('subscribe', (payload: { channels?: string[]; qrOrderId?: string }) => {
      const requested = Array.isArray(payload?.channels) ? payload.channels : [];
      for (const ch of requested) {
        if (ch === 'displays') {
          void socket.join('displays');
        } else if (verified) {
          // Authenticated terminals may subscribe to POS channels
          void socket.join(ch);
        }
      }
      if (typeof payload?.qrOrderId === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(payload.qrOrderId)) {
        void socket.join(`qr_order:${payload.qrOrderId}`);
      }
    });

    socket.on('ping_terminal', () => {
      socket.emit('pong_terminal', { ts: Date.now() });
    });
  });

  ioInstance = io;
  return io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function broadcastPosEvent(
  eventName: string,
  payload: unknown,
  channels?: PosRealtimeChannel[]
): void {
  if (!ioInstance) return;
  if (!channels || channels.length === 0) {
    ioInstance.emit(eventName, payload);
    return;
  }
  for (const ch of channels) {
    ioInstance.to(ch).emit(eventName, payload);
  }
}

export function broadcastQrOrderUpdate(orderId: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`qr_order:${orderId}`).emit('qr_order:updated', payload);
}

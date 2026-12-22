import { io, Socket } from 'socket.io-client';
import { getCentralBearerToken } from './centralServerClient';

let socketInstance: Socket | null = null;

export function connectPosSocket(options?: {
  token?: string;
  channels?: string[];
  qrOrderId?: string;
  onConnect?: () => void;
  onDisconnect?: () => void;
}): Socket {
  if (socketInstance) {
    socketInstance.auth = { token: options?.token ?? (getCentralBearerToken() || '') };
    if (!socketInstance.connected) {
      socketInstance.connect();
    } else if (options?.channels || options?.qrOrderId) {
      socketInstance.emit('subscribe', {
        channels: options.channels || [],
        qrOrderId: options.qrOrderId,
      });
    }
    return socketInstance;
  }

  const socket = io(window.location.origin, {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1200,
    reconnectionDelayMax: 8000,
    auth: {
      token: options?.token ?? (getCentralBearerToken() || ''),
    },
  });

  socket.on('connect', () => {
    socket.emit('subscribe', {
      channels: options?.channels || [
        'tills',
        'waiters',
        'kitchen',
        'bar',
        'displays',
        'inventory',
        'reservations',
      ],
      qrOrderId: options?.qrOrderId,
    });
    options?.onConnect?.();
  });

  socket.on('disconnect', () => {
    options?.onDisconnect?.();
  });

  socketInstance = socket;
  return socket;
}

export function refreshSocketSubscriptions(
  channels: string[] = ['tills', 'waiters', 'kitchen', 'bar', 'displays', 'inventory', 'reservations'],
  qrOrderId?: string
): void {
  if (!socketInstance) return;
  socketInstance.auth = { token: getCentralBearerToken() || '' };
  if (socketInstance.connected) {
    socketInstance.emit('subscribe', { channels, qrOrderId });
  }
}

export function disconnectPosSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}

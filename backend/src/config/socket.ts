import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { ENV } from './env';

let io: SocketIOServer | null = null;

export function initSocket(httpServer: HttpServer): SocketIOServer {
  if (io) return io;

  io = new SocketIOServer(httpServer, {
    cors: {
      origin: (requestOrigin, callback) => {
        if (!requestOrigin) return callback(null, true);
        if (
          requestOrigin === ENV.CLIENT_URL ||
          requestOrigin.endsWith('.onrender.com') ||
          requestOrigin.includes('localhost') ||
          requestOrigin.includes('127.0.0.1') ||
          requestOrigin.startsWith('capacitor://') ||
          requestOrigin.startsWith('ionic://')
        ) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    },
    transports: ['websocket', 'polling'],
  });

  io.on('connection', (socket: Socket) => {
    const authUserId = socket.handshake.auth?.userId as string | undefined;
    if (authUserId && typeof authUserId === 'string') {
      socket.join(`user:${authUserId}`);
      socket.join('registered_users');
    }

    socket.on('register_user', (payload: { userId?: string }) => {
      if (payload?.userId && typeof payload.userId === 'string') {
        socket.join(`user:${payload.userId}`);
        socket.join('registered_users');
      }
    });

    socket.on('disconnect', () => {
      // Connection closed
    });
  });

  console.log('🔌 Socket.IO real-time notification engine initialized.');
  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}

export function emitToRegisteredUser(userId: string, event: string, payload: any) {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, payload);
}

export function broadcastToRegisteredUsers(event: string, payload: any) {
  if (!io) return;
  io.to('registered_users').emit(event, payload);
}

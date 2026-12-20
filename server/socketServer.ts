import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../shared/multiplayer';
import { RoomManager, RoomManagerOptions } from './roomStore';
import {
  SlidingWindowRateLimiter,
  addBotSchema,
  clientActionSchema,
  getClientIpFromHeaders,
  isOriginAllowed,
  quizAnswerSchema,
  removePlayerSchema,
  roomCreateArgsSchema,
  roomJoinSchema,
  roomSettingsPatchSchema,
} from './security';

export interface SocketRateLimitOptions {
  windowMs?: number;
  createMax?: number;
  joinMax?: number;
  actionWindowMs?: number;
  actionMax?: number;
}

export interface AttachSocketOptions extends Partial<Omit<RoomManagerOptions, 'hooks'>> {
  rateLimits?: SocketRateLimitOptions;
  allowedOriginEnv?: string;
}

export interface AttachedSocketServer {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  manager: RoomManager;
  close: () => Promise<void>;
}

export function attachSocketServer(
  httpServer: HttpServer,
  extraOptions?: AttachSocketOptions
): AttachedSocketServer {
  const { rateLimits, allowedOriginEnv, ...managerOptions } = extraOptions ?? {};
  const limiter = new SlidingWindowRateLimiter(managerOptions.now);

  const windowMs = rateLimits?.windowMs ?? 60_000;
  const createMax = rateLimits?.createMax ?? 5;
  const joinMax = rateLimits?.joinMax ?? 15;
  const actionWindowMs = rateLimits?.actionWindowMs ?? 10_000;
  const actionMax = rateLimits?.actionMax ?? 60;

  const checkOrigin = (origin: string | undefined, hostHeader: string | undefined) =>
    isOriginAllowed(origin, hostHeader, allowedOriginEnv ?? process.env.ALLOWED_ORIGIN);

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, callback) => {
        if (checkOrigin(origin, undefined)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed'));
        }
      },
      credentials: false,
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      const host =
        (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
        req.headers.host;
      if (checkOrigin(origin, host)) {
        callback(null, true);
      } else {
        callback('Origin not allowed', false);
      }
    },
    pingInterval: 20_000,
    pingTimeout: 25_000,
    maxHttpBufferSize: 32_768,
  });

  const manager = new RoomManager({
    ...managerOptions,
    hooks: {
      emitLobby: (code, lobby) => {
        io.to(code).emit('lobby:update', lobby);
      },
      emitPublicState: (code, state) => {
        io.to(code).emit('state:public', state);
      },
      emitPrivateState: (socketId, state) => {
        io.to(socketId).emit('state:private', state);
      },
      emitTurnNotify: (code, _targetSocketId, payload) => {
        io.to(code).emit('turn:notify', payload);
      },
      emitToast: (socketId, message) => {
        io.to(socketId).emit('error:toast', { message });
      },
      emitGameOver: (code, payload) => {
        io.to(code).emit('game:over', payload);
      },
      evictFromRoom: (socketId, code) => {
        io.sockets.sockets.get(socketId)?.leave(code);
      },
    },
  });

  manager.startCleanupLoop();

  io.on('connection', (socket) => {
    const clientIp = getClientIpFromHeaders(
      socket.handshake.headers as Record<string, string | string[] | undefined>,
      socket.handshake.address
    );

    const leaveAllRoomChannels = () => {
      for (const roomName of socket.rooms) {
        if (roomName !== socket.id) {
          socket.leave(roomName);
        }
      }
    };

    socket.on('room:create', (settings, ack) => {
      const rate = limiter.consume(`create:${clientIp}`, createMax, windowMs);
      if (!rate.allowed) {
        const message = `Zu viele neue Räume erstellt. Bitte warte ${rate.retryAfterSec} Sekunden.`;
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }

      const parsed = roomCreateArgsSchema.safeParse(settings);
      if (!parsed.success) {
        const message = 'Ungültige Raumeinstellungen.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }

      try {
        leaveAllRoomChannels();
        const created = manager.createRoom(socket.id, parsed.data ?? undefined);
        socket.join(created.code);
        ack?.({
          ok: true,
          code: created.code,
          sessionToken: created.sessionToken,
          lobby: created.lobby,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Raum konnte nicht erstellt werden.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
      }
    });

    socket.on('room:join', (payload, ack) => {
      const rate = limiter.consume(`join:${clientIp}`, joinMax, windowMs);
      if (!rate.allowed) {
        const message = `Zu viele Beitrittsversuche. Bitte warte ${rate.retryAfterSec} Sekunden.`;
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }

      const parsed = roomJoinSchema.safeParse(payload);
      if (!parsed.success) {
        const message = 'Ungültige Beitrittsdaten. Bitte prüfe Raumcode und Namen.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }

      const result = manager.joinRoom(socket.id, parsed.data);
      if (!result.ok) {
        socket.emit('error:toast', { message: result.error });
        ack?.({ ok: false, error: result.error });
        return;
      }
      leaveAllRoomChannels();
      socket.join(result.code);
      ack?.({
        ok: true,
        code: result.code,
        role: result.role,
        playerId: result.playerId,
        slotId: result.slotId,
        sessionToken: result.sessionToken,
        lobby: result.lobby,
        reconnected: result.reconnected,
      });
      manager.syncClientAfterJoin(socket.id, result.code);
    });

    socket.on('room:addBot', (payload, ack) => {
      const parsed = addBotSchema.safeParse(payload);
      if (!parsed.success) {
        const message = 'Ungültige Bot-Konfiguration.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }
      const res = manager.addBot(socket.id, parsed.data);
      if (!res.ok) {
        socket.emit('error:toast', { message: res.error });
      }
      ack?.(res);
    });

    socket.on('room:removePlayer', (payload, ack) => {
      const parsed = removePlayerSchema.safeParse(payload);
      if (!parsed.success) {
        const message = 'Ungültige Spieler-ID.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }
      const res = manager.removeMember(socket.id, parsed.data.slotId);
      if (!res.ok) {
        socket.emit('error:toast', { message: res.error });
      }
      ack?.(res);
    });

    socket.on('room:updateSettings', (payload, ack) => {
      const parsed = roomSettingsPatchSchema.safeParse(payload);
      if (!parsed.success) {
        const message = 'Ungültige Spieleinstellungen.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }
      const res = manager.updateSettings(socket.id, parsed.data);
      if (!res.ok) {
        socket.emit('error:toast', { message: res.error });
      }
      ack?.(res);
    });

    socket.on('room:startDemo', (ack) => {
      const res = manager.startDemo(socket.id);
      if (!res.ok) {
        socket.emit('error:toast', { message: res.error });
      }
      ack?.(res);
    });

    socket.on('game:start', (ack) => {
      const res = manager.startGame(socket.id);
      if (!res.ok) {
        socket.emit('error:toast', { message: res.error });
      }
      ack?.(res);
    });

    socket.on('game:restart', (ack) => {
      const res = manager.restartGame(socket.id);
      if (!res.ok) {
        socket.emit('error:toast', { message: res.error });
      }
      ack?.(res);
    });

    socket.on('action', (payload, ack) => {
      const rate = limiter.consume(`act:${socket.id}`, actionMax, actionWindowMs);
      if (!rate.allowed) {
        const message = 'Zu viele Aktionen in kurzer Zeit.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }
      const parsed = clientActionSchema.safeParse(payload);
      if (!parsed.success) {
        const message = 'Ungültiges Aktionsformat.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }
      const res = manager.handleClientAction(socket.id, payload);
      ack?.(res);
    });

    socket.on('quiz:answer', (payload, ack) => {
      const rate = limiter.consume(`quiz:${socket.id}`, actionMax, actionWindowMs);
      if (!rate.allowed) {
        const message = 'Zu viele Anfragen in kurzer Zeit.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }
      const parsed = quizAnswerSchema.safeParse(payload);
      if (!parsed.success) {
        const message = 'Ungültiges Quiz-Antwortformat.';
        socket.emit('error:toast', { message });
        ack?.({ ok: false, error: message });
        return;
      }
      const res = manager.submitQuizAnswer(socket.id, parsed.data);
      if (!res.ok) {
        socket.emit('error:toast', { message: res.error });
      }
      ack?.(res);
    });

    socket.on('room:leave', (ack) => {
      leaveAllRoomChannels();
      manager.leaveRoom(socket.id);
      ack?.({ ok: true });
    });

    socket.on('disconnect', () => {
      manager.handleDisconnect(socket.id);
    });
  });

  return {
    io,
    manager,
    close: async () => {
      manager.stopAll();
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
    },
  };
}

import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import http from 'node:http';
import { io as ioClient, Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { computeDistanceMap, createSeededRng } from '../../shared/engine';
import {
  buildPlayJoinUrl,
  normalizePublicBaseUrl,
  type BasicAck,
  type ClientToServerEvents,
  type GameOverPayload,
  type RoomCreateAck,
  type RoomJoinAck,
  type ServerStatePrivatePayload,
  type ServerStatePublicPayload,
  type ServerToClientEvents,
} from '../../shared/multiplayer';
import { createApiRouter } from '../adminRoutes';
import { createDataStore } from '../db';
import { seedDatabase } from '../db/seed';
import { RoomManager } from '../roomStore';
import {
  MAX_ROOMS,
  escapeHtml,
  isOriginAllowed,
  validatePlayerName,
} from '../security';
import { attachSocketServer } from '../socketServer';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(
  socket: TestSocket,
  event: keyof ServerToClientEvents,
  timeoutMs = 5000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const raw = socket as unknown as {
      on: (ev: string, fn: (data: T) => void) => void;
      off: (ev: string, fn: (data: T) => void) => void;
    };
    const timer = setTimeout(() => {
      raw.off(String(event), handler);
      reject(new Error(`Timeout waiting for "${String(event)}"`));
    }, timeoutMs);
    const handler = (payload: T) => {
      clearTimeout(timer);
      raw.off(String(event), handler);
      resolve(payload);
    };
    raw.on(String(event), handler);
  });
}

function connectClient(url: string, extraHeaders?: Record<string, string>): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const s: TestSocket = ioClient(url, {
      path: '/socket.io',
      transports: ['websocket'],
      reconnection: false,
      extraHeaders,
    });
    const timer = setTimeout(() => {
      s.disconnect();
      reject(new Error('Socket connect timeout'));
    }, 4000);
    s.on('connect', () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('Produktionshärtung, Sicherheit & 3-Tab-Multiplayer', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('validiert Spielernamen (max. 16 Zeichen, leer, Blockliste, Escaping/Sonderzeichen)', () => {
    expect(validatePlayerName('Anna-Lena').ok).toBe(true);
    expect(validatePlayerName('   ').ok).toBe(false);
    expect(validatePlayerName('').ok).toBe(false);
    expect(validatePlayerName('1234567890123456').ok).toBe(true); // exakt 16 Zeichen
    expect(validatePlayerName('12345678901234567').ok).toBe(false); // 17 Zeichen
    expect(validatePlayerName('<b>Anna</b>').ok).toBe(false);
    expect(validatePlayerName('Arschloch').ok).toBe(false);
    expect(validatePlayerName('admin').ok).toBe(false);
    expect(validatePlayerName('N4z1').ok).toBe(false);
    expect(escapeHtml('<script>"test\'&</script>')).toBe(
      '&lt;script&gt;&quot;test&#39;&amp;&lt;/script&gt;'
    );
  });

  it('erzwingt Maximalgrenze von 20 gleichzeitigen Räumen und gibt abgelaufene Räume frei', () => {
    let fakeNow = 5_000_000;
    const manager = new RoomManager({
      hooks: {
        emitLobby: () => {},
        emitPublicState: () => {},
        emitPrivateState: () => {},
        emitTurnNotify: () => {},
        emitToast: () => {},
        emitGameOver: () => {},
      },
      now: () => fakeNow,
      roomTtlMs: 30 * 60 * 1000,
    });
    cleanups.push(() => manager.stopAll());

    for (let i = 0; i < MAX_ROOMS; i++) {
      manager.createRoom(`host_${i}`);
    }
    expect(manager.getRoomCount()).toBe(20);
    expect(() => manager.createRoom('host_21')).toThrow(/20/);

    // Nach 31 Min. Inaktivität räumt createRoom automatisch ab und erlaubt neuen Raum
    fakeNow += 31 * 60 * 1000;
    const roomAfterTtl = manager.createRoom('host_fresh');
    expect(roomAfterTtl.code).toHaveLength(4);
    expect(manager.getRoomCount()).toBe(1);
  });

  it('prüft /health, helmet-Header, ALLOWED_ORIGIN CORS/Socket und Zod-Admin-Validierung', async () => {
    const store = createDataStore({ driver: 'memory' });
    cleanups.push(() => store.close());
    seedDatabase(store);

    const allowedEnv = 'https://spiel.example.de, https://beamer.example.de';
    expect(isOriginAllowed('https://spiel.example.de', undefined, allowedEnv)).toBe(true);
    expect(isOriginAllowed('https://evil.example.com', undefined, allowedEnv)).toBe(false);

    const app = express();
    app.disable('x-powered-by');
    app.use(helmet({ crossOriginEmbedderPolicy: false }));
    app.use(
      cors({
        origin: (origin, cb) =>
          isOriginAllowed(origin, undefined, allowedEnv)
            ? cb(null, true)
            : cb(new Error('Origin not allowed')),
        credentials: false,
      })
    );
    app.use(express.json({ limit: '64kb' }));
    app.get('/health', (_req, res) => {
      res.status(200).json({ ok: true, status: 'ok', dbDriver: store.driver });
    });
    app.use('/api', createApiRouter(store, { getAdminToken: () => 'prod-secret-token' }));
    app.use(
      (
        err: Error,
        _req: express.Request,
        res: express.Response,
        next: express.NextFunction
      ) => {
        if (err.message === 'Origin not allowed') {
          res.status(403).json({ error: 'Origin not allowed' });
          return;
        }
        next(err);
      }
    );

    const httpServer = http.createServer(app);
    const attached = attachSocketServer(httpServer, {
      dataStore: store,
      allowedOriginEnv: allowedEnv,
      rateLimits: { createMax: 2, joinMax: 4, windowMs: 60_000 },
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid port');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    cleanups.push(async () => {
      await attached.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    });

    // /health antwortet 200 mit Sicherheitsheadern
    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(healthRes.headers.get('x-powered-by')).toBeNull();
    const healthBody = (await healthRes.json()) as { ok: boolean; status: string };
    expect(healthBody.ok).toBe(true);

    // /api/config liefert konfigurierbare Basis-URL & buildPlayJoinUrl baut QR-Ziel sauber
    const prevPublicUrl = process.env.PUBLIC_URL;
    process.env.PUBLIC_URL = 'https://globetrotter.example.de/';
    const cfgRes = await fetch(`${baseUrl}/api/config`);
    expect(cfgRes.status).toBe(200);
    const cfgBody = (await cfgRes.json()) as { publicUrl: string };
    expect(cfgBody.publicUrl).toBe('https://globetrotter.example.de');
    expect(buildPlayJoinUrl(cfgBody.publicUrl, 'ab23')).toBe(
      'https://globetrotter.example.de/play?code=AB23'
    );
    expect(buildPlayJoinUrl(cfgBody.publicUrl)).toBe('https://globetrotter.example.de/play');
    expect(normalizePublicBaseUrl('javascript:alert(1)')).toBe('');
    if (prevPublicUrl === undefined) {
      delete process.env.PUBLIC_URL;
    } else {
      process.env.PUBLIC_URL = prevPublicUrl;
    }

    // Blockierte Origin per CORS abgelehnt
    const blockedCors = await fetch(`${baseUrl}/api/highscores`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(blockedCors.status).toBe(403);

    // Erlaubte Origin per CORS akzeptiert
    const allowedCors = await fetch(`${baseUrl}/api/highscores`, {
      headers: { Origin: 'https://spiel.example.de' },
    });
    expect(allowedCors.status).toBe(200);
    expect(allowedCors.headers.get('access-control-allow-origin')).toBe(
      'https://spiel.example.de'
    );

    // Blockierte Origin wird auch im Socket.IO-Handshake abgelehnt
    await expect(
      connectClient(baseUrl, { Origin: 'https://evil.example.com' })
    ).rejects.toThrow();

    // Socket-Rate-Limiting und Namensregeln über echte Socket-Verbindung prüfen
    const sHost = await connectClient(baseUrl, { Origin: 'https://spiel.example.de' });
    const sPlayer = await connectClient(baseUrl, { Origin: 'https://spiel.example.de' });
    cleanups.push(() => {
      sHost.disconnect();
      sPlayer.disconnect();
    });

    const c1 = await new Promise<RoomCreateAck>((r) => sHost.emit('room:create', undefined, r));
    const c2 = await new Promise<RoomCreateAck>((r) => sHost.emit('room:create', undefined, r));
    const c3 = await new Promise<RoomCreateAck>((r) => sHost.emit('room:create', undefined, r));
    expect(c1.ok).toBe(true);
    expect(c2.ok).toBe(true);
    expect(c3.ok).toBe(false); // 3. Create innerhalb des Fensters wird durch Rate-Limit blockiert

    const code = c2.code!;
    // Leerer, zu langer und blockierter Name abgelehnt
    const emptyJoin = await new Promise<RoomJoinAck>((r) =>
      sPlayer.emit('room:join', { code, name: '   ' }, r)
    );
    expect(emptyJoin.ok).toBe(false);

    const longJoin = await new Promise<RoomJoinAck>((r) =>
      sPlayer.emit('room:join', { code, name: 'MaximilianMustermann' }, r)
    );
    expect(longJoin.ok).toBe(false);

    // Gültiger Beitritt
    const okJoin = await new Promise<RoomJoinAck>((r) =>
      sPlayer.emit('room:join', { code, name: 'Anna' }, r)
    );
    expect(okJoin.ok).toBe(true);

    // Duplikat im selben Raum (case-insensitiv) wird abgelehnt
    const sDup = await connectClient(baseUrl, { Origin: 'https://spiel.example.de' });
    cleanups.push(() => {
      sDup.disconnect();
    });
    const dupJoin = await new Promise<RoomJoinAck>((r) =>
      sDup.emit('room:join', { code, name: 'anna' }, r)
    );
    expect(dupJoin.ok).toBe(false);
    expect(dupJoin.error).toMatch(/vergeben/i);

    // 5. Join vom selben IP-Client überschreitet joinMax=4 Rate-Limit
    const rateJoin = await new Promise<RoomJoinAck>((r) =>
      sDup.emit('room:join', { code, name: 'Ben' }, r)
    );
    expect(rateJoin.ok).toBe(false);
    expect(rateJoin.error).toMatch(/Beitrittsversuche/i);

    // Malformed Socket Action Payload wird per Zod abgewiesen
    const malformedAct = await new Promise<BasicAck>((r) =>
      sPlayer.emit('action', { type: 'MOVE', payload: { path: ['only-one'] } } as never, r)
    );
    expect(malformedAct.ok).toBe(false);
  });

  it('spielt eine vollständige 3-Tab-Partie (Host + 2 Spieler) inkl. Reconnect bis game:over', async () => {
    const httpServer = http.createServer();
    const attached = attachSocketServer(httpServer, {
      rngFactory: () => createSeededRng(4242),
      botDelayMs: 5,
      turnTimeoutMs: 60_000,
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid port');
    const url = `http://127.0.0.1:${addr.port}`;

    const sockets: TestSocket[] = [];
    cleanups.push(async () => {
      for (const s of sockets) s.disconnect();
      await attached.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    });

    const connect = async () => {
      const s = await connectClient(url);
      sockets.push(s);
      return s;
    };

    // Tab 1: Host (Beamer), Tab 2: Anna, Tab 3: Ben
    const tabHost = await connect();
    const tabP1 = await connect();
    let tabP2 = await connect();

    const privMap = new Map<string, ServerStatePrivatePayload>();
    let latestPub: ServerStatePublicPayload | null = null;
    tabHost.on('state:public', (s) => {
      latestPub = s;
    });
    tabP1.on('state:private', (s) => privMap.set('p1', s));
    tabP2.on('state:private', (s) => privMap.set('p2', s));

    const created = await new Promise<RoomCreateAck>((r) =>
      tabHost.emit('room:create', { cardsPerRegion: 2 }, r)
    );
    const code = created.code!;

    const j1 = await new Promise<RoomJoinAck>((r) =>
      tabP1.emit('room:join', { code, name: 'Anna', color: 'cobalt' }, r)
    );
    const j2 = await new Promise<RoomJoinAck>((r) =>
      tabP2.emit('room:join', { code, name: 'Ben', color: 'crimson' }, r)
    );
    expect(j1.ok && j2.ok).toBe(true);

    const p1StartPriv = waitForEvent<ServerStatePrivatePayload>(tabP1, 'state:private');
    const p2StartPriv = waitForEvent<ServerStatePrivatePayload>(tabP2, 'state:private');
    await new Promise<BasicAck>((r) => tabHost.emit('game:start', r));
    await Promise.all([p1StartPriv, p2StartPriv]);

    // Simuliere Tab-Reload bei Spieler 2 inkl. Reconnect über Session-Token
    tabP2.disconnect();
    await new Promise((r) => setTimeout(r, 30));
    tabP2 = await connect();
    tabP2.on('state:private', (s) => privMap.set('p2', s));
    const p2ReconnectPriv = waitForEvent<ServerStatePrivatePayload>(tabP2, 'state:private');
    const rej2 = await new Promise<RoomJoinAck>((r) =>
      tabP2.emit('room:join', { code, sessionToken: j2.sessionToken }, r)
    );
    expect(rej2.ok).toBe(true);
    expect(rej2.reconnected).toBe(true);
    await p2ReconnectPriv;

    // 3-Tab-Partie zielstrebig bis game:over durchspielen
    const gameOverPromise = waitForEvent<GameOverPayload>(tabHost, 'game:over', 12_000);
    let over: GameOverPayload | null = null;
    tabHost.once('game:over', (payload) => {
      over = payload;
    });

    for (let step = 0; step < 300 && !over; step++) {
      const pub = latestPub as ServerStatePublicPayload | null;
      if (pub?.winnerId) break;
      const p1State = privMap.get('p1');
      const p2State = privMap.get('p2');
      if (!p1State || !p2State) {
        await new Promise((r) => setTimeout(r, 10));
        continue;
      }

      const activeId = p1State.players[p1State.currentPlayerIndex].id;
      const isP1 = activeId === p1State.viewerPlayerId;
      const actorSocket = isP1 ? tabP1 : tabP2;
      const actorState = isP1 ? p1State : p2State;
      const actorPublic = actorState.players.find((p) => p.id === actorState.viewerPlayerId)!;
      const legal = actorState.legalActions;

      const goals = actorPublic.allTargetsCompleted
        ? [actorPublic.homeCityId]
        : actorState.targetCityIds;
      const goalSet = new Set(goals);

      let chosen = legal.find((a) => a.type === 'FLY' && goalSet.has(a.cityId));
      if (!chosen && actorState.turnStep === 'MOVING') {
        const moves = legal.filter((a) => a.type === 'MOVE');
        const hitGoal = moves.find(
          (m) => m.type === 'MOVE' && m.path.some((cid) => goalSet.has(cid))
        );
        if (hitGoal) {
          chosen = hitGoal;
        } else if (moves.length > 0 && goals.length > 0) {
          const dist = computeDistanceMap(goals[0]);
          moves.sort((a, b) => {
            const da = a.type === 'MOVE' ? (dist[a.path[a.path.length - 1]] ?? 99) : 99;
            const db = b.type === 'MOVE' ? (dist[b.path[b.path.length - 1]] ?? 99) : 99;
            return da - db;
          });
          chosen = moves[0];
        }
      }
      if (!chosen) {
        chosen = legal.find((a) => a.type === 'ROLL') ?? legal[0];
      }
      if (!chosen) break;

      await new Promise<BasicAck>((r) => actorSocket.emit('action', chosen!, r));
      await new Promise((r) => setTimeout(r, 8));
    }

    const finalOver = over ?? (await gameOverPromise);
    expect(finalOver.winnerId).toBeTruthy();
    expect(finalOver.standings).toHaveLength(2);
  }, 15_000);

  it('macht den ersten beigetretenen Spieler automatisch zum Raum-Admin (Headless-Start & Nachfolge)', async () => {
    const httpServer = http.createServer();
    const attached = attachSocketServer(httpServer, {
      rngFactory: () => createSeededRng(777),
      botDelayMs: 10,
      turnTimeoutMs: 60_000,
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid port');
    const url = `http://127.0.0.1:${addr.port}`;

    const sockets: TestSocket[] = [];
    cleanups.push(async () => {
      for (const s of sockets) s.disconnect();
      await attached.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    });
    const connect = async () => {
      const s = await connectClient(url);
      sockets.push(s);
      return s;
    };

    const sHost = await connect();
    let sP1 = await connect();
    const sP2 = await connect();

    const created = await new Promise<RoomCreateAck>((r) => sHost.emit('room:create', undefined, r));
    expect(created.ok).toBe(true);
    expect(created.lobby?.adminSlotId).toBeNull();
    const code = created.code!;

    // Erster Spieler wird automatisch Raum-Admin
    const j1 = await new Promise<RoomJoinAck>((r) =>
      sP1.emit('room:join', { code, name: 'AdminMax', color: 'cobalt' }, r)
    );
    expect(j1.ok).toBe(true);
    expect(j1.lobby?.adminSlotId).toBe(j1.slotId);

    // Zweiter Spieler wird NICHT Raum-Admin
    const j2 = await new Promise<RoomJoinAck>((r) =>
      sP2.emit('room:join', { code, name: 'GastLisa', color: 'crimson' }, r)
    );
    expect(j2.ok).toBe(true);
    expect(j2.lobby?.adminSlotId).toBe(j1.slotId);

    // Nicht-Admin darf keine Bots hinzufügen, keine Einstellungen ändern, nicht starten
    const p2AddBot = await new Promise<BasicAck>((r) =>
      sP2.emit('room:addBot', { botDifficulty: 'leicht' }, r)
    );
    const p2Settings = await new Promise<BasicAck>((r) =>
      sP2.emit('room:updateSettings', { cardsPerRegion: 2 }, r)
    );
    const p2Start = await new Promise<BasicAck>((r) => sP2.emit('game:start', r));
    expect(p2AddBot.ok).toBe(false);
    expect(p2Settings.ok).toBe(false);
    expect(p2Start.ok).toBe(false);

    // Raum-Admin verlässt vor Spielstart -> GastLisa übernimmt automatisch adminSlotId
    await new Promise<void>((r) => sP1.emit('room:leave', () => r()));
    const roomAfterLeave = attached.manager.getRoom(code);
    expect(roomAfterLeave?.adminSlotId).toBe(j2.slotId);

    // GastLisa (neuer Admin) fügt Bot hinzu, ändert Einstellungen, lädt neu (Reconnect) und startet ohne Host-Interaktion
    const addBotOk = await new Promise<BasicAck>((r) =>
      sP2.emit('room:addBot', { botDifficulty: 'mittel' }, r)
    );
    const settingsOk = await new Promise<BasicAck>((r) =>
      sP2.emit('room:updateSettings', { cardsPerRegion: 2, quizEnabled: false }, r)
    );
    expect(addBotOk.ok).toBe(true);
    expect(settingsOk.ok).toBe(true);

    // Reconnect eines weiteren Clients als P1 nicht nötig — P2 startet direkt vom Handy
    const hostPubPromise = waitForEvent<ServerStatePublicPayload>(sHost, 'state:public');
    const p2PrivPromise = waitForEvent<ServerStatePrivatePayload>(sP2, 'state:private');
    const startOk = await new Promise<BasicAck>((r) => sP2.emit('game:start', r));
    expect(startOk.ok).toBe(true);

    const [hostPub, p2Priv] = await Promise.all([hostPubPromise, p2PrivPromise]);
    expect(hostPub.players).toHaveLength(2);
    expect(p2Priv.config.cardsPerRegion).toBe(2);

    // Auch nach Reload behält Admin seinen Status und darf game:restart auslösen
    sP2.disconnect();
    await new Promise((r) => setTimeout(r, 25));
    sP1 = await connect();
    const rejAdmin = await new Promise<RoomJoinAck>((r) =>
      sP1.emit('room:join', { code, sessionToken: j2.sessionToken }, r)
    );
    expect(rejAdmin.ok).toBe(true);
    expect(rejAdmin.lobby?.adminSlotId).toBe(j2.slotId);
    const restartOk = await new Promise<BasicAck>((r) => sP1.emit('game:restart', r));
    expect(restartOk.ok).toBe(true);
  });
});

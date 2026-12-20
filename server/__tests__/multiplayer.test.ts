import http from 'node:http';
import { io as ioClient, Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createSeededRng } from '../../shared/engine';
import type {
  ClientToServerEvents,
  GameOverPayload,
  RoomCreateAck,
  RoomJoinAck,
  ServerStatePrivatePayload,
  ServerStatePublicPayload,
  ServerToClientEvents,
} from '../../shared/multiplayer';
import { RoomManager } from '../roomStore';
import { attachSocketServer } from '../socketServer';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(socket: TestSocket, event: keyof ServerToClientEvents, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const raw = socket as unknown as {
      on: (ev: string, fn: (data: T) => void) => void;
      off: (ev: string, fn: (data: T) => void) => void;
    };
    const timer = setTimeout(() => {
      raw.off(String(event), handler);
      reject(new Error(`Timeout waiting for event "${String(event)}"`));
    }, timeoutMs);
    const handler = (payload: T) => {
      clearTimeout(timer);
      raw.off(String(event), handler);
      resolve(payload);
    };
    raw.on(String(event), handler);
  });
}

function connectClient(url: string): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const s: TestSocket = ioClient(url, {
      path: '/socket.io',
      transports: ['websocket'],
      reconnection: false,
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

describe('Multiplayer Socket.IO Server', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  async function startTestServer(options?: { botDelayMs?: number; turnTimeoutMs?: number; seed?: number }) {
    const httpServer = http.createServer();
    const attached = attachSocketServer(httpServer, {
      rngFactory: () => createSeededRng(options?.seed ?? 1337),
      botDelayMs: options?.botDelayMs ?? 15,
      turnTimeoutMs: options?.turnTimeoutMs ?? 90_000,
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid test address');
    const url = `http://127.0.0.1:${addr.port}`;

    const sockets: TestSocket[] = [];
    cleanups.push(async () => {
      for (const s of sockets) s.disconnect();
      await attached.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    });

    return {
      url,
      manager: attached.manager,
      connect: async () => {
        const s = await connectClient(url);
        sockets.push(s);
        return s;
      },
    };
  }

  it('erstellt 4-stellige Codes ohne O/0/I/1, leakt keine fremden targetCityIds und lehnt ungültige Züge ab', async () => {
    const srv = await startTestServer();
    const host = await srv.connect();
    const p1 = await srv.connect();
    const p2 = await srv.connect();

    const hostReceivedPrivate: unknown[] = [];
    const hostPublicPayloads: string[] = [];
    const p1PublicPayloads: string[] = [];
    const p2PublicPayloads: string[] = [];

    host.on('state:private', (data) => hostReceivedPrivate.push(data));
    host.on('state:public', (data) => hostPublicPayloads.push(JSON.stringify(data)));
    p1.on('state:public', (data) => p1PublicPayloads.push(JSON.stringify(data)));
    p2.on('state:public', (data) => p2PublicPayloads.push(JSON.stringify(data)));

    const created = await new Promise<RoomCreateAck>((resolve) =>
      host.emit('room:create', { cardsPerRegion: 2, inactivityMode: 'bot' }, resolve)
    );
    expect(created.ok).toBe(true);
    expect(created.code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
    const code = created.code!;

    const j1 = await new Promise<RoomJoinAck>((resolve) =>
      p1.emit('room:join', { code, name: 'Anna', color: 'cobalt' }, resolve)
    );
    const j2 = await new Promise<RoomJoinAck>((resolve) =>
      p2.emit('room:join', { code, name: 'Ben', color: 'crimson' }, resolve)
    );
    expect(j1.ok).toBe(true);
    expect(j2.ok).toBe(true);

    const p1PrivPromise = waitForEvent<ServerStatePrivatePayload>(p1, 'state:private');
    const p2PrivPromise = waitForEvent<ServerStatePrivatePayload>(p2, 'state:private');
    const hostPubPromise = waitForEvent<ServerStatePublicPayload>(host, 'state:public');

    const started = await new Promise<{ ok: boolean; error?: string }>((resolve) =>
      host.emit('game:start', resolve)
    );
    expect(started.ok).toBe(true);

    const [p1Priv, p2Priv, hostPub] = await Promise.all([
      p1PrivPromise,
      p2PrivPromise,
      hostPubPromise,
    ]);

    // Host darf NIEMALS geheime Daten erhalten
    expect(hostReceivedPrivate).toHaveLength(0);
    expect(JSON.stringify(hostPub)).not.toContain('targetCityIds');
    expect(JSON.stringify(hostPub)).not.toContain('actionCards');
    for (const raw of hostPublicPayloads) {
      expect(raw).not.toContain('targetCityIds');
      expect(raw).not.toContain('actionCards');
    }

    // Im Netzwerk-Payload von Spieler 1 dürfen keine fremden targetCityIds von Spieler 2 auftauchen
    // (legalActions wird separat geprüft, da Flugziele wie "rio" legitime Nachbarflughäfen sein können)
    const p2OnlyTargets = p2Priv.targetCityIds.filter((c) => !p1Priv.targetCityIds.includes(c));
    const p1OnlyTargets = p1Priv.targetCityIds.filter((c) => !p2Priv.targetCityIds.includes(c));
    expect(p2OnlyTargets.length).toBeGreaterThan(0);
    expect(p1OnlyTargets.length).toBeGreaterThan(0);

    const { legalActions: _l1, ...p1PrivNoActions } = p1Priv;
    const { legalActions: _l2, ...p2PrivNoActions } = p2Priv;
    const p1PrivJson = JSON.stringify(p1PrivNoActions);
    const p2PrivJson = JSON.stringify(p2PrivNoActions);
    for (const secretCity of p2OnlyTargets) {
      expect(p1PrivJson).not.toContain(`"${secretCity}"`);
    }
    for (const secretCity of p1OnlyTargets) {
      expect(p2PrivJson).not.toContain(`"${secretCity}"`);
    }
    for (const p of p1Priv.players) {
      expect('targetCityIds' in p).toBe(false);
      expect('actionCards' in p).toBe(false);
    }
    for (const raw of p1PublicPayloads) {
      expect(raw).not.toContain('targetCityIds');
      expect(raw).not.toContain('actionCards');
    }
    for (const raw of p2PublicPayloads) {
      expect(raw).not.toContain('targetCityIds');
      expect(raw).not.toContain('actionCards');
    }

    // Host und nicht aktiver Spieler werden serverseitig abgelehnt
    const hostAction = await new Promise<{ ok: boolean }>((resolve) =>
      host.emit('action', { type: 'ROLL' }, resolve)
    );
    expect(hostAction.ok).toBe(false);

    const wrongTurn = await new Promise<{ ok: boolean }>((resolve) =>
      p2.emit('action', { type: 'ROLL' }, resolve)
    );
    expect(wrongTurn.ok).toBe(false);

    const illegalMove = await new Promise<{ ok: boolean }>((resolve) =>
      p1.emit('action', { type: 'MOVE', payload: { path: ['london', 'sydney'] } }, resolve)
    );
    expect(illegalMove.ok).toBe(false);

    // Gültiger Wurf von Spieler 1 funktioniert
    const rollOk = await new Promise<{ ok: boolean }>((resolve) =>
      p1.emit('action', { type: 'ROLL' }, resolve)
    );
    expect(rollOk.ok).toBe(true);
  });

  it('unterstützt Reconnect über Session-Token nach Verbindungsabbruch', async () => {
    const srv = await startTestServer();
    const host = await srv.connect();
    const p1 = await srv.connect();
    const p2 = await srv.connect();

    const created = await new Promise<RoomCreateAck>((resolve) =>
      host.emit('room:create', { cardsPerRegion: 2 }, resolve)
    );
    const code = created.code!;
    const j1 = await new Promise<RoomJoinAck>((resolve) =>
      p1.emit('room:join', { code, name: 'Anna' }, resolve)
    );
    await new Promise<RoomJoinAck>((resolve) =>
      p2.emit('room:join', { code, name: 'Ben' }, resolve)
    );

    const p1PrivBeforePromise = waitForEvent<ServerStatePrivatePayload>(p1, 'state:private');
    await new Promise<{ ok: boolean }>((resolve) => host.emit('game:start', resolve));
    const p1PrivBefore = await p1PrivBeforePromise;

    // Spieler 1 trennt Verbindung und verbindet sich mit neuem Socket + Token neu
    p1.disconnect();
    await new Promise((r) => setTimeout(r, 40));

    const p1Reloaded = await srv.connect();
    const privAfterPromise = waitForEvent<ServerStatePrivatePayload>(p1Reloaded, 'state:private');
    const rejoined = await new Promise<RoomJoinAck>((resolve) =>
      p1Reloaded.emit(
        'room:join',
        { code, sessionToken: j1.sessionToken },
        resolve
      )
    );
    const privAfter = await privAfterPromise;

    expect(rejoined.ok).toBe(true);
    expect(rejoined.reconnected).toBe(true);
    expect(privAfter.viewerPlayerId).toBe(p1PrivBefore.viewerPlayerId);
    expect(privAfter.targetCityIds).toEqual(p1PrivBefore.targetCityIds);
  });

  it('führt Bot-Übernahme bei Inaktivität, Raum-TTL-Bereinigung und komplette Partie bis game:over aus', async () => {
    // 1. Test für 30-Minuten-TTL-Bereinigung (direkt über RoomManager mit kontrollierter Uhr)
    let fakeNow = 1_000_000;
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
    manager.createRoom('host_sock');
    expect(manager.getRoomCount()).toBe(1);
    fakeNow += 29 * 60 * 1000;
    expect(manager.purgeExpiredRooms()).toBe(0);
    fakeNow += 2 * 60 * 1000;
    expect(manager.purgeExpiredRooms()).toBe(1);
    expect(manager.getRoomCount()).toBe(0);
    manager.stopAll();

    // 2. Test: komplette Partie über echte Sockets + Bot bis game:over (mit Inaktivitäts-Bot!)
    const srv = await startTestServer({ botDelayMs: 5, turnTimeoutMs: 60, seed: 2026 });
    const host = await srv.connect();
    const p1 = await srv.connect();

    const created = await new Promise<RoomCreateAck>((resolve) =>
      host.emit('room:create', { cardsPerRegion: 2, inactivityMode: 'bot' }, resolve)
    );
    const code = created.code!;

    await new Promise<RoomJoinAck>((resolve) =>
      p1.emit('room:join', { code, name: 'Anna' }, resolve)
    );
    const botAdded = await new Promise<{ ok: boolean }>((resolve) =>
      host.emit('room:addBot', { name: 'Clara (KI)', botDifficulty: 'taktisch' }, resolve)
    );
    expect(botAdded.ok).toBe(true);

    const gameOverPromise = waitForEvent<GameOverPayload>(host, 'game:over', 12_000);
    await new Promise<{ ok: boolean }>((resolve) => host.emit('game:start', resolve));

    const over = await gameOverPromise;
    expect(over.winnerId).toBeTruthy();
    expect(over.finisherId).toBeTruthy();
    expect(over.standings.length).toBe(2);
    expect(JSON.stringify(over)).not.toContain('targetCityIds');
    expect(over.winnerId).toBe(over.standings[0].playerId);
  });
});

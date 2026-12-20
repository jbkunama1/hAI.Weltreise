import http from 'node:http';
import { io as ioClient, Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CITY_BY_ID,
  applyAction,
  chooseBotAction,
  computeReachableMoves,
  createSeededRng,
} from '../../shared/engine';
import type {
  BasicAck,
  ClientToServerEvents,
  RoomCreateAck,
  ServerStatePrivatePayload,
  ServerStatePublicPayload,
  ServerToClientEvents,
} from '../../shared/multiplayer';
import { INTRO_ROUTE_CITY_IDS } from '../../src/components/IntroOverlay';
import { I18N, translateErrorToast } from '../../src/i18n';
import { createProbeSession } from '../../src/utils/probeGame';
import { createMemoryDataStore } from '../db/memoryStore';
import { attachSocketServer } from '../socketServer';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(
  socket: TestSocket,
  event: keyof ServerToClientEvents,
  predicate?: (data: T) => boolean,
  timeoutMs = 4000
): Promise<T> {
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
      if (predicate && !predicate(payload)) return;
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

describe('Onboarding, i18n, Probespiel & Beamer Demo Mode', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('enthält vollständige deutsche Onboarding-Texte ohne Schulbezüge und klare Fehlermeldungen', () => {
    const serialized = JSON.stringify(I18N).toLowerCase();
    expect(serialized).not.toMatch(/schule|schüler|lehrer|unterricht|klassenzimmer/);

    expect(I18N.help.tabs.map((t) => t.id)).toEqual([
      'spielidee',
      'zugablauf',
      'aktionskarten',
      'punkte',
      'faq',
    ]);
    expect(I18N.tutorial.steps).toHaveLength(6);
    for (const cid of INTRO_ROUTE_CITY_IDS) {
      expect(CITY_BY_ID[cid]).toBeDefined();
    }
    expect(Object.keys(I18N.tooltips.phases)).toEqual([
      'CHOOSE_ACTION',
      'MOVING',
      'FLIGHT',
      'ACTION',
      'QUIZ',
    ]);

    expect(
      translateErrorToast(
        'Ungültiger Zug: Eine Stadt darf innerhalb eines Zuges nicht zweimal besucht werden.'
      )
    ).toBe(I18N.errors.backtracking);
    expect(translateErrorToast('Keine Flugtickets mehr übrig.')).toBe(I18N.errors.noTickets);
  });

  it('startet Probespiel deterministisch (5 Ziele, vorbestimmter erster Wurf erreicht Ziel) und läuft bis Spielende', () => {
    const { initialState, rng, firstHumanRoll, firstTargetCityId } = createProbeSession();

    expect(initialState.config.cardsPerRegion).toBe(2);
    expect(initialState.players).toHaveLength(3);
    expect(initialState.players[0].isBot).toBe(false);
    expect(initialState.players[0].targetCityIds).toHaveLength(5);
    expect(initialState.players[1].isBot).toBe(true);
    expect(initialState.players[2].isBot).toBe(true);

    // 1. Mensch würfelt vorbestimmte Augenzahl
    const rolled = applyAction(initialState, { type: 'ROLL' }, rng);
    expect(rolled.state.diceValue).toBe(firstHumanRoll);
    expect(rolled.state.turnStep).toBe('MOVING');

    const humanAfterRoll = rolled.state.players[0];
    const occupied = new Set(
      rolled.state.players.filter((p) => p.id !== humanAfterRoll.id).map((p) => p.currentCityId)
    );
    const moves = computeReachableMoves(
      humanAfterRoll.currentCityId,
      rolled.state.diceValue!,
      humanAfterRoll.targetCityIds,
      humanAfterRoll.allTargetsCompleted,
      humanAfterRoll.homeCityId,
      occupied
    );
    const targetMove = moves.find((m) => m.cityId === firstTargetCityId);
    expect(targetMove).toBeDefined();

    // 2. Zug auf die erste Zielstadt löst CITY_VISITED aus
    const moved = applyAction(rolled.state, { type: 'MOVE', path: targetMove!.path }, rng);
    expect(moved.events.some((e) => e.type === 'CITY_VISITED' && e.cityId === firstTargetCityId)).toBe(
      true
    );
    expect(moved.state.players[0].visitedCityIds).toContain(firstTargetCityId);

    // 3. Restliche Partie lässt sich ohne Hänger zu Ende spielen
    let state = moved.state;
    let safety = 0;
    while (!state.winnerId && safety < 1500) {
      safety += 1;
      const actor = state.players[state.currentPlayerIndex];
      const action = chooseBotAction(state, actor.id, rng);
      state = applyAction(state, action, rng).state;
    }
    expect(state.winnerId).not.toBeNull();
  });

  it('trennt Demo-Modus sauber von normalen Räumen und speichert keine Demo-Highscores', async () => {
    const server = http.createServer();
    const store = createMemoryDataStore();
    const attached = attachSocketServer(server, {
      dataStore: store,
      rngFactory: () => createSeededRng(42),
      botDelayMs: 30,
      turnTimeoutMs: 60_000,
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const url = `http://127.0.0.1:${port}`;

    cleanups.push(async () => {
      await attached.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    // A) Normaler Raum: Host darf KEINE actions senden
    const normalHost = await connectClient(url);
    cleanups.push(async () => {
      normalHost.disconnect();
    });
    const createdNormal = await new Promise<RoomCreateAck>((resolve) => {
      normalHost.emit('room:create', undefined, (res) => resolve(res));
    });
    expect(createdNormal.ok).toBe(true);
    await new Promise<BasicAck>((resolve) => {
      normalHost.emit('room:addBot', { botDifficulty: 'mittel' }, (res) => resolve(res));
    });
    await new Promise<BasicAck>((resolve) => {
      normalHost.emit('room:addBot', { botDifficulty: 'leicht' }, (res) => resolve(res));
    });
    await new Promise<BasicAck>((resolve) => {
      normalHost.emit('game:start', (res) => resolve(res));
    });
    const normalActionAck = await new Promise<BasicAck>((resolve) => {
      normalHost.emit('action', { type: 'ROLL' }, (res) => resolve(res));
    });
    expect(normalActionAck.ok).toBe(false);

    // B) Demo-Modus am Beamer: Host erhält privateState und darf den menschlichen Spieler steuern
    const demoHost = await connectClient(url);
    cleanups.push(async () => {
      demoHost.disconnect();
    });
    const createdDemo = await new Promise<RoomCreateAck>((resolve) => {
      demoHost.emit('room:create', { cardsPerRegion: 2, quizEnabled: true }, (res) => resolve(res));
    });
    expect(createdDemo.ok).toBe(true);

    const privPromise = waitForEvent<ServerStatePrivatePayload>(demoHost, 'state:private');
    const pubPromise = waitForEvent<ServerStatePublicPayload>(
      demoHost,
      'state:public',
      (s) => s.demoMode === true
    );

    const demoAck = await new Promise<BasicAck>((resolve) => {
      demoHost.emit('room:startDemo', (res) => resolve(res));
    });
    expect(demoAck.ok).toBe(true);

    const [pubState, privState] = await Promise.all([pubPromise, privPromise]);
    expect(pubState.demoMode).toBe(true);
    expect(pubState.players.length).toBeGreaterThanOrEqual(2);
    expect(privState.targetCityIds.length).toBe(5);

    const rolledPromise = waitForEvent<ServerStatePrivatePayload>(
      demoHost,
      'state:private',
      (s) => s.turnStep === 'MOVING' || s.currentPlayerIndex !== 0
    );
    const rollAck = await new Promise<BasicAck>((resolve) => {
      demoHost.emit('action', { type: 'ROLL' }, (res) => resolve(res));
    });
    expect(rollAck.ok).toBe(true);

    const afterRoll = await rolledPromise;
    expect(afterRoll).toBeDefined();
    expect(store.highscores.topHighscores(10)).toHaveLength(0);
    expect(store.highscores.listParties(10)).toHaveLength(0);
  });
});

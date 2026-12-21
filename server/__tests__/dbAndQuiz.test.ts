import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient, Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { CITIES, computeDistanceMap, createSeededRng } from '../../shared/engine';
import { pickLocalCityTrivia } from '../../shared/triviaData';
import type {
  ClientToServerEvents,
  RoomCreateAck,
  RoomJoinAck,
  ServerStatePrivatePayload,
  ServerStatePublicPayload,
  ServerToClientEvents,
} from '../../shared/multiplayer';
import { createApiRouter } from '../adminRoutes';
import { createDataStore, createSqliteDataStore } from '../db';
import { seedDatabase } from '../db/seed';
import { attachSocketServer } from '../socketServer';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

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

describe('Datenschicht, Seed, Quiz-Flow & Admin-API', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  function makeTempDbPath(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'globetrotter-db-'));
    cleanups.push(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
    return path.join(dir, 'test-spiel.db');
  }

  it('seedet 60 Städtefakten (geprueft=0) und 120 Fragen idempotent in SQLite und Memory', () => {
    const dbPath = makeTempDbPath();
    const sqlite = createSqliteDataStore(dbPath);
    cleanups.push(() => sqlite.close());

    const first = seedDatabase(sqlite);
    expect(first.factsInserted).toBe(60);
    expect(first.factsTotal).toBe(60);
    expect(first.questionsInserted).toBe(120);
    expect(first.questionsTotal).toBe(120);

    // Zweiter Seed-Lauf muss idempotent sein (0 neue Einträge)
    const second = seedDatabase(sqlite);
    expect(second.factsInserted).toBe(0);
    expect(second.factsTotal).toBe(60);
    expect(second.questionsInserted).toBe(0);
    expect(second.questionsTotal).toBe(120);

    const facts = sqlite.cityFacts.listAll();
    expect(facts.every((f) => f.geprueft === 0)).toBe(true);

    // PRÜFEN-Liste und Veraltet-Liste (>12 Monate & volatil=1)
    const review = sqlite.questions.listFlaggedForReview();
    expect(review.length).toBeGreaterThan(0);
    expect(review.every((q) => q.aktiv === 0 || q.pruefen_hinweis !== null)).toBe(true);

    const outdated = sqlite.cityFacts.listOutdated('2026-12-20');
    expect(outdated.length).toBeGreaterThan(0);
    expect(outdated.every((f) => f.volatil === 1)).toBe(true);

    // In-Memory-Fallback
    const memory = createDataStore({ driver: 'memory' });
    cleanups.push(() => memory.close());
    const memSeed = seedDatabase(memory);
    expect(memSeed.factsTotal).toBe(60);
    expect(memSeed.questionsTotal).toBe(120);
    expect(memory.cityFacts.listOutdated('2026-12-20').length).toBe(outdated.length);
  });

  it('speichert Highscores und anonyme Antwort-Fehlerquoten persistent über SQLite-Neustarts hinweg', () => {
    const dbPath = makeTempDbPath();
    const store1 = createSqliteDataStore(dbPath);
    seedDatabase(store1);

    const sampleQ = store1.questions.listAll()[0];
    store1.stats.logAnswer({
      frage_id: sampleQ.id,
      city_id: sampleQ.city_id,
      richtig_beantwortet: true,
      dauer_ms: 2100,
    });
    store1.stats.logAnswer({
      frage_id: sampleQ.id,
      city_id: sampleQ.city_id,
      richtig_beantwortet: false,
      dauer_ms: 4200,
    });
    store1.stats.logAnswer({
      frage_id: sampleQ.id,
      city_id: sampleQ.city_id,
      richtig_beantwortet: false,
      dauer_ms: null,
    });

    store1.highscores.recordMatch(
      {
        id: 'partie_test_1',
        room_code: 'ABCD',
        player_count: 2,
        rounds: 9,
        winner_name: 'Anna',
        quiz_enabled: 1,
        quiz_level: 'kenner',
        created_at: '2026-12-20T12:00:00.000Z',
      },
      [
        {
          player_name: 'Anna',
          score: 21,
          quiz_bonus: 3,
          visited_count: 8,
          returned_home: 1,
          rank: 1,
        },
        {
          player_name: 'Ben',
          score: 14,
          quiz_bonus: 1,
          visited_count: 6,
          returned_home: 0,
          rank: 2,
        },
      ]
    );
    store1.close();

    // Nach erneutem Öffnen müssen Highscores & Statistik noch vorhanden sein
    const store2 = createSqliteDataStore(dbPath);
    cleanups.push(() => store2.close());
    const top = store2.highscores.topHighscores(10);
    expect(top.length).toBe(2);
    expect(top[0].player_name).toBe('Anna');
    expect(top[0].score).toBe(21);
    expect(top[0].quiz_bonus).toBe(3);

    const rates = store2.stats.getQuestionErrorRates();
    const statRow = rates.find((r) => r.frage_id === sampleQ.id)!;
    expect(statRow.total_answers).toBe(3);
    expect(statRow.wrong_answers).toBe(2);
    expect(statRow.error_rate).toBeCloseTo(66.7, 1);
  });

  it('schützt /api/admin/* mit ADMIN_TOKEN, erlaubt Bearbeitungen und validiert Eingaben', async () => {
    const dbPath = makeTempDbPath();
    const store = createSqliteDataStore(dbPath);
    cleanups.push(() => store.close());
    seedDatabase(store);

    let configuredToken: string | undefined = undefined;
    const app = express();
    app.use(express.json());
    app.use('/api', createApiRouter(store, { getAdminToken: () => configuredToken }));

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(
      () => new Promise<void>((resolve) => server.close(() => resolve()))
    );
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid address');
    const base = `http://127.0.0.1:${addr.port}`;

    // Ohne gesetzten ADMIN_TOKEN -> 503
    const unconfigured = await fetch(`${base}/api/admin/overview`);
    expect(unconfigured.status).toBe(503);

    // Öffentliche Highscores bleiben erreichbar
    const pubHighscores = await fetch(`${base}/api/highscores`);
    expect(pubHighscores.status).toBe(200);

    // Mit Token -> falscher Token 401, richtiger Token 200
    configuredToken = 'top-secret-admin-42';
    const wrongAuth = await fetch(`${base}/api/admin/overview`, {
      headers: { Authorization: 'Bearer falsch' },
    });
    expect(wrongAuth.status).toBe(401);

    const okOverview = await fetch(`${base}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${configuredToken}` },
    });
    expect(okOverview.status).toBe(200);
    const overviewData = (await okOverview.json()) as {
      facts: Array<{ city_id: string }>;
      questions: Array<{ id: number }>;
    };
    expect(overviewData.facts.length).toBe(60);
    expect(overviewData.questions.length).toBe(120);

    // Unsichere javascript:-URL ablehnen
    const badUrlRes = await fetch(`${base}/api/admin/facts/tokio`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${configuredToken}`,
      },
      body: JSON.stringify({ quelle_url: 'javascript:alert(1)' }),
    });
    expect(badUrlRes.status).toBe(400);

    // Gültige Aktualisierung speichern
    const goodFactRes = await fetch(`${base}/api/admin/facts/tokio`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${configuredToken}`,
      },
      body: JSON.stringify({
        geprueft: 1,
        stand_datum: '2026-12-01',
        quelle_url: 'https://de.wikipedia.org/wiki/Tokio',
      }),
    });
    expect(goodFactRes.status).toBe(200);
    const updatedTokio = store.cityFacts.getByCityId('tokio')!;
    expect(updatedTokio.geprueft).toBe(1);
    expect(updatedTokio.stand_datum).toBe('2026-12-01');
  });

  it('spielt das Weltwissen-Quiz über Socket.IO privat am Handy des aktiven Spielers und vergibt +1 Bonuspunkt ohne Malus bei Fehler', async () => {
    const dbPath = makeTempDbPath();
    const store = createSqliteDataStore(dbPath);
    cleanups.push(() => store.close());
    seedDatabase(store);

    const httpServer = http.createServer();
    const attached = attachSocketServer(httpServer, {
      dataStore: store,
      rngFactory: () => createSeededRng(77),
      botDelayMs: 10,
      quizTimeoutMs: 5_000,
      quizRevealMs: 30,
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid address');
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

    const host = await connect();
    const p1 = await connect();
    const p2 = await connect();

    let latestHostPub: ServerStatePublicPayload | null = null;
    const latestPriv = new Map<string, ServerStatePrivatePayload>();
    host.on('state:public', (d) => {
      latestHostPub = d;
    });
    p1.on('state:private', (d) => {
      latestPriv.set('p1', d);
    });
    p2.on('state:private', (d) => {
      latestPriv.set('p2', d);
    });

    // Standardwert in Lobby muss quizEnabled === true sein (Bonusfragen immer aktiv)
    const created = await new Promise<RoomCreateAck>((resolve) =>
      host.emit('room:create', { cardsPerRegion: 2 }, resolve)
    );
    expect(created.ok).toBe(true);
    expect(created.lobby?.quizEnabled).toBe(true);
    const code = created.code!;

    // Quiz-Stufe auf Profi setzen
    const settingsRes = await new Promise<{ ok: boolean }>((resolve) =>
      host.emit('room:updateSettings', { quizEnabled: true, quizLevel: 'profi' }, resolve)
    );
    expect(settingsRes.ok).toBe(true);

    await new Promise<RoomJoinAck>((resolve) =>
      p1.emit('room:join', { code, name: 'Anna' }, resolve)
    );
    await new Promise<RoomJoinAck>((resolve) =>
      p2.emit('room:join', { code, name: 'Ben' }, resolve)
    );
    await new Promise<{ ok: boolean }>((resolve) => host.emit('game:start', resolve));
    await new Promise((r) => setTimeout(r, 40));

    // Züge spielen, bis ein Spieler eine Zielstadt erreicht und ein Quiz triggert
    let quizTriggered = false;
    for (let step = 0; step < 60 && !quizTriggered; step++) {
      const pub = latestHostPub as ServerStatePublicPayload | null;
      if (pub?.activeQuiz) {
        quizTriggered = true;
        break;
      }
      const p1State = latestPriv.get('p1');
      const p2State = latestPriv.get('p2');
      if (!p1State || !p2State) {
        await new Promise((r) => setTimeout(r, 20));
        continue;
      }
      const activeId = p1State.players[p1State.currentPlayerIndex].id;
      const actorSocket = activeId === p1State.viewerPlayerId ? p1 : p2;
      const actorState = activeId === p1State.viewerPlayerId ? p1State : p2State;
      const legal = actorState.legalActions;

      // Bevorzugt Direktflug auf Zielstadt, sonst MOVE Richtung Zielstadt, sonst ROLL
      const targetSet = new Set(actorState.targetCityIds);
      const directFly = legal.find((a) => a.type === 'FLY' && targetSet.has(a.cityId));
      let chosen = directFly;

      if (!chosen && actorState.turnStep === 'MOVING') {
        const moves = legal.filter((a) => a.type === 'MOVE');
        const directMove = moves.find(
          (m) => m.type === 'MOVE' && m.path.some((cid) => targetSet.has(cid))
        );
        if (directMove) {
          chosen = directMove;
        } else if (moves.length > 0 && actorState.targetCityIds.length > 0) {
          const distMap = computeDistanceMap(actorState.targetCityIds[0]);
          moves.sort((a, b) => {
            const da = a.type === 'MOVE' ? (distMap[a.path[a.path.length - 1]] ?? 99) : 99;
            const db = b.type === 'MOVE' ? (distMap[b.path[b.path.length - 1]] ?? 99) : 99;
            return da - db;
          });
          chosen = moves[0];
        }
      }

      if (!chosen) {
        chosen = legal.find((a) => a.type === 'ROLL') ?? legal[0];
      }
      if (!chosen) break;

      await new Promise<{ ok: boolean }>((resolve) =>
        actorSocket.emit('action', chosen!, resolve)
      );
      await new Promise((r) => setTimeout(r, 25));
      if ((latestHostPub as ServerStatePublicPayload | null)?.activeQuiz) {
        quizTriggered = true;
      }
    }

    expect(quizTriggered).toBe(true);
    const pubDuring = latestHostPub as unknown as ServerStatePublicPayload;
    expect(pubDuring.activeQuiz).not.toBeNull();
    expect(pubDuring.activeQuiz!.phase).toBe('QUESTION');
    // Beamer darf keine Antwortoptionen oder Lösung sehen
    expect('options' in pubDuring.activeQuiz!).toBe(false);
    expect(pubDuring.activeQuiz!.correctOption).toBeUndefined();

    const quizPlayerId = pubDuring.activeQuiz!.playerId;
    const activeQuizSocket = latestPriv.get('p1')!.viewerPlayerId === quizPlayerId ? p1 : p2;
    const waitingKey = activeQuizSocket === p1 ? 'p2' : 'p1';
    const activeKey = activeQuizSocket === p1 ? 'p1' : 'p2';

    // Wartender Spieler darf KEINE Antwortoptionen erhalten
    const waitingQuiz = latestPriv.get(waitingKey)!.activeQuiz!;
    expect(waitingQuiz.options).toBeUndefined();
    expect(waitingQuiz.correctOption).toBeUndefined();

    // Aktives Handy erhält die 3 Optionen A/B/C
    const activeQuizPriv = latestPriv.get(activeKey)!.activeQuiz!;
    expect(activeQuizPriv.options).toBeDefined();
    expect(activeQuizPriv.correctOption).toBeUndefined();

    // Richtige Antwort aus dem Datenbestand nachschlagen und einsenden
    const dbQuestion = store.questions
      .listByCityId(activeQuizPriv.cityId)
      .find((q) => q.frage === activeQuizPriv.frage)!;
    const answerRes = await new Promise<{ ok: boolean }>((resolve) =>
      activeQuizSocket.emit(
        'quiz:answer',
        { quizId: activeQuizPriv.quizId, option: dbQuestion.richtig },
        resolve
      )
    );
    expect(answerRes.ok).toBe(true);

    await new Promise((r) => setTimeout(r, 20));
    const pubResult = latestHostPub as unknown as ServerStatePublicPayload;
    expect(pubResult.activeQuiz?.phase).toBe('RESULT');
    expect(pubResult.activeQuiz?.isCorrect).toBe(true);
    expect(pubResult.activeQuiz?.funfact).toBeTruthy();

    const quizPlayerScoreRow = pubResult.standings.find((s) => s.playerId === quizPlayerId)!;
    expect(quizPlayerScoreRow.quizBonus).toBe(1);

    // Anonymes Antwort-Log muss protokolliert sein
    const statsSummary = store.stats.getSummary();
    expect(statsSummary.total_answers).toBe(1);
    expect(statsSummary.overall_error_rate).toBe(0);

    // Nach Reveal-Pause verschwindet activeQuiz und Spiel läuft weiter
    await new Promise((r) => setTimeout(r, 70));
    expect((latestHostPub as unknown as ServerStatePublicPayload).activeQuiz).toBeNull();
  });

  it('bietet für alle 60 Städte mindestens eine aktive Stadt-Trivia-Bonusfrage im lokalen Modus und im Seed', () => {
    const store = createDataStore({ driver: 'memory' });
    cleanups.push(() => store.close());
    seedDatabase(store);

    const rng = createSeededRng(123);
    expect(CITIES).toHaveLength(60);

    for (const city of CITIES) {
      const localPick = pickLocalCityTrivia(city.id, new Set(), rng);
      expect(localPick, `Lokale Trivia fehlt für Stadt ${city.id}`).not.toBeNull();
      expect(localPick?.city_id).toBe(city.id);
      expect(localPick?.aktiv).toBe(1);

      const seededActive = store.questions
        .listByCityId(city.id)
        .filter((q) => q.aktiv === 1);
      expect(seededActive.length, `Seed-Trivia fehlt für Stadt ${city.id}`).toBeGreaterThanOrEqual(1);
    }
  });
});

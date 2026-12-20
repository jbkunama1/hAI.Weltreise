import crypto from 'node:crypto';
import {
  BotDifficulty,
  CITY_BY_ID,
  DEFAULT_STARTING_ACTIONS,
  GameAction,
  GameEvent,
  GameState,
  LogEntry,
  PLAYER_COLORS,
  Rng,
  ScoreBreakdown,
  applyAction,
  calculateScoreBreakdown,
  chooseBotAction,
  createInitialState,
  defaultRng,
  getLegalActions,
  getPrivateState,
  getPublicState,
} from '../shared/engine';
import {
  AddBotPayload,
  ClientActionEnvelope,
  GameOverPayload,
  InactivityMode,
  LastRollInfo,
  LobbyPlayer,
  LobbyState,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PrivateQuizState,
  PublicDiscoveryEvent,
  PublicQuizState,
  PublicScoreRow,
  QUIZ_TIMER_MS,
  QuizAnswerPayload,
  QuizLevel,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_TTL_MS,
  RoomPhase,
  RoomSettingsPatch,
  ServerStatePrivatePayload,
  ServerStatePublicPayload,
  TURN_INACTIVITY_MS,
  TURN_INACTIVITY_SECONDS,
  TurnNotifyPayload,
} from '../shared/multiplayer';
import type { AnswerOption, DataStore, QuestionRecord, QuizDifficulty } from './db';
import {
  MAX_ROOMS,
  addBotSchema,
  clientActionSchema,
  quizAnswerSchema,
  roomSettingsPatchSchema,
  validatePlayerName,
} from './security';

const BOT_NAMES = ['Clara (KI)', 'Lukas (KI)', 'Sofia (KI)', 'Jonas (KI)', 'Mila (KI)', 'Ben (KI)'];
const ROOM_CODE_REGEX = /^[A-HJ-NP-Z2-9]{4}$/;

interface RoomMember {
  slotId: string;
  playerId: string | null;
  name: string;
  colorId: string;
  colorHex: string;
  colorGlyph: string;
  isBot: boolean;
  botDifficulty: BotDifficulty;
  sessionToken: string | null;
  socketId: string | null;
  connected: boolean;
}

export interface ActiveQuizInternal {
  quizId: string;
  phase: 'QUESTION' | 'RESULT';
  questionId: number;
  playerId: string;
  playerName: string;
  playerColor: string;
  cityId: string;
  cityName: string;
  frage: string;
  options: { A: string; B: string; C: string };
  correctOption: AnswerOption;
  schwierigkeit: QuizDifficulty;
  funfact: string;
  quelle: string;
  standDatum: string;
  startedAt: number;
  deadlineAt: number;
  selectedOption?: AnswerOption | null;
  isCorrect?: boolean;
}

export interface RoomRecord {
  code: string;
  phase: RoomPhase;
  hostToken: string;
  hostSocketId: string | null;
  hostConnected: boolean;
  adminSlotId: string | null;
  members: RoomMember[];
  cardsPerRegion: 2 | 3;
  startingTickets: number;
  startingActions: number;
  inactivityMode: InactivityMode;
  quizEnabled: boolean;
  quizLevel: QuizLevel;
  demoMode: boolean;
  gameState: GameState | null;
  lastRoll: LastRollInfo | null;
  lastDiscovery: PublicDiscoveryEvent | null;
  activeQuiz: ActiveQuizInternal | null;
  turnDeadlineAt: number | null;
  lastActivityAt: number;
  turnTimer: ReturnType<typeof setTimeout> | null;
  botTimer: ReturnType<typeof setTimeout> | null;
  quizTimer: ReturnType<typeof setTimeout> | null;
  rollSeq: number;
  discoverySeq: number;
  quizSeq: number;
  askedQuestionIds: Set<number>;
  matchRecorded: boolean;
  rng: Rng;
}

export interface RoomHooks {
  emitLobby: (code: string, lobby: LobbyState) => void;
  emitPublicState: (code: string, state: ServerStatePublicPayload) => void;
  emitPrivateState: (socketId: string, state: ServerStatePrivatePayload) => void;
  emitTurnNotify: (code: string, targetSocketId: string | null, payload: TurnNotifyPayload) => void;
  emitToast: (socketId: string, message: string) => void;
  emitGameOver: (code: string, payload: GameOverPayload) => void;
  evictFromRoom?: (socketId: string, code: string) => void;
}

export interface SocketBinding {
  roomCode: string;
  role: 'host' | 'player';
  slotId: string | null;
}

export interface RoomManagerOptions {
  hooks: RoomHooks;
  dataStore?: DataStore;
  rngFactory?: () => Rng;
  now?: () => number;
  botDelayMs?: number;
  turnTimeoutMs?: number;
  roomTtlMs?: number;
  quizTimeoutMs?: number;
  quizRevealMs?: number;
}

function generateToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sanitizeName(raw: unknown, fallback: string): string {
  const checked = validatePlayerName(raw);
  return checked.ok ? checked.name : fallback;
}

export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return ROOM_CODE_REGEX.test(upper) ? upper : null;
}

function pickColor(preferredId: string | undefined, usedIds: Set<string>) {
  if (preferredId) {
    const match = PLAYER_COLORS.find((c) => c.id === preferredId && !usedIds.has(c.id));
    if (match) return match;
  }
  return PLAYER_COLORS.find((c) => !usedIds.has(c.id)) ?? PLAYER_COLORS[usedIds.size % PLAYER_COLORS.length];
}

function quizLevelToMaxDifficulty(level: QuizLevel): QuizDifficulty {
  if (level === 'profi') return 3;
  if (level === 'kenner') return 2;
  return 1;
}

function toPublicQuiz(quiz: ActiveQuizInternal | null): PublicQuizState | null {
  if (!quiz) return null;
  const base: PublicQuizState = {
    quizId: quiz.quizId,
    phase: quiz.phase,
    playerId: quiz.playerId,
    playerName: quiz.playerName,
    playerColor: quiz.playerColor,
    cityId: quiz.cityId,
    cityName: quiz.cityName,
    frage: quiz.frage,
    schwierigkeit: quiz.schwierigkeit,
    deadlineAt: quiz.deadlineAt,
  };
  if (quiz.phase === 'RESULT') {
    base.selectedOption = quiz.selectedOption ?? null;
    base.correctOption = quiz.correctOption;
    base.correctAnswerText = quiz.options[quiz.correctOption];
    base.isCorrect = Boolean(quiz.isCorrect);
    base.funfact = quiz.funfact;
    base.quelle = quiz.quelle;
    base.standDatum = quiz.standDatum;
  }
  return base;
}

function toPrivateQuiz(
  quiz: ActiveQuizInternal | null,
  viewerPlayerId: string
): PrivateQuizState | null {
  if (!quiz) return null;
  const base: PrivateQuizState = {
    quizId: quiz.quizId,
    phase: quiz.phase,
    playerId: quiz.playerId,
    playerName: quiz.playerName,
    cityId: quiz.cityId,
    cityName: quiz.cityName,
    frage: quiz.frage,
    schwierigkeit: quiz.schwierigkeit,
    deadlineAt: quiz.deadlineAt,
  };
  if (quiz.phase === 'QUESTION') {
    if (viewerPlayerId === quiz.playerId) {
      base.options = { ...quiz.options };
    }
    return base;
  }
  base.selectedOption = quiz.selectedOption ?? null;
  base.correctOption = quiz.correctOption;
  base.correctAnswerText = quiz.options[quiz.correctOption];
  base.isCorrect = Boolean(quiz.isCorrect);
  base.funfact = quiz.funfact;
  base.quelle = quiz.quelle;
  base.standDatum = quiz.standDatum;
  return base;
}

function toPublicScoreRows(rows: ScoreBreakdown[]): PublicScoreRow[] {
  return rows.map((row) => ({
    playerId: row.player.id,
    name: row.player.name,
    colorHex: row.player.colorHex,
    colorGlyph: row.player.colorGlyph,
    visitedCount: row.player.visitedCityIds.length,
    visitedPoints: row.visitedPoints,
    returnBonus: row.returnBonus,
    remainingCount: row.player.targetCityIds.length,
    remainingPenalty: row.remainingPenalty,
    ticketBonus: row.ticketBonus,
    quizBonus: row.quizBonus,
    totalScore: row.totalScore,
    rank: row.rank,
    homeCityId: row.player.homeCityId,
    returnedHome: row.player.returnedHome,
  }));
}

function actionsMatch(expected: GameAction, candidate: GameAction): boolean {
  if (expected.type !== candidate.type) return false;
  switch (expected.type) {
    case 'ROLL':
    case 'END_TURN':
      return true;
    case 'MOVE':
      return (
        candidate.type === 'MOVE' &&
        expected.path.length === candidate.path.length &&
        expected.path.every((cityId, idx) => cityId === candidate.path[idx])
      );
    case 'FLY':
      return candidate.type === 'FLY' && expected.cityId === candidate.cityId;
    case 'PLAY_BLITZBESUCH':
      return (
        candidate.type === 'PLAY_BLITZBESUCH' &&
        expected.targetPlayerId === candidate.targetPlayerId
      );
    case 'PLAY_EINLADUNG':
      return (
        candidate.type === 'PLAY_EINLADUNG' &&
        expected.targetPlayerId === candidate.targetPlayerId
      );
    case 'PLAY_ZIELWECHSEL':
      return candidate.type === 'PLAY_ZIELWECHSEL' && expected.cityId === candidate.cityId;
  }
}

export function parseClientAction(envelope: unknown): GameAction | null {
  const parsed = clientActionSchema.safeParse(envelope);
  if (!parsed.success) return null;
  return parsed.data;
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly socketBindings = new Map<string, SocketBinding>();
  private readonly hooks: RoomHooks;
  private readonly dataStore: DataStore | null;
  private readonly rngFactory: () => Rng;
  private readonly now: () => number;
  private readonly botDelayMs: number;
  private readonly turnTimeoutMs: number;
  private readonly roomTtlMs: number;
  private readonly quizTimeoutMs: number;
  private readonly quizRevealMs: number;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: RoomManagerOptions) {
    this.hooks = options.hooks;
    this.dataStore = options.dataStore ?? null;
    this.rngFactory = options.rngFactory ?? (() => defaultRng);
    this.now = options.now ?? (() => Date.now());
    this.botDelayMs = options.botDelayMs ?? 900;
    this.turnTimeoutMs = options.turnTimeoutMs ?? TURN_INACTIVITY_MS;
    this.roomTtlMs = options.roomTtlMs ?? ROOM_TTL_MS;
    this.quizTimeoutMs = options.quizTimeoutMs ?? QUIZ_TIMER_MS;
    this.quizRevealMs = options.quizRevealMs ?? 3500;
  }

  startCleanupLoop(intervalMs = 60_000): void {
    if (this.cleanupTimer) return;
    this.cleanupTimer = setInterval(() => {
      this.purgeExpiredRooms();
    }, intervalMs);
    if (typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  stopAll(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
    }
  }

  purgeExpiredRooms(): number {
    const cutoff = this.now() - this.roomTtlMs;
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      if (room.lastActivityAt <= cutoff) {
        this.clearRoomTimers(room);
        for (const [socketId, binding] of this.socketBindings.entries()) {
          if (binding.roomCode === code) {
            this.socketBindings.delete(socketId);
          }
        }
        this.rooms.delete(code);
        removed += 1;
      }
    }
    return removed;
  }

  getRoom(code: string): RoomRecord | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getBinding(socketId: string): SocketBinding | undefined {
    return this.socketBindings.get(socketId);
  }

  private clearRoomTimers(room: RoomRecord): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.quizTimer) {
      clearTimeout(room.quizTimer);
      room.quizTimer = null;
    }
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 500; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        const idx = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Kein freier Raumcode verfügbar.');
  }

  private applySettingsPatch(room: RoomRecord, patch?: RoomSettingsPatch): void {
    if (!patch || typeof patch !== 'object') return;
    if (patch.cardsPerRegion === 2 || patch.cardsPerRegion === 3) {
      room.cardsPerRegion = patch.cardsPerRegion;
    }
    if (
      typeof patch.startingTickets === 'number' &&
      Number.isInteger(patch.startingTickets) &&
      patch.startingTickets >= 1 &&
      patch.startingTickets <= 6
    ) {
      room.startingTickets = patch.startingTickets;
    }
    if (patch.inactivityMode === 'bot' || patch.inactivityMode === 'skip') {
      room.inactivityMode = patch.inactivityMode;
    }
    if (typeof patch.quizEnabled === 'boolean') {
      room.quizEnabled = patch.quizEnabled;
    }
    if (patch.quizLevel === 'einsteiger' || patch.quizLevel === 'kenner' || patch.quizLevel === 'profi') {
      room.quizLevel = patch.quizLevel;
    }
    if (typeof patch.demoMode === 'boolean') {
      room.demoMode = patch.demoMode;
    }
  }

  private isRoomManager(binding: SocketBinding | undefined, room: RoomRecord): boolean {
    if (!binding || binding.roomCode !== room.code) return false;
    if (binding.role === 'host') return true;
    return (
      binding.role === 'player' &&
      binding.slotId !== null &&
      room.adminSlotId === binding.slotId
    );
  }

  private reassignAdminIfNeeded(room: RoomRecord): void {
    if (
      room.adminSlotId &&
      room.members.some((m) => !m.isBot && m.slotId === room.adminSlotId)
    ) {
      return;
    }
    room.adminSlotId = room.members.find((m) => !m.isBot)?.slotId ?? null;
  }

  buildLobbyState(room: RoomRecord): LobbyState {
    const players: LobbyPlayer[] = room.members.map((m) => ({
      slotId: m.slotId,
      playerId: m.playerId,
      name: m.name,
      colorId: m.colorId,
      colorHex: m.colorHex,
      colorGlyph: m.colorGlyph,
      isBot: m.isBot,
      botDifficulty: m.botDifficulty,
      connected: m.isBot ? true : m.connected,
    }));

    return {
      code: room.code,
      phase: room.phase,
      adminSlotId: room.adminSlotId,
      players,
      cardsPerRegion: room.cardsPerRegion,
      startingTickets: room.startingTickets,
      startingActions: room.startingActions,
      inactivityMode: room.inactivityMode,
      inactivitySeconds: TURN_INACTIVITY_SECONDS,
      quizEnabled: room.quizEnabled,
      quizLevel: room.quizLevel,
      demoMode: room.demoMode,
      hostConnected: room.hostConnected,
      updatedAt: room.lastActivityAt,
    };
  }

  buildPublicPayload(room: RoomRecord): ServerStatePublicPayload | null {
    if (!room.gameState) return null;
    const pub = getPublicState(room.gameState);
    const connectedMap: Record<string, boolean> = {};
    for (const member of room.members) {
      if (member.playerId) {
        connectedMap[member.playerId] = member.isBot ? true : member.connected;
      }
    }
    const standings = toPublicScoreRows(
      calculateScoreBreakdown(room.gameState.players, room.gameState.finisherId)
    );
    return {
      ...pub,
      roomCode: room.code,
      turnDeadlineAt: room.turnDeadlineAt,
      connectedMap,
      lastRoll: room.lastRoll,
      discovery: room.lastDiscovery,
      activeQuiz: toPublicQuiz(room.activeQuiz),
      quizEnabled: room.quizEnabled,
      quizLevel: room.quizLevel,
      demoMode: room.demoMode,
      standings,
      inactivityMode: room.inactivityMode,
    };
  }

  buildPrivatePayload(room: RoomRecord, playerId: string): ServerStatePrivatePayload | null {
    if (!room.gameState) return null;
    const priv = getPrivateState(room.gameState, playerId);
    const legalActions = room.activeQuiz ? [] : getLegalActions(room.gameState, playerId);
    return {
      ...priv,
      roomCode: room.code,
      legalActions,
      turnDeadlineAt: room.turnDeadlineAt,
      discovery: room.lastDiscovery,
      activeQuiz: toPrivateQuiz(room.activeQuiz, playerId),
      quizEnabled: room.quizEnabled,
      quizLevel: room.quizLevel,
    };
  }

  private detachSocket(socketId: string): void {
    const prev = this.socketBindings.get(socketId);
    if (!prev) return;
    this.socketBindings.delete(socketId);
    const room = this.rooms.get(prev.roomCode);
    if (!room) return;

    if (prev.role === 'host' && room.hostSocketId === socketId) {
      room.hostSocketId = null;
      room.hostConnected = false;
      this.hooks.emitLobby(room.code, this.buildLobbyState(room));
      return;
    }

    if (prev.role === 'player' && prev.slotId) {
      const member = room.members.find((m) => m.slotId === prev.slotId);
      if (member && member.socketId === socketId) {
        member.socketId = null;
        member.connected = false;
        this.hooks.emitLobby(room.code, this.buildLobbyState(room));
        const pub = this.buildPublicPayload(room);
        if (pub) this.hooks.emitPublicState(room.code, pub);
      }
    }
  }

  createRoom(socketId: string, settings?: RoomSettingsPatch) {
    this.purgeExpiredRooms();
    if (this.rooms.size >= MAX_ROOMS) {
      throw new Error(
        `Maximale Anzahl gleichzeitiger Spielräume (${MAX_ROOMS}) erreicht. Bitte später erneut versuchen.`
      );
    }

    const parsedSettings = roomSettingsPatchSchema.optional().safeParse(settings);
    const validSettings = parsedSettings.success ? parsedSettings.data : undefined;

    this.detachSocket(socketId);
    const code = this.generateUniqueCode();
    const hostToken = generateToken();
    const now = this.now();

    const room: RoomRecord = {
      code,
      phase: 'LOBBY',
      hostToken,
      hostSocketId: socketId,
      hostConnected: true,
      adminSlotId: null,
      members: [],
      cardsPerRegion: 3,
      startingTickets: 3,
      startingActions: DEFAULT_STARTING_ACTIONS,
      inactivityMode: 'bot',
      quizEnabled: false,
      quizLevel: 'einsteiger',
      demoMode: false,
      gameState: null,
      lastRoll: null,
      lastDiscovery: null,
      activeQuiz: null,
      turnDeadlineAt: null,
      lastActivityAt: now,
      turnTimer: null,
      botTimer: null,
      quizTimer: null,
      rollSeq: 0,
      discoverySeq: 0,
      quizSeq: 0,
      askedQuestionIds: new Set<number>(),
      matchRecorded: false,
      rng: this.rngFactory(),
    };
    this.applySettingsPatch(room, validSettings);

    this.rooms.set(code, room);
    this.socketBindings.set(socketId, { roomCode: code, role: 'host', slotId: null });

    const lobby = this.buildLobbyState(room);
    this.hooks.emitLobby(code, lobby);
    return { code, sessionToken: hostToken, lobby };
  }

  joinRoom(
    socketId: string,
    payload: { code: unknown; name?: unknown; color?: unknown; sessionToken?: unknown }
  ):
    | {
        ok: true;
        code: string;
        role: 'host' | 'player';
        playerId: string | null;
        slotId: string | null;
        sessionToken: string;
        lobby: LobbyState;
        reconnected: boolean;
      }
    | { ok: false; error: string } {
    const code = normalizeRoomCode(payload?.code);
    if (!code) {
      return { ok: false, error: 'Bitte einen gültigen 4-stelligen Raumcode eingeben.' };
    }
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `Raum ${code} wurde nicht gefunden oder ist abgelaufen.` };
    }

    room.lastActivityAt = this.now();

    // 1. Reconnect via Session-Token (Host oder Spieler)
    if (typeof payload.sessionToken === 'string' && payload.sessionToken.length >= 16) {
      if (safeTokenEquals(room.hostToken, payload.sessionToken)) {
        this.detachSocket(socketId);
        room.hostSocketId = socketId;
        room.hostConnected = true;
        this.socketBindings.set(socketId, { roomCode: code, role: 'host', slotId: null });
        const lobby = this.buildLobbyState(room);
        this.hooks.emitLobby(code, lobby);
        return {
          ok: true,
          code,
          role: 'host',
          playerId: null,
          slotId: null,
          sessionToken: room.hostToken,
          lobby,
          reconnected: true,
        };
      }

      const candidateToken = payload.sessionToken;
      const existing = room.members.find(
        (m) => !m.isBot && m.sessionToken && safeTokenEquals(m.sessionToken, candidateToken)
      );
      if (existing) {
        this.detachSocket(socketId);
        existing.socketId = socketId;
        existing.connected = true;
        this.socketBindings.set(socketId, {
          roomCode: code,
          role: 'player',
          slotId: existing.slotId,
        });
        const lobby = this.buildLobbyState(room);
        this.hooks.emitLobby(code, lobby);
        return {
          ok: true,
          code,
          role: 'player',
          playerId: existing.playerId,
          slotId: existing.slotId,
          sessionToken: existing.sessionToken!,
          lobby,
          reconnected: true,
        };
      }

      // Falls ein veralteter Token mitgegeben wurde, nach Spielstart nicht still neu beitreten
      if (room.phase !== 'LOBBY') {
        return { ok: false, error: 'Sitzung nicht gefunden — die Partie läuft bereits.' };
      }
    }

    // 2. Neuer Beitritt nur in der Lobby möglich
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Diese Partie läuft bereits. Kein neuer Beitritt möglich.' };
    }
    if (room.members.length >= MAX_PLAYERS) {
      return { ok: false, error: `Raum ${code} ist bereits voll (max. ${MAX_PLAYERS} Spieler).` };
    }

    const nameCheck = validatePlayerName(payload.name);
    if (!nameCheck.ok) {
      return { ok: false, error: nameCheck.error };
    }
    const name = nameCheck.name;
    const isDuplicateName = room.members.some(
      (m) => m.name.toLowerCase() === name.toLowerCase()
    );
    if (isDuplicateName) {
      return {
        ok: false,
        error: 'Dieser Spielername ist in diesem Raum bereits vergeben. Bitte wähle einen anderen.',
      };
    }

    this.detachSocket(socketId);
    const usedColors = new Set(room.members.map((m) => m.colorId));
    const color = pickColor(
      typeof payload.color === 'string' ? payload.color : undefined,
      usedColors
    );
    const slotId = `slot_${crypto.randomBytes(6).toString('hex')}`;
    const sessionToken = generateToken();

    const member: RoomMember = {
      slotId,
      playerId: null,
      name,
      colorId: color.id,
      colorHex: color.hex,
      colorGlyph: color.glyph,
      isBot: false,
      botDifficulty: 'mittel',
      sessionToken,
      socketId,
      connected: true,
    };

    room.members.push(member);
    if (!room.adminSlotId) {
      room.adminSlotId = member.slotId;
    }
    this.socketBindings.set(socketId, { roomCode: code, role: 'player', slotId });
    const lobby = this.buildLobbyState(room);
    this.hooks.emitLobby(code, lobby);

    return {
      ok: true,
      code,
      role: 'player',
      playerId: null,
      slotId,
      sessionToken,
      lobby,
      reconnected: false,
    };
  }

  syncClientAfterJoin(socketId: string, code: string): void {
    const room = this.rooms.get(code);
    if (!room || !room.gameState) return;
    const binding = this.socketBindings.get(socketId);
    if (!binding || binding.roomCode !== code) return;

    const pub = this.buildPublicPayload(room);
    if (pub) {
      this.hooks.emitPublicState(code, pub);
    }

    if (binding.role === 'player' && binding.slotId) {
      const member = room.members.find((m) => m.slotId === binding.slotId);
      if (member?.playerId) {
        const priv = this.buildPrivatePayload(room, member.playerId);
        if (priv) {
          this.hooks.emitPrivateState(socketId, priv);
        }
      }
    } else if (binding.role === 'host' && room.demoMode) {
      const viewerId = this.getDemoViewerPlayerId(room);
      if (viewerId) {
        const priv = this.buildPrivatePayload(room, viewerId);
        if (priv) {
          this.hooks.emitPrivateState(socketId, priv);
        }
      }
    }

    if (room.phase === 'PLAYING' && room.turnDeadlineAt !== null) {
      const active = room.gameState.players[room.gameState.currentPlayerIndex];
      const activeMember = room.members.find((m) => m.playerId === active.id);
      if (activeMember && !activeMember.isBot && activeMember.socketId === socketId) {
        this.hooks.emitTurnNotify(room.code, socketId, {
          playerId: active.id,
          playerName: active.name,
          colorHex: active.colorHex,
          deadlineAt: room.turnDeadlineAt,
          inactivityMode: room.inactivityMode,
        });
      }
    }

    if (room.phase === 'GAME_OVER' && room.gameState.winnerId && room.gameState.finisherId) {
      this.hooks.emitGameOver(code, {
        winnerId: room.gameState.winnerId,
        finisherId: room.gameState.finisherId,
        rounds: room.gameState.roundNumber,
        quizEnabled: room.quizEnabled,
        standings: toPublicScoreRows(
          calculateScoreBreakdown(room.gameState.players, room.gameState.finisherId)
        ),
      });
    }
  }

  addBot(socketId: string, payload: AddBotPayload): { ok: true } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) {
      return { ok: false, error: 'Nur der Host oder Raum-Admin darf Bots hinzufügen.' };
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) return { ok: false, error: 'Raum nicht gefunden.' };
    if (!this.isRoomManager(binding, room)) {
      return { ok: false, error: 'Nur der Host oder Raum-Admin darf Bots hinzufügen.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Bots können nur in der Lobby hinzugefügt werden.' };
    }
    if (room.members.length >= MAX_PLAYERS) {
      return { ok: false, error: `Maximal ${MAX_PLAYERS} Spieler erlaubt.` };
    }

    const parsed = addBotSchema.safeParse(payload);
    if (!parsed.success) {
      return { ok: false, error: 'Ungültige Bot-Konfiguration.' };
    }

    const usedNames = new Set(room.members.map((m) => m.name.toLowerCase()));
    let name: string;
    if (parsed.data.name !== undefined && parsed.data.name.trim() !== '') {
      const checked = validatePlayerName(parsed.data.name);
      if (!checked.ok) {
        return { ok: false, error: checked.error };
      }
      if (usedNames.has(checked.name.toLowerCase())) {
        return { ok: false, error: 'Dieser Bot-Name ist in diesem Raum bereits vergeben.' };
      }
      name = checked.name;
    } else {
      const availableDefault =
        BOT_NAMES.find((candidate) => !usedNames.has(candidate.toLowerCase())) ??
        `Bot ${room.members.length + 1}`;
      name = availableDefault;
    }

    const usedColors = new Set(room.members.map((m) => m.colorId));
    const color = pickColor(parsed.data.color, usedColors);

    room.members.push({
      slotId: `bot_${crypto.randomBytes(6).toString('hex')}`,
      playerId: null,
      name,
      colorId: color.id,
      colorHex: color.hex,
      colorGlyph: color.glyph,
      isBot: true,
      botDifficulty: parsed.data.botDifficulty,
      sessionToken: null,
      socketId: null,
      connected: true,
    });
    room.lastActivityAt = this.now();
    this.hooks.emitLobby(room.code, this.buildLobbyState(room));
    return { ok: true };
  }

  removeMember(socketId: string, slotId: string): { ok: true } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) {
      return { ok: false, error: 'Nur der Host oder Raum-Admin darf Teilnehmer entfernen.' };
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) return { ok: false, error: 'Raum nicht gefunden.' };
    if (!this.isRoomManager(binding, room)) {
      return { ok: false, error: 'Nur der Host oder Raum-Admin darf Teilnehmer entfernen.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Nach Spielstart können keine Spieler entfernt werden.' };
    }
    const idx = room.members.findIndex((m) => m.slotId === slotId);
    if (idx === -1) return { ok: false, error: 'Spieler nicht gefunden.' };

    const [removed] = room.members.splice(idx, 1);
    this.reassignAdminIfNeeded(room);
    room.lastActivityAt = this.now();
    this.hooks.emitLobby(room.code, this.buildLobbyState(room));
    if (removed.socketId) {
      this.socketBindings.delete(removed.socketId);
      this.hooks.emitToast(removed.socketId, 'Du wurdest aus der Lobby entfernt.');
      this.hooks.evictFromRoom?.(removed.socketId, room.code);
    }
    return { ok: true };
  }

  updateSettings(
    socketId: string,
    patch: RoomSettingsPatch
  ): { ok: true } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) {
      return { ok: false, error: 'Nur der Host oder Raum-Admin darf Einstellungen ändern.' };
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) return { ok: false, error: 'Raum nicht gefunden.' };
    if (!this.isRoomManager(binding, room)) {
      return { ok: false, error: 'Nur der Host oder Raum-Admin darf Einstellungen ändern.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Einstellungen können nur in der Lobby geändert werden.' };
    }
    this.applySettingsPatch(room, patch);
    room.lastActivityAt = this.now();
    this.hooks.emitLobby(room.code, this.buildLobbyState(room));
    return { ok: true };
  }

  startGame(socketId: string): { ok: true } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) {
      return { ok: false, error: 'Nur der Host oder Raum-Admin darf das Spiel starten.' };
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) return { ok: false, error: 'Raum nicht gefunden.' };
    if (!this.isRoomManager(binding, room)) {
      return { ok: false, error: 'Nur der Host oder Raum-Admin darf das Spiel starten.' };
    }
    if (room.members.length < MIN_PLAYERS) {
      return {
        ok: false,
        error: `Mindestens ${MIN_PLAYERS} Spieler (oder Bots) werden zum Start benötigt.`,
      };
    }

    this.clearRoomTimers(room);
    room.rng = this.rngFactory();
    const state = createInitialState(
      {
        players: room.members.map((m) => ({
          name: m.name,
          colorId: m.colorId,
          isBot: m.isBot,
          botDifficulty: m.botDifficulty,
        })),
        cardsPerRegion: room.cardsPerRegion,
        startingTickets: room.startingTickets,
        startingActions: room.startingActions,
        passAndPlayCurtain: false,
        showTargetHints: true,
      },
      room.rng
    );

    room.members.forEach((m, idx) => {
      m.playerId = state.players[idx].id;
    });
    room.gameState = state;
    room.phase = 'PLAYING';
    room.lastRoll = null;
    room.lastDiscovery = null;
    room.activeQuiz = null;
    room.askedQuestionIds.clear();
    room.matchRecorded = false;
    room.lastActivityAt = this.now();

    this.hooks.emitLobby(room.code, this.buildLobbyState(room));
    this.scheduleCurrentTurn(room);
    this.broadcastGameState(room);
    return { ok: true };
  }

  private getDemoViewerPlayerId(room: RoomRecord): string | null {
    if (!room.gameState) return null;
    const active = room.gameState.players[room.gameState.currentPlayerIndex];
    if (active && !active.isBot) return active.id;
    const firstHuman = room.gameState.players.find((p) => !p.isBot);
    return firstHuman?.id ?? active?.id ?? null;
  }

  startDemo(socketId: string): { ok: true } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding || binding.role !== 'host') {
      return { ok: false, error: 'Nur der Host darf den Demo-Modus starten.' };
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) return { ok: false, error: 'Raum nicht gefunden.' };
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Demo-Modus kann nur aus der Lobby gestartet werden.' };
    }

    const hasHuman = room.members.some((m) => !m.isBot);
    if (!hasHuman && room.members.length < MAX_PLAYERS) {
      const usedColors = new Set(room.members.map((m) => m.colorId));
      const color = pickColor(undefined, usedColors);
      room.members.unshift({
        slotId: `demo_human_${crypto.randomBytes(4).toString('hex')}`,
        playerId: null,
        name: 'Demo-Reisender',
        colorId: color.id,
        colorHex: color.hex,
        colorGlyph: color.glyph,
        isBot: false,
        botDifficulty: 'mittel',
        sessionToken: null,
        socketId: null,
        connected: true,
      });
    }

    while (room.members.length < MIN_PLAYERS) {
      const usedColors = new Set(room.members.map((m) => m.colorId));
      const color = pickColor(undefined, usedColors);
      const botIdx = room.members.filter((m) => m.isBot).length;
      room.members.push({
        slotId: `bot_${crypto.randomBytes(6).toString('hex')}`,
        playerId: null,
        name: BOT_NAMES[botIdx % BOT_NAMES.length],
        colorId: color.id,
        colorHex: color.hex,
        colorGlyph: color.glyph,
        isBot: true,
        botDifficulty: 'mittel',
        sessionToken: null,
        socketId: null,
        connected: true,
      });
    }

    room.demoMode = true;
    return this.startGame(socketId);
  }

  restartGame(socketId: string): { ok: true } | { ok: false; error: string } {
    return this.startGame(socketId);
  }

  handleClientAction(
    socketId: string,
    rawEnvelope: unknown
  ): { ok: true } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) {
      return { ok: false, error: 'Nur beigetretene Spieler dürfen Spielzüge senden.' };
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room || !room.gameState || room.phase !== 'PLAYING') {
      return { ok: false, error: 'Derzeit läuft keine aktive Partie.' };
    }

    let actorPlayerId: string | null = null;
    if (binding.role === 'player' && binding.slotId) {
      const member = room.members.find((m) => m.slotId === binding.slotId);
      actorPlayerId = member?.playerId ?? null;
    } else if (binding.role === 'host' && room.demoMode) {
      const active = room.gameState.players[room.gameState.currentPlayerIndex];
      if (!active || active.isBot) {
        return { ok: false, error: 'Bitte warte — gerade ist ein Bot am Zug.' };
      }
      actorPlayerId = active.id;
    } else {
      return { ok: false, error: 'Nur beigetretene Spieler dürfen Spielzüge senden.' };
    }

    if (room.activeQuiz) {
      const msg = 'Bitte zuerst das laufende Weltwissen-Quiz abschließen.';
      this.hooks.emitToast(socketId, msg);
      return { ok: false, error: msg };
    }

    if (!actorPlayerId) {
      return { ok: false, error: 'Spielerprofil nicht gefunden.' };
    }

    const action = parseClientAction(rawEnvelope);
    if (!action) {
      this.hooks.emitToast(socketId, 'Ungültiges Aktionsformat.');
      return { ok: false, error: 'Ungültiges Aktionsformat.' };
    }

    // Serverseitige Prüfung über getLegalActions (einzige Wahrheit)
    const legal = getLegalActions(room.gameState, actorPlayerId);
    const isLegal = legal.some((candidate) => actionsMatch(candidate, action));
    if (!isLegal) {
      const msg = 'Diese Aktion ist aktuell nicht erlaubt.';
      this.hooks.emitToast(socketId, msg);
      return { ok: false, error: msg };
    }

    return this.commitEngineAction(room, action, socketId);
  }

  private pickQuizQuestion(room: RoomRecord, cityId: string): QuestionRecord | null {
    if (!this.dataStore) return null;
    const maxDiff = quizLevelToMaxDifficulty(room.quizLevel);
    const primary = this.dataStore.questions.listActiveForCityAndLevel(cityId, maxDiff);
    const fallbackCity =
      primary.length > 0 ? primary : this.dataStore.questions.listActiveForCityAndLevel(cityId, 3);
    if (fallbackCity.length === 0) return null;

    const fresh = fallbackCity.filter((q) => !room.askedQuestionIds.has(q.id));
    const pool = fresh.length > 0 ? fresh : fallbackCity;
    const idx = Math.floor(room.rng.next() * pool.length) % pool.length;
    return pool[idx] ?? pool[0];
  }

  private enrichDiscovery(cityId: string, base: PublicDiscoveryEvent): PublicDiscoveryEvent {
    const dbFact = this.dataStore?.cityFacts.getByCityId(cityId);
    if (dbFact && dbFact.aktiv === 1) {
      return {
        ...base,
        factOverride: dbFact.fact,
        landmarkOverride: dbFact.landmark,
        quelleUrl: dbFact.quelle_url || undefined,
        standDatum: dbFact.stand_datum || undefined,
      };
    }
    return base;
  }

  private persistMatchIfNeeded(room: RoomRecord): void {
    if (room.demoMode || room.matchRecorded || !this.dataStore || !room.gameState) return;
    if (!room.gameState.winnerId || !room.gameState.finisherId) return;
    room.matchRecorded = true;

    const standings = calculateScoreBreakdown(room.gameState.players, room.gameState.finisherId);
    const winnerName = standings[0]?.player.name ?? 'Unbekannt';
    const createdAt = new Date(this.now()).toISOString();

    this.dataStore.highscores.recordMatch(
      {
        id: `partie_${crypto.randomUUID()}`,
        room_code: room.code,
        player_count: room.gameState.players.length,
        rounds: room.gameState.roundNumber,
        winner_name: winnerName,
        quiz_enabled: room.quizEnabled ? 1 : 0,
        quiz_level: room.quizEnabled ? room.quizLevel : null,
        created_at: createdAt,
      },
      standings.map((row) => ({
        player_name: row.player.name,
        score: row.totalScore,
        quiz_bonus: row.quizBonus,
        visited_count: row.player.visitedCityIds.length,
        returned_home: row.player.returnedHome ? 1 : 0,
        rank: row.rank,
      }))
    );
  }

  private startQuizForVisit(room: RoomRecord, playerId: string, cityId: string): boolean {
    if (!room.quizEnabled || !room.gameState || room.gameState.winnerId) return false;
    const player = room.gameState.players.find((p) => p.id === playerId);
    if (!player || player.isBot) return false;

    const question = this.pickQuizQuestion(room, cityId);
    if (!question) return false;

    this.clearRoomTimers(room);
    room.turnDeadlineAt = null;
    room.quizSeq += 1;
    room.askedQuestionIds.add(question.id);

    const startedAt = this.now();
    const deadlineAt = startedAt + this.quizTimeoutMs;
    const quizId = `quiz_${room.quizSeq}`;

    room.activeQuiz = {
      quizId,
      phase: 'QUESTION',
      questionId: question.id,
      playerId: player.id,
      playerName: player.name,
      playerColor: player.colorHex,
      cityId,
      cityName: CITY_BY_ID[cityId]?.name ?? cityId,
      frage: question.frage,
      options: {
        A: question.antwort_a,
        B: question.antwort_b,
        C: question.antwort_c,
      },
      correctOption: question.richtig,
      schwierigkeit: question.schwierigkeit,
      funfact: question.funfact,
      quelle: question.quelle,
      standDatum: question.stand_datum,
      startedAt,
      deadlineAt,
    };

    room.quizTimer = setTimeout(() => {
      room.quizTimer = null;
      this.resolveActiveQuiz(room, quizId, null);
    }, this.quizTimeoutMs);
    if (typeof room.quizTimer.unref === 'function') {
      room.quizTimer.unref();
    }
    return true;
  }

  submitQuizAnswer(
    socketId: string,
    payload: QuizAnswerPayload
  ): { ok: true; isCorrect: boolean } | { ok: false; error: string } {
    const parsed = quizAnswerSchema.safeParse(payload);
    if (!parsed.success) {
      return { ok: false, error: 'Ungültiges Quiz-Antwortformat.' };
    }

    const binding = this.socketBindings.get(socketId);
    if (!binding) {
      return { ok: false, error: 'Nur teilnehmende Spieler dürfen Quizantworten senden.' };
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room || !room.gameState || room.phase !== 'PLAYING' || !room.activeQuiz) {
      return { ok: false, error: 'Derzeit ist kein Quiz aktiv.' };
    }
    if (binding.role === 'player' && binding.slotId) {
      const member = room.members.find((m) => m.slotId === binding.slotId);
      if (!member || !member.playerId || member.playerId !== room.activeQuiz.playerId) {
        return { ok: false, error: 'Nur der aktive Spieler darf diese Frage beantworten.' };
      }
    } else if (!(binding.role === 'host' && room.demoMode)) {
      return { ok: false, error: 'Nur teilnehmende Spieler dürfen Quizantworten senden.' };
    }
    if (room.activeQuiz.phase !== 'QUESTION' || room.activeQuiz.quizId !== parsed.data.quizId) {
      return { ok: false, error: 'Diese Quizfrage wurde bereits abgeschlossen.' };
    }

    const res = this.resolveActiveQuiz(room, parsed.data.quizId, parsed.data.option);
    return { ok: true, isCorrect: res };
  }

  private resolveActiveQuiz(
    room: RoomRecord,
    expectedQuizId: string,
    selectedOption: AnswerOption | null
  ): boolean {
    const quiz = room.activeQuiz;
    if (!quiz || quiz.quizId !== expectedQuizId || quiz.phase !== 'QUESTION' || !room.gameState) {
      return false;
    }

    if (room.quizTimer) {
      clearTimeout(room.quizTimer);
      room.quizTimer = null;
    }

    const isCorrect = selectedOption !== null && selectedOption === quiz.correctOption;
    const durationMs = selectedOption === null ? null : Math.max(0, this.now() - quiz.startedAt);

    this.dataStore?.stats.logAnswer({
      frage_id: quiz.questionId,
      city_id: quiz.cityId,
      richtig_beantwortet: isCorrect,
      dauer_ms: durationMs,
    });

    const seq = room.gameState.eventSeq + 1;
    const quizLogEntry: LogEntry = {
      id: `log_${seq}`,
      turn: room.gameState.roundNumber,
      playerName: quiz.playerName,
      playerColor: quiz.playerColor,
      kind: 'system',
      text: isCorrect
        ? `beantwortet das Weltwissen-Quiz zu ${quiz.cityName} richtig (+1 Bonuspunkt)!`
        : selectedOption === null
        ? `verpasst das Zeitlimit beim Quiz zu ${quiz.cityName} (kein Abzug).`
        : `liegt beim Quiz zu ${quiz.cityName} daneben (kein Abzug).`,
    };

    const updatedPlayers = room.gameState.players.map((p) =>
      p.id === quiz.playerId && isCorrect
        ? { ...p, quizBonus: (p.quizBonus ?? 0) + 1 }
        : p
    );

    room.gameState = {
      ...room.gameState,
      players: updatedPlayers,
      logs: [quizLogEntry, ...room.gameState.logs].slice(0, 60),
      eventSeq: seq,
    };

    quiz.phase = 'RESULT';
    quiz.selectedOption = selectedOption;
    quiz.isCorrect = isCorrect;
    quiz.deadlineAt = this.now() + this.quizRevealMs;
    room.lastActivityAt = this.now();

    this.broadcastGameState(room);

    room.quizTimer = setTimeout(() => {
      room.quizTimer = null;
      if (!room.activeQuiz || room.activeQuiz.quizId !== expectedQuizId) return;
      room.activeQuiz = null;
      if (room.phase === 'PLAYING' && room.gameState && !room.gameState.winnerId) {
        this.scheduleCurrentTurn(room);
      }
      this.broadcastGameState(room);
    }, this.quizRevealMs);
    if (typeof room.quizTimer.unref === 'function') {
      room.quizTimer.unref();
    }

    return isCorrect;
  }

  private commitEngineAction(
    room: RoomRecord,
    action: GameAction,
    actorSocketId: string | null
  ): { ok: true } | { ok: false; error: string } {
    if (!room.gameState) return { ok: false, error: 'Kein Spielzustand vorhanden.' };

    const prev = room.gameState;
    const actingPlayer = prev.players[prev.currentPlayerIndex];
    const { state: next, events } = applyAction(prev, action, room.rng);

    const rejected = events.find((e) => e.type === 'ACTION_REJECTED');
    if (rejected && rejected.type === 'ACTION_REJECTED') {
      if (actorSocketId) this.hooks.emitToast(actorSocketId, rejected.reason);
      return { ok: false, error: rejected.reason };
    }

    room.gameState = next;
    room.lastActivityAt = this.now();

    let discovery: PublicDiscoveryEvent | null = null;
    let quizTargetVisit: { playerId: string; cityId: string } | null = null;

    for (const ev of events) {
      if (ev.type === 'ROLLED') {
        room.rollSeq += 1;
        room.lastRoll = {
          playerId: ev.playerId,
          playerName: actingPlayer.name,
          value: ev.value,
          hasMoves: ev.hasMoves,
          seq: room.rollSeq,
        };
      } else if (ev.type === 'CITY_VISITED') {
        room.discoverySeq += 1;
        const visitor = next.players.find((p) => p.id === ev.playerId) ?? actingPlayer;
        discovery = this.enrichDiscovery(ev.cityId, {
          id: `disc_${room.discoverySeq}`,
          playerId: ev.playerId,
          playerName: visitor.name,
          playerColor: visitor.colorHex,
          cityId: ev.cityId,
          isHomeReturn: false,
          remainingTargets: ev.remainingTargets,
          timestamp: this.now(),
        });
        quizTargetVisit = { playerId: ev.playerId, cityId: ev.cityId };
      } else if (ev.type === 'HOME_RETURNED') {
        room.discoverySeq += 1;
        discovery = this.enrichDiscovery(ev.cityId, {
          id: `disc_${room.discoverySeq}`,
          playerId: ev.playerId,
          playerName: actingPlayer.name,
          playerColor: actingPlayer.colorHex,
          cityId: ev.cityId,
          isHomeReturn: true,
          remainingTargets: 0,
          timestamp: this.now(),
        });
      }
    }
    if (discovery) {
      room.lastDiscovery = discovery;
    }

    if (next.winnerId && next.finisherId) {
      this.clearRoomTimers(room);
      room.phase = 'GAME_OVER';
      room.activeQuiz = null;
      room.turnDeadlineAt = null;
      this.persistMatchIfNeeded(room);
      this.broadcastGameState(room);
      this.hooks.emitLobby(room.code, this.buildLobbyState(room));
      this.hooks.emitGameOver(room.code, {
        winnerId: next.winnerId,
        finisherId: next.finisherId,
        rounds: next.roundNumber,
        quizEnabled: room.quizEnabled,
        standings: toPublicScoreRows(
          calculateScoreBreakdown(next.players, next.finisherId)
        ),
      });
      return { ok: true };
    }

    if (quizTargetVisit) {
      const quizStarted = this.startQuizForVisit(
        room,
        quizTargetVisit.playerId,
        quizTargetVisit.cityId
      );
      if (quizStarted) {
        this.broadcastGameState(room);
        return { ok: true };
      }
    }

    // Zugende oder Phase gewechselt: Timer aktualisieren / Bot triggern
    const turnChanged = events.some((e: GameEvent) => e.type === 'TURN_ENDED');
    if (turnChanged || next.turnStep === 'MOVING') {
      this.scheduleCurrentTurn(room);
    }

    this.broadcastGameState(room);
    return { ok: true };
  }

  private scheduleCurrentTurn(room: RoomRecord): void {
    this.clearRoomTimers(room);
    if (!room.gameState || room.phase !== 'PLAYING' || room.gameState.winnerId) {
      room.turnDeadlineAt = null;
      return;
    }

    const active = room.gameState.players[room.gameState.currentPlayerIndex];
    const member = room.members.find((m) => m.playerId === active.id);

    if (active.isBot) {
      room.turnDeadlineAt = null;
      const delay = room.gameState.turnStep === 'MOVING' ? this.botDelayMs + 120 : this.botDelayMs;
      room.botTimer = setTimeout(() => {
        room.botTimer = null;
        if (!room.gameState || room.phase !== 'PLAYING' || room.gameState.winnerId) return;
        const curr = room.gameState.players[room.gameState.currentPlayerIndex];
        if (!curr || curr.id !== active.id) return;
        const botAction = chooseBotAction(room.gameState, curr.id, room.rng);
        this.commitEngineAction(room, botAction, null);
      }, delay);
      if (typeof room.botTimer.unref === 'function') {
        room.botTimer.unref();
      }
      return;
    }

    // Menschlicher Spieler: 90s Inaktivitäts-Timeout starten
    const deadlineAt = this.now() + this.turnTimeoutMs;
    room.turnDeadlineAt = deadlineAt;

    this.hooks.emitTurnNotify(room.code, member?.socketId ?? null, {
      playerId: active.id,
      playerName: active.name,
      colorHex: active.colorHex,
      deadlineAt,
      inactivityMode: room.inactivityMode,
    });

    room.turnTimer = setTimeout(() => {
      room.turnTimer = null;
      this.handleInactivityTimeout(room.code, active.id);
    }, this.turnTimeoutMs);
    if (typeof room.turnTimer.unref === 'function') {
      room.turnTimer.unref();
    }
  }

  handleInactivityTimeout(roomCode: string, expectedPlayerId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room || !room.gameState || room.phase !== 'PLAYING' || room.gameState.winnerId) return;
    const active = room.gameState.players[room.gameState.currentPlayerIndex];
    if (!active || active.id !== expectedPlayerId) return;

    if (room.inactivityMode === 'skip') {
      this.commitEngineAction(room, { type: 'END_TURN' }, null);
      return;
    }

    // Bot übernimmt genau den restlichen Zug dieses Spielers
    for (let step = 0; step < 3; step++) {
      if (!room.gameState || room.phase !== 'PLAYING' || room.gameState.winnerId) break;
      const curr = room.gameState.players[room.gameState.currentPlayerIndex];
      if (!curr || curr.id !== expectedPlayerId) break;
      const action = chooseBotAction(room.gameState, expectedPlayerId, room.rng);
      const res = this.commitEngineAction(room, action, null);
      if (!res.ok) break;
    }
  }

  private broadcastGameState(room: RoomRecord): void {
    const pub = this.buildPublicPayload(room);
    if (!pub) return;
    this.hooks.emitPublicState(room.code, pub);

    for (const member of room.members) {
      if (!member.isBot && member.connected && member.socketId && member.playerId) {
        const priv = this.buildPrivatePayload(room, member.playerId);
        if (priv) {
          this.hooks.emitPrivateState(member.socketId, priv);
        }
      }
    }

    if (room.demoMode && room.hostSocketId && room.hostConnected) {
      const demoViewerId = this.getDemoViewerPlayerId(room);
      if (demoViewerId) {
        const priv = this.buildPrivatePayload(room, demoViewerId);
        if (priv) {
          this.hooks.emitPrivateState(room.hostSocketId, priv);
        }
      }
    }
  }

  leaveRoom(socketId: string): void {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return;
    const room = this.rooms.get(binding.roomCode);
    this.socketBindings.delete(socketId);
    if (!room) return;

    if (binding.role === 'host') {
      if (room.hostSocketId === socketId) {
        room.hostSocketId = null;
        room.hostConnected = false;
        this.hooks.emitLobby(room.code, this.buildLobbyState(room));
      }
      return;
    }

    const idx = room.members.findIndex((m) => m.slotId === binding.slotId);
    if (idx === -1) return;

    if (room.phase === 'LOBBY') {
      room.members.splice(idx, 1);
      this.reassignAdminIfNeeded(room);
    } else {
      room.members[idx].socketId = null;
      room.members[idx].connected = false;
    }
    room.lastActivityAt = this.now();
    this.hooks.emitLobby(room.code, this.buildLobbyState(room));
    const pub = this.buildPublicPayload(room);
    if (pub) this.hooks.emitPublicState(room.code, pub);
  }

  handleDisconnect(socketId: string): void {
    this.detachSocket(socketId);
  }
}

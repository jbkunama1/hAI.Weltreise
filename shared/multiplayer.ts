import type {
  ActionCardType,
  BotDifficulty,
  GameAction,
  PrivateGameState,
  PublicGameState,
} from './engine';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
export const ROOM_TTL_MS = 30 * 60 * 1000;
export const TURN_INACTIVITY_MS = 90 * 1000;
export const TURN_INACTIVITY_SECONDS = 90;
export const QUIZ_TIMER_MS = 15 * 1000;
export const QUIZ_TIMER_SECONDS = 15;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

export type InactivityMode = 'bot' | 'skip';
export type RoomPhase = 'LOBBY' | 'PLAYING' | 'GAME_OVER';
export type QuizLevel = 'einsteiger' | 'kenner' | 'profi';

export interface LobbyPlayer {
  slotId: string;
  playerId: string | null;
  name: string;
  colorId: string;
  colorHex: string;
  colorGlyph: string;
  isBot: boolean;
  botDifficulty: BotDifficulty;
  connected: boolean;
}

export interface LobbyState {
  code: string;
  phase: RoomPhase;
  adminSlotId: string | null;
  players: LobbyPlayer[];
  cardsPerRegion: 2 | 3;
  startingTickets: number;
  startingActions: number;
  inactivityMode: InactivityMode;
  inactivitySeconds: number;
  quizEnabled: boolean;
  quizLevel: QuizLevel;
  demoMode: boolean;
  hostConnected: boolean;
  updatedAt: number;
}

export interface PublicScoreRow {
  playerId: string;
  name: string;
  colorHex: string;
  colorGlyph: string;
  visitedCount: number;
  visitedPoints: number;
  returnBonus: number;
  remainingCount: number;
  remainingPenalty: number;
  ticketBonus: number;
  quizBonus: number;
  totalScore: number;
  rank: number;
  homeCityId: string;
  returnedHome: boolean;
}

export interface PublicDiscoveryEvent {
  id: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  cityId: string;
  isHomeReturn: boolean;
  remainingTargets: number;
  timestamp: number;
  factOverride?: string;
  landmarkOverride?: string;
  quelleUrl?: string;
  standDatum?: string;
}

export interface PublicQuizState {
  quizId: string;
  phase: 'QUESTION' | 'RESULT';
  playerId: string;
  playerName: string;
  playerColor: string;
  cityId: string;
  cityName: string;
  frage: string;
  schwierigkeit: 1 | 2 | 3;
  deadlineAt: number;
  selectedOption?: 'A' | 'B' | 'C' | null;
  correctOption?: 'A' | 'B' | 'C';
  correctAnswerText?: string;
  isCorrect?: boolean;
  funfact?: string;
  quelle?: string;
  standDatum?: string;
}

export interface PrivateQuizState {
  quizId: string;
  phase: 'QUESTION' | 'RESULT';
  playerId: string;
  playerName: string;
  cityId: string;
  cityName: string;
  frage: string;
  schwierigkeit: 1 | 2 | 3;
  deadlineAt: number;
  // Nur für das aktive Quiz-Handy während phase === 'QUESTION':
  options?: { A: string; B: string; C: string };
  selectedOption?: 'A' | 'B' | 'C' | null;
  correctOption?: 'A' | 'B' | 'C';
  correctAnswerText?: string;
  isCorrect?: boolean;
  funfact?: string;
  quelle?: string;
  standDatum?: string;
}

export interface LastRollInfo {
  playerId: string;
  playerName: string;
  value: number;
  hasMoves: boolean;
  seq: number;
}

export interface TurnNotifyPayload {
  playerId: string;
  playerName: string;
  colorHex: string;
  deadlineAt: number;
  inactivityMode: InactivityMode;
}

export interface GameOverPayload {
  winnerId: string;
  finisherId: string;
  rounds: number;
  quizEnabled: boolean;
  standings: PublicScoreRow[];
}

export interface ServerStatePublicPayload extends PublicGameState {
  roomCode: string;
  turnDeadlineAt: number | null;
  connectedMap: Record<string, boolean>;
  lastRoll: LastRollInfo | null;
  discovery: PublicDiscoveryEvent | null;
  activeQuiz: PublicQuizState | null;
  quizEnabled: boolean;
  quizLevel: QuizLevel;
  demoMode: boolean;
  standings: PublicScoreRow[];
  inactivityMode: InactivityMode;
}

export interface ServerStatePrivatePayload extends PrivateGameState {
  roomCode: string;
  legalActions: GameAction[];
  turnDeadlineAt: number | null;
  discovery: PublicDiscoveryEvent | null;
  activeQuiz: PrivateQuizState | null;
  quizEnabled: boolean;
  quizLevel: QuizLevel;
}

export interface ClientActionEnvelope {
  type: GameAction['type'];
  payload?: Record<string, unknown>;
}

export interface RoomCreateAck {
  ok: boolean;
  error?: string;
  code?: string;
  sessionToken?: string;
  lobby?: LobbyState;
}

export interface RoomJoinPayload {
  code: string;
  name?: string;
  color?: string;
  sessionToken?: string;
}

export interface RoomJoinAck {
  ok: boolean;
  error?: string;
  code?: string;
  role?: 'host' | 'player';
  playerId?: string | null;
  slotId?: string | null;
  sessionToken?: string;
  lobby?: LobbyState;
  reconnected?: boolean;
}

export interface BasicAck {
  ok: boolean;
  error?: string;
}

export interface RoomSettingsPatch {
  cardsPerRegion?: 2 | 3;
  startingTickets?: number;
  inactivityMode?: InactivityMode;
  quizEnabled?: boolean;
  quizLevel?: QuizLevel;
  demoMode?: boolean;
}

export interface AddBotPayload {
  name?: string;
  botDifficulty: BotDifficulty;
  color?: string;
}

export interface QuizAnswerPayload {
  quizId: string;
  option: 'A' | 'B' | 'C';
}

export interface ClientToServerEvents {
  'room:create': (
    settings: RoomSettingsPatch | undefined,
    ack?: (res: RoomCreateAck) => void
  ) => void;
  'room:join': (payload: RoomJoinPayload, ack?: (res: RoomJoinAck) => void) => void;
  'room:addBot': (payload: AddBotPayload, ack?: (res: BasicAck) => void) => void;
  'room:removePlayer': (payload: { slotId: string }, ack?: (res: BasicAck) => void) => void;
  'room:updateSettings': (payload: RoomSettingsPatch, ack?: (res: BasicAck) => void) => void;
  'room:startDemo': (ack?: (res: BasicAck) => void) => void;
  'game:start': (ack?: (res: BasicAck) => void) => void;
  'game:restart': (ack?: (res: BasicAck) => void) => void;
  action: (payload: ClientActionEnvelope, ack?: (res: BasicAck) => void) => void;
  'quiz:answer': (payload: QuizAnswerPayload, ack?: (res: BasicAck) => void) => void;
  'room:leave': (ack?: (res: BasicAck) => void) => void;
}

export interface ServerToClientEvents {
  'lobby:update': (lobby: LobbyState) => void;
  'state:public': (state: ServerStatePublicPayload) => void;
  'state:private': (state: ServerStatePrivatePayload) => void;
  'turn:notify': (payload: TurnNotifyPayload) => void;
  'error:toast': (payload: { message: string }) => void;
  'game:over': (payload: GameOverPayload) => void;
}

export type { ActionCardType };

export function normalizePublicBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function buildPlayJoinUrl(baseUrl: string, roomCode?: string): string {
  const normalizedBase =
    normalizePublicBaseUrl(baseUrl) ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const cleanCode =
    typeof roomCode === 'string'
      ? roomCode
          .trim()
          .toUpperCase()
          .replace(/[^A-HJ-NP-Z2-9]/g, '')
          .slice(0, ROOM_CODE_LENGTH)
      : '';
  return cleanCode.length === ROOM_CODE_LENGTH
    ? `${normalizedBase}/play?code=${cleanCode}`
    : `${normalizedBase}/play`;
}

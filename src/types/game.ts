export type Region = 'red' | 'green' | 'orange';

export type ActionCardType = 'besuch' | 'einladung' | 'kartentausch';

export type BotDifficulty = 'leicht' | 'mittel' | 'taktisch';

export type GamePhase = 'TITLE_MENU' | 'HANDOFF' | 'PLAYING' | 'GAME_OVER';

export type TurnStep =
  | 'CHOOSE_ACTION' // Before rolling: can roll die, use flight ticket (if at airport), or play action card
  | 'MOVING' // After rolling: must click a highlighted destination city
  | 'FLIGHT_SELECT' // Selecting a destination airport via flight ticket
  | 'ACTION_BESUCH' // Selecting an opponent to visit
  | 'ACTION_EINLADUNG' // Selecting an opponent to invite to your city
  | 'ACTION_TAUSCH' // Selecting one of your unvisited city cards to swap
  | 'ANIMATING'; // Brief settling pause for bot / pawn movement

export interface City {
  id: string;
  name: string;
  country: string;
  continent: string;
  region: Region;
  lon: number;
  lat: number;
  grid: string; // e.g. "D2" matching map grid frame
  isAirport?: boolean;
  labelOffset?: [number, number]; // Fine-tuned SVG label placement [dx, dy]
  labelAnchor?: 'start' | 'middle' | 'end';
  fact: string; // Classic Ravensburger-style Reiseführer info on card back
  landmark: string;
}

export interface RouteEdge {
  from: string;
  to: string;
  isSea?: boolean;
  isDateline?: boolean; // Wraps across Pacific edge
}

export interface PlayerColorSpec {
  id: string;
  label: string;
  hex: string;
  lightHex: string;
  glyph: string; // Non-hue-only shape symbol
}

export interface Player {
  id: string;
  name: string;
  colorId: string;
  colorHex: string;
  colorGlyph: string;
  isBot: boolean;
  botDifficulty: BotDifficulty;
  currentCityId: string;
  homeCityId: string;
  targetCityIds: string[]; // Remaining unvisited mandatory destination cities
  visitedCityIds: string[]; // Successfully visited destination cities (card laid down)
  flightTickets: number;
  actionCards: ActionCardType[];
  allTargetsCompleted: boolean;
  returnedHome: boolean;
  turnsTaken: number;
  flightsUsed: number;
  actionsUsed: number;
}

export interface PlayerConfig {
  name: string;
  colorId: string;
  isBot: boolean;
  botDifficulty: BotDifficulty;
}

export interface GameConfig {
  players: PlayerConfig[];
  cardsPerRegion: 2 | 3; // 2 = Kurzreise (6 Ziele), 3 = Klassisch (9 Ziele)
  startingTickets: number;
  startingActions: number;
  passAndPlayCurtain: boolean;
  showTargetHints: boolean;
}

export interface MoveOption {
  cityId: string;
  path: string[]; // Full city sequence including start and destination
  steps: number;
  viaFlight?: boolean;
}

export interface DiscoveredCityEvent {
  playerId: string;
  playerName: string;
  playerColor: string;
  city: City;
  isHomeReturn: boolean;
  remainingTargets: number;
  wasPassThrough?: boolean;
}

export interface LogEntry {
  id: string;
  turn: number;
  playerName: string;
  playerColor: string;
  text: string;
  kind: 'roll' | 'move' | 'visit' | 'flight' | 'action' | 'win' | 'system';
}

export interface SavedGameState {
  version: 1;
  config: GameConfig;
  players: Player[];
  currentPlayerIndex: number;
  roundNumber: number;
  turnStep: TurnStep;
  diceValue: number | null;
  deckByRegion: Record<Region, string[]>;
  winnerId: string | null;
  finisherId: string | null;
  logs: LogEntry[];
  actionDeck: ActionCardType[];
  flightTicketPool: number;
}

export interface ScoreBreakdown {
  player: Player;
  visitedPoints: number; // +1 per besuchtes Ziel
  returnBonus: number; // +3 für erste Rückkehr zum Heimatort
  remainingPenalty: number; // -1 pro noch offene Zielkarte
  ticketBonus: number; // 0 (or optional tie-breaker)
  totalScore: number;
  rank: number;
}

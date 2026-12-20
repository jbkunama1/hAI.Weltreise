export type Region = 'red' | 'green' | 'orange';

export type ActionCardType = 'blitzbesuch' | 'einladung' | 'zielwechsel';

export type BotDifficulty = 'leicht' | 'mittel' | 'taktisch';

export type GamePhase = 'TITLE_MENU' | 'HANDOFF' | 'PLAYING' | 'GAME_OVER';

export type TurnStep =
  | 'CHOOSE_ACTION' // Vor dem Würfeln: würfeln, Flugticket nutzen (am Flughafen) oder Aktionskarte spielen
  | 'MOVING' // Nach dem Würfeln: Zielstadt auf dem Spielplan wählen
  | 'FLIGHT_SELECT' // Zielflughafen für Flugticket wählen
  | 'ACTION_BLITZBESUCH' // Mitspieler für Blitzbesuch wählen
  | 'ACTION_EINLADUNG' // Mitspieler für Einladung wählen
  | 'ACTION_ZIELWECHSEL'; // Eigene Zielkarte zum Tauschen wählen

export interface Rng {
  next(): number; // Liefert Pseudozufallszahl im Intervall [0, 1)
}

export interface City {
  id: string;
  name: string;
  country: string;
  continent: string;
  region: Region;
  lon: number;
  lat: number;
  grid: string; // z. B. "D2" passend zum Atlas-Rahmen
  isAirport?: boolean;
  labelOffset?: [number, number]; // Feinjustierung SVG-Label [dx, dy]
  labelAnchor?: 'start' | 'middle' | 'end';
  fact: string; // Kurzer Reiseführer-Fakt auf der Kartenrückseite
  landmark: string;
}

export interface RouteEdge {
  from: string;
  to: string;
  isSea?: boolean;
  isDateline?: boolean; // Route quert die Pazifik-Datumsgrenze
}

export interface PlayerColorSpec {
  id: string;
  label: string;
  hex: string;
  lightHex: string;
  glyph: string; // Zusätzliches Formsymbol für Farbsehschwäche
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
  targetCityIds: string[]; // Noch offene, geheime Pflichtziele
  visitedCityIds: string[]; // Bereits besuchte Pflichtziele
  flightTickets: number;
  actionCards: ActionCardType[];
  allTargetsCompleted: boolean;
  returnedHome: boolean;
  turnsTaken: number;
  flightsUsed: number;
  actionsUsed: number;
  quizBonus?: number;
}

export interface PublicPlayerState {
  id: string;
  name: string;
  colorId: string;
  colorHex: string;
  colorGlyph: string;
  isBot: boolean;
  botDifficulty: BotDifficulty;
  currentCityId: string;
  homeCityId: string;
  targetCount: number; // Nur Anzahl, keine geheimen Zielstädte
  visitedCityIds: string[];
  flightTickets: number;
  actionCardCount: number; // Nur Anzahl, keine konkreten Karten
  allTargetsCompleted: boolean;
  returnedHome: boolean;
  turnsTaken: number;
  flightsUsed: number;
  actionsUsed: number;
  quizBonus?: number;
}

export interface PlayerConfig {
  name: string;
  colorId: string;
  isBot: boolean;
  botDifficulty: BotDifficulty;
}

export interface GameConfig {
  players: PlayerConfig[];
  cardsPerRegion: 2 | 3; // 2 = Kurzreise (5 Ziele + Start/Ziel), 3 = Klassisch (8 Ziele + Start/Ziel)
  startingTickets: number;
  startingActions: number;
  passAndPlayCurtain: boolean;
  showTargetHints: boolean;
}

export interface MoveOption {
  cityId: string;
  path: string[]; // Vollständige Stadtsequenz inkl. Start- und Zielstadt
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
}

export interface LogEntry {
  id: string;
  turn: number;
  playerName: string;
  playerColor: string;
  text: string;
  kind: 'roll' | 'move' | 'visit' | 'flight' | 'action' | 'win' | 'system';
}

export interface GameState {
  version: 1;
  config: GameConfig;
  players: Player[];
  currentPlayerIndex: number;
  roundNumber: number;
  turnStep: TurnStep;
  diceValue: number | null;
  deckByRegion: Record<Region, string[]>;
  winnerId: string | null; // Spieler mit höchster Punktzahl (laut calculateScoreBreakdown)
  finisherId: string | null; // Erster Spieler, der alle Ziele erledigt und nach Hause zurückkehrt
  logs: LogEntry[];
  actionDeck: ActionCardType[];
  flightTicketPool: number;
  eventSeq: number; // Deterministischer Zähler für Log-IDs (ohne Date.now/Math.random)
}

export interface PublicGameState {
  version: 1;
  config: GameConfig;
  players: PublicPlayerState[];
  currentPlayerIndex: number;
  roundNumber: number;
  turnStep: TurnStep;
  diceValue: number | null;
  winnerId: string | null;
  finisherId: string | null;
  logs: LogEntry[];
  flightTicketPool: number;
}

export interface PrivateGameState extends PublicGameState {
  viewerPlayerId: string;
  targetCityIds: string[];
  actionCards: ActionCardType[];
}

export interface ScoreBreakdown {
  player: Player;
  visitedPoints: number; // +2 pro besuchter Zielstadt
  returnBonus: number; // +4 für erste Rückkehr zum Heimatort, +2 für weitere Rückkehr
  remainingPenalty: number; // -1 pro noch offener Zielkarte
  ticketBonus: number; // +1 pro ungenutztem Flugticket
  quizBonus: number; // +1 pro richtig beantworteter Quizfrage
  totalScore: number;
  rank: number;
}

export type GameAction =
  | { type: 'ROLL' }
  | { type: 'MOVE'; path: string[] }
  | { type: 'FLY'; cityId: string }
  | { type: 'PLAY_BLITZBESUCH'; targetPlayerId: string }
  | { type: 'PLAY_EINLADUNG'; targetPlayerId: string }
  | { type: 'PLAY_ZIELWECHSEL'; cityId: string }
  | { type: 'END_TURN' };

export type GameEvent =
  | { type: 'ROLLED'; playerId: string; value: number; hasMoves: boolean }
  | {
      type: 'MOVED';
      playerId: string;
      fromCityId: string;
      toCityId: string;
      path: string[];
      steps: number;
      viaFlight: boolean;
    }
  | { type: 'CITY_VISITED'; playerId: string; cityId: string; remainingTargets: number }
  | {
      type: 'ACTION_PLAYED';
      playerId: string;
      card: ActionCardType;
      targetPlayerId?: string;
      oldCityId?: string;
      newCityId?: string;
    }
  | { type: 'HOME_RETURNED'; playerId: string; cityId: string }
  | { type: 'TURN_ENDED'; previousPlayerId: string; nextPlayerId: string; roundNumber: number }
  | { type: 'GAME_OVER'; winnerId: string; finisherId: string; standings: ScoreBreakdown[] }
  | { type: 'ACTION_REJECTED'; reason: string };

export interface ApplyActionResult {
  state: GameState;
  events: GameEvent[];
}

import { CITY_BY_ID, PLAYER_COLORS, REGION_CITY_IDS } from '../data/worldData';
import {
  ActionCardType,
  GameConfig,
  LogEntry,
  MoveOption,
  Player,
  Region,
  SavedGameState,
  ScoreBreakdown,
} from '../types/game';
import {
  computeDistanceMap,
  computeFlightOptions,
  distanceToNearestObjective,
  findVisitedAlongPath,
  getActiveObjectives,
} from './pathfinding';

export const STORAGE_KEY = 'weltreise_saved_game_v1';

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createActionDeck(): ActionCardType[] {
  return shuffle([
    'besuch',
    'besuch',
    'besuch',
    'besuch',
    'besuch',
    'besuch',
    'einladung',
    'einladung',
    'einladung',
    'einladung',
    'einladung',
    'einladung',
    'kartentausch',
    'kartentausch',
    'kartentausch',
    'kartentausch',
    'kartentausch',
    'kartentausch',
  ]);
}

export function initializeGameState(config: GameConfig): SavedGameState {
  const deckByRegion: Record<Region, string[]> = {
    red: shuffle(REGION_CITY_IDS.red),
    green: shuffle(REGION_CITY_IDS.green),
    orange: shuffle(REGION_CITY_IDS.orange),
  };

  let actionDeck = createActionDeck();
  const drawAction = (): ActionCardType => {
    if (actionDeck.length === 0) actionDeck = createActionDeck();
    return actionDeck.pop()!;
  };

  const regions: Region[] = ['red', 'green', 'orange'];
  const players: Player[] = config.players.map((pCfg, idx) => {
    const color = PLAYER_COLORS.find((c) => c.id === pCfg.colorId) ?? PLAYER_COLORS[idx % PLAYER_COLORS.length];
    const drawn: string[] = [];

    for (const region of regions) {
      for (let i = 0; i < config.cardsPerRegion; i++) {
        const card = deckByRegion[region].pop();
        if (card) drawn.push(card);
      }
    }

    // Rotate starting region per player so home cities are spread across the globe!
    const homeRegion = regions[idx % 3];
    const homeCityIdx = drawn.findIndex((cid) => CITY_BY_ID[cid].region === homeRegion);
    const homeCityId = drawn.splice(homeCityIdx >= 0 ? homeCityIdx : 0, 1)[0];

    const actionCards: ActionCardType[] = [];
    for (let a = 0; a < config.startingActions; a++) {
      actionCards.push(drawAction());
    }

    return {
      id: `player_${idx + 1}`,
      name: pCfg.name.trim() || `Reisender ${idx + 1}`,
      colorId: color.id,
      colorHex: color.hex,
      colorGlyph: color.glyph,
      isBot: pCfg.isBot,
      botDifficulty: pCfg.botDifficulty,
      currentCityId: homeCityId,
      homeCityId,
      targetCityIds: drawn,
      visitedCityIds: [],
      flightTickets: config.startingTickets,
      actionCards,
      allTargetsCompleted: false,
      returnedHome: false,
      turnsTaken: 0,
      flightsUsed: 0,
      actionsUsed: 0,
    };
  });

  const logs: LogEntry[] = [
    {
      id: `log_init_${Date.now()}`,
      turn: 1,
      playerName: 'Spielstart',
      playerColor: '#e0a82e',
      text: `Neue Weltreise gestartet: ${players.length} Reisende, je ${config.cardsPerRegion * 3 - 1} Pflichtziele + Rückkehr zum Startort.`,
      kind: 'system',
    },
  ];

  return {
    version: 1,
    config,
    players,
    currentPlayerIndex: 0,
    roundNumber: 1,
    turnStep: 'CHOOSE_ACTION',
    diceValue: null,
    deckByRegion,
    winnerId: null,
    finisherId: null,
    logs,
    actionDeck,
    flightTicketPool: 18,
  };
}

export function calculateScoreBreakdown(players: Player[], finisherId: string | null): ScoreBreakdown[] {
  const rows: ScoreBreakdown[] = players.map((player) => {
    const visitedPoints = player.visitedCityIds.length * 2;
    const returnBonus = player.id === finisherId && player.returnedHome ? 4 : player.returnedHome ? 2 : 0;
    const remainingPenalty = player.targetCityIds.length * -1;
    const ticketBonus = player.flightTickets; // unused tickets act as minor travel bonus
    const totalScore = visitedPoints + returnBonus + remainingPenalty + ticketBonus;
    return {
      player,
      visitedPoints,
      returnBonus,
      remainingPenalty,
      ticketBonus,
      totalScore,
      rank: 1,
    };
  });

  rows.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.player.returnedHome !== b.player.returnedHome) return a.player.returnedHome ? -1 : 1;
    return b.player.visitedCityIds.length - a.player.visitedCityIds.length;
  });

  rows.forEach((row, idx) => {
    if (idx > 0 && row.totalScore === rows[idx - 1].totalScore) {
      row.rank = rows[idx - 1].rank;
    } else {
      row.rank = idx + 1;
    }
  });

  return rows;
}

/**
 * Evaluates the best move for an AI bot given legal MoveOptions.
 */
export function chooseBotMove(player: Player, options: MoveOption[]): MoveOption | null {
  if (options.length === 0) return null;
  if (player.botDifficulty === 'leicht' && Math.random() < 0.35) {
    return options[Math.floor(Math.random() * options.length)];
  }

  const objectives = getActiveObjectives(player);
  let bestOpt = options[0];
  let bestScore = -Infinity;

  for (const opt of options) {
    const { visitedNow, reachedHome } = findVisitedAlongPath(
      opt.path,
      player.targetCityIds,
      player.homeCityId
    );
    const remainingAfter = player.targetCityIds.filter((id) => !visitedNow.includes(id));
    const nextObjectives = remainingAfter.length > 0 ? remainingAfter : [player.homeCityId];
    const dist = distanceToNearestObjective(opt.cityId, nextObjectives, player.flightTickets > 0);
    const isAirport = CITY_BY_ID[opt.cityId].isAirport ? 0.35 : 0;

    let score = -dist + visitedNow.length * 100 + (reachedHome ? 500 : 0);
    if (player.botDifficulty === 'taktisch') {
      score += isAirport;
    }
    if (player.botDifficulty === 'leicht') {
      score += Math.random() * 1.4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestOpt = opt;
    }
  }

  return bestOpt;
}

/**
 * Decides if a bot should spend a Flugticket before rolling the die.
 */
export function shouldBotFly(player: Player): MoveOption | null {
  if (player.flightTickets <= 0) return null;
  const flightOpts = computeFlightOptions(player.currentCityId);
  if (flightOpts.length === 0) return null;

  const objectives = getActiveObjectives(player);
  const currentDist = distanceToNearestObjective(player.currentCityId, objectives, false);

  let bestFlight: MoveOption | null = null;
  let bestGain = player.botDifficulty === 'taktisch' ? 2 : 3;

  for (const opt of flightOpts) {
    const destDist = distanceToNearestObjective(opt.cityId, objectives, false);
    const hitsTarget = player.targetCityIds.includes(opt.cityId) || (player.allTargetsCompleted && opt.cityId === player.homeCityId);
    const gain = currentDist - destDist + (hitsTarget ? 4 : 0);
    if (gain >= bestGain) {
      bestGain = gain;
      bestFlight = opt;
    }
  }

  return bestFlight;
}

/**
 * Decides if a bot should play a 'besuch' or 'kartentausch' action card.
 */
export function chooseBotActionCard(
  player: Player,
  allPlayers: Player[]
): { card: ActionCardType; targetPlayerId?: string; swapCityId?: string } | null {
  if (player.actionCards.length === 0 || player.botDifficulty === 'leicht') return null;

  const objectives = getActiveObjectives(player);
  const currentDist = distanceToNearestObjective(player.currentCityId, objectives, false);

  // Check if Besuch jumps dramatically closer to an objective
  if (player.actionCards.includes('besuch')) {
    const others = allPlayers.filter((p) => p.id !== player.id);
    for (const other of others) {
      const distFromOther = distanceToNearestObjective(other.currentCityId, objectives, false);
      const gain = currentDist - distFromOther;
      if (gain >= (player.botDifficulty === 'taktisch' ? 3 : 4) || player.targetCityIds.includes(other.currentCityId)) {
        return { card: 'besuch', targetPlayerId: other.id };
      }
    }
  }

  // Check if Kartentausch helps discard a very distant outlier city
  if (player.actionCards.includes('kartentausch') && player.targetCityIds.length >= 2) {
    const distMap = computeDistanceMap(player.currentCityId, false);
    let farthestCity: string | null = null;
    let maxDist = 0;
    for (const tid of player.targetCityIds) {
      const d = distMap[tid] ?? 0;
      if (d > maxDist) {
        maxDist = d;
        farthestCity = tid;
      }
    }
    if (farthestCity && maxDist >= 6 && Math.random() < 0.45) {
      return { card: 'kartentausch', swapCityId: farthestCity };
    }
  }

  return null;
}

export function saveGameToStorage(state: SavedGameState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function loadGameFromStorage(): SavedGameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGameState;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.players) && parsed.players.length >= 2) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearGameFromStorage(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

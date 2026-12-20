import { CITY_BY_ID } from './worldData';
import {
  computeDistanceMap,
  computeFlightOptions,
  computeReachableMoves,
  distanceToNearestObjective,
  findVisitedAlongPath,
  getActiveObjectives,
} from './pathfinding';
import { GameAction, GameState, MoveOption, Player, Rng } from './types';

/**
 * Wählt den besten Würfelzug für eine KI anhand der legalen Zugoptionen.
 */
export function chooseBotMove(player: Player, options: MoveOption[], rng: Rng): MoveOption | null {
  if (options.length === 0) return null;
  if (player.botDifficulty === 'leicht' && rng.next() < 0.35) {
    return options[Math.floor(rng.next() * options.length)];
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
      score += rng.next() * 1.4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestOpt = opt;
    }
  }

  void objectives;
  return bestOpt;
}

/**
 * Prüft, ob die KI vor dem Würfeln ein Flugticket einsetzen sollte.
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
    const hitsTarget =
      player.targetCityIds.includes(opt.cityId) ||
      (player.allTargetsCompleted && opt.cityId === player.homeCityId);
    const gain = currentDist - destDist + (hitsTarget ? 4 : 0);
    if (gain >= bestGain) {
      bestGain = gain;
      bestFlight = opt;
    }
  }

  return bestFlight;
}

/**
 * Entscheidet, ob die KI vor dem Würfeln eine Aktionskarte (Blitzbesuch, Einladung, Zielwechsel) spielt.
 * Hinweis: Aktionskarten beenden den Zug — daher nutzt die KI sie nur bei klarem taktischem Vorteil.
 */
export function chooseBotActionCard(
  state: GameState,
  player: Player,
  rng: Rng
): GameAction | null {
  if (player.actionCards.length === 0 || player.botDifficulty === 'leicht') return null;

  const objectives = getActiveObjectives(player);
  const currentDist = distanceToNearestObjective(player.currentCityId, objectives, false);
  const others = state.players.filter((p) => p.id !== player.id);

  // 1. Blitzbesuch: sofort wenn ein Gegner auf einem eigenen Ziel/Heimatort steht oder deutlich näher liegt
  if (player.actionCards.includes('blitzbesuch')) {
    let bestTarget: Player | null = null;
    let bestScore = player.botDifficulty === 'taktisch' ? 4 : 5;

    for (const other of others) {
      const distFromOther = distanceToNearestObjective(other.currentCityId, objectives, false);
      const gain = currentDist - distFromOther;
      const hitsTarget = player.targetCityIds.includes(other.currentCityId);
      const finishesGame =
        player.allTargetsCompleted && other.currentCityId === player.homeCityId;
      const score = gain + (hitsTarget ? 5 : 0) + (finishesGame ? 100 : 0);

      if (score >= bestScore) {
        bestScore = score;
        bestTarget = other;
      }
    }

    if (bestTarget) {
      return { type: 'PLAY_BLITZBESUCH', targetPlayerId: bestTarget.id };
    }
  }

  // 2. Einladung: Gegner zurückziehen, wenn er kurz vor dem Sieg/Heimatort steht oder deutlich führt
  if (player.actionCards.includes('einladung')) {
    let bestVictim: Player | null = null;
    let bestDelay = player.botDifficulty === 'taktisch' ? 3 : 4;

    for (const other of others) {
      // Nur faire, öffentliche Signale nutzen: Fortschritt & Nähe zu seinem sichtbaren Heimatort!
      const isFinishing = other.allTargetsCompleted;
      const isLeading = other.visitedCityIds.length > player.visitedCityIds.length;
      if (!isFinishing && !isLeading) continue;

      const distMapFromHome = computeDistanceMap(other.homeCityId, false);
      const victimDistBefore = distMapFromHome[other.currentCityId] ?? 0;
      const victimDistAfter = distMapFromHome[player.currentCityId] ?? 0;
      const delay = victimDistAfter - victimDistBefore;

      // Nicht unabsichtlich den Führenden näher an seinen Heimatort holen!
      if (isFinishing && victimDistBefore <= 3 && delay >= 2) {
        const urgency = delay + 4;
        if (urgency >= bestDelay) {
          bestDelay = urgency;
          bestVictim = other;
        }
      } else if (isLeading && delay >= (player.botDifficulty === 'taktisch' ? 4 : 5) && rng.next() < 0.55) {
        if (delay >= bestDelay) {
          bestDelay = delay;
          bestVictim = other;
        }
      }
    }

    if (bestVictim) {
      return { type: 'PLAY_EINLADUNG', targetPlayerId: bestVictim.id };
    }
  }

  // 3. Zielwechsel: weit entferntes Ausreißer-Ziel tauschen (falls noch Reservekarten im Stapel liegen)
  if (player.actionCards.includes('zielwechsel') && player.targetCityIds.length >= 2) {
    const distMap = computeDistanceMap(player.currentCityId, false);
    let farthestCity: string | null = null;
    let maxDist = 0;

    for (const tid of player.targetCityIds) {
      const region = CITY_BY_ID[tid].region;
      if (state.deckByRegion[region].length === 0) continue;
      const d = distMap[tid] ?? 0;
      if (d > maxDist) {
        maxDist = d;
        farthestCity = tid;
      }
    }

    if (farthestCity && maxDist >= 6 && rng.next() < 0.35) {
      return { type: 'PLAY_ZIELWECHSEL', cityId: farthestCity };
    }
  }

  return null;
}

/**
 * Liefert die nächste vollständige GameAction für einen Bot-Spieler.
 */
export function chooseBotAction(state: GameState, playerId: string, rng: Rng): GameAction {
  const player = state.players[state.currentPlayerIndex];
  if (!player || player.id !== playerId || state.winnerId) {
    return { type: 'END_TURN' };
  }

  if (state.turnStep === 'CHOOSE_ACTION') {
    const actionCard = chooseBotActionCard(state, player, rng);
    if (actionCard) return actionCard;

    const flightOpt = shouldBotFly(player);
    if (flightOpt) return { type: 'FLY', cityId: flightOpt.cityId };

    return { type: 'ROLL' };
  }

  if (state.turnStep === 'MOVING' && state.diceValue !== null) {
    const occupied = new Set(
      state.players.filter((p) => p.id !== player.id).map((p) => p.currentCityId)
    );
    const options = computeReachableMoves(
      player.currentCityId,
      state.diceValue,
      player.targetCityIds,
      player.allTargetsCompleted,
      player.homeCityId,
      occupied
    );
    const best = chooseBotMove(player, options, rng);
    if (best) {
      return { type: 'MOVE', path: best.path };
    }
    return { type: 'END_TURN' };
  }

  return { type: 'END_TURN' };
}

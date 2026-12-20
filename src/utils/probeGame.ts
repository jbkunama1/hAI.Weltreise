import {
  DEFAULT_STARTING_ACTIONS,
  GameConfig,
  GameState,
  Rng,
  computeDistanceMap,
  computeReachableMoves,
  createInitialState,
  createSeededRng,
} from '../../shared/engine';

export type TutorialStepId = 1 | 2 | 3 | 4 | 5 | 6 | 'SUMMARY' | 'DONE';

export function createProbeGameConfig(): GameConfig {
  return {
    players: [
      { name: 'Du', colorId: 'cobalt', isBot: false, botDifficulty: 'mittel' },
      { name: 'Clara (KI)', colorId: 'crimson', isBot: true, botDifficulty: 'leicht' },
      { name: 'Lukas (KI)', colorId: 'emerald', isBot: true, botDifficulty: 'mittel' },
    ],
    cardsPerRegion: 2,
    startingTickets: 3,
    startingActions: DEFAULT_STARTING_ACTIONS,
    passAndPlayCurtain: false,
    showTargetHints: true,
  };
}

/**
 * Erstellt einen deterministischen RNG für das Probespiel, dessen erste Würfe
 * vorbestimmt sind, sodass der erste Zug sofort ein Ziel erreichen kann.
 */
export function createProbeRng(firstHumanRoll: number, seed: number): Rng {
  const scriptedRolls = [firstHumanRoll, 4, 3, 5];
  let index = 0;
  const fallback = createSeededRng(seed + 991);

  return {
    next(): number {
      if (index < scriptedRolls.length) {
        const val = scriptedRolls[index];
        index += 1;
        const clamped = Math.max(1, Math.min(6, Math.round(val)));
        return (clamped - 0.5) / 6;
      }
      return fallback.next();
    },
  };
}

/**
 * Initialisiert eine verkürzte Probespiel-Partie (cardsPerRegion: 2, 1 Mensch + 2 Bots)
 * mit garantiert erreichbarem ersten Ziel per vorbestimmtem Anfangswurf.
 */
export function createProbeSession(): {
  initialState: GameState;
  rng: Rng;
  firstHumanRoll: number;
  firstTargetCityId: string;
} {
  const config = createProbeGameConfig();

  for (let candidateSeed = 2026; candidateSeed < 2150; candidateSeed++) {
    const setupRng = createSeededRng(candidateSeed);
    const state = createInitialState(config, setupRng);
    const human = state.players[0];
    const occupied = new Set(
      state.players.filter((p) => p.id !== human.id).map((p) => p.currentCityId)
    );
    const distMap = computeDistanceMap(human.currentCityId, false);

    // Bevorzuge eine Entfernung von 2–4 Schritten, damit der erste Zug anschaulich ist
    const sortedTargets = [...human.targetCityIds]
      .map((cityId) => ({ cityId, dist: distMap[cityId] ?? 99 }))
      .filter((entry) => entry.dist >= 1 && entry.dist <= 6)
      .sort((a, b) => Math.abs(a.dist - 3) - Math.abs(b.dist - 3));

    for (const candidate of sortedTargets) {
      const moves = computeReachableMoves(
        human.currentCityId,
        candidate.dist,
        human.targetCityIds,
        human.allTargetsCompleted,
        human.homeCityId,
        occupied
      );
      if (moves.some((m) => m.cityId === candidate.cityId)) {
        return {
          initialState: state,
          rng: createProbeRng(candidate.dist, candidateSeed),
          firstHumanRoll: candidate.dist,
          firstTargetCityId: candidate.cityId,
        };
      }
    }
  }

  const fallbackSeed = 2026;
  const fallbackState = createInitialState(config, createSeededRng(fallbackSeed));
  return {
    initialState: fallbackState,
    rng: createProbeRng(3, fallbackSeed),
    firstHumanRoll: 3,
    firstTargetCityId: fallbackState.players[0].targetCityIds[0],
  };
}

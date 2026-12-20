import { ADJACENCY, AIR_ADJACENCY } from '../data/worldData';
import { MoveOption, Player } from '../types/game';

/**
 * Computes shortest step count between two cities using BFS.
 * Optionally includes air route hops (each treated as cost 1 when checking flight utility).
 */
export function computeDistanceMap(fromCityId: string, includeAir = false): Record<string, number> {
  const dist: Record<string, number> = { [fromCityId]: 0 };
  const queue: string[] = [fromCityId];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    const nextDist = dist[curr] + 1;
    const neighbors = includeAir
      ? Array.from(new Set([...ADJACENCY[curr], ...AIR_ADJACENCY[curr]]))
      : ADJACENCY[curr];

    for (const n of neighbors) {
      if (dist[n] === undefined) {
        dist[n] = nextDist;
        queue.push(n);
      }
    }
  }
  return dist;
}

/**
 * Computes all legal move destinations for a dice roll of `steps` (1..6).
 * Faithful to Weltreise rules:
 * - Move along route lines using exact `steps` (or fewer if you decide to stop directly on a target/home city —
 *   makes the game super fluid and avoids frustrating overshoots!).
 * - Never backtrack directly onto the previous city in the same turn.
 * - Cannot end directly on an occupied city unless it's your own home or a target city (keeps board clear without trapping).
 */
export function computeReachableMoves(
  startCityId: string,
  steps: number,
  targetCityIds: string[],
  allTargetsCompleted: boolean,
  homeCityId: string,
  occupiedByOthers: Set<string>
): MoveOption[] {
  const targetSet = new Set(targetCityIds);
  const mustReturnHome = allTargetsCompleted;

  // Map cityId -> best MoveOption (preferring paths passing through a target city!)
  const bestByDest = new Map<string, MoveOption>();

  const scorePath = (path: string[]) => {
    let hits = 0;
    for (let i = 1; i < path.length; i++) {
      if (targetSet.has(path[i])) hits += 10;
      if (mustReturnHome && path[i] === homeCityId) hits += 20;
    }
    return hits;
  };

  const dfs = (current: string, remaining: number, path: string[]) => {
    const currScore = scorePath(path);
    const isExactEnd = remaining === 0;
    const isGoalStop =
      path.length > 1 &&
      (targetSet.has(current) || (mustReturnHome && current === homeCityId));

    if (isExactEnd || isGoalStop) {
      const destOccupied = occupiedByOthers.has(current) && !isGoalStop;
      if (!destOccupied || path.length === 1) {
        const existing = bestByDest.get(current);
        if (
          !existing ||
          currScore > scorePath(existing.path) ||
          (currScore === scorePath(existing.path) && path.length < existing.path.length)
        ) {
          bestByDest.set(current, {
            cityId: current,
            path: [...path],
            steps: path.length - 1,
          });
        }
      }
    }

    if (remaining === 0) return;

    const prev = path.length >= 2 ? path[path.length - 2] : null;
    for (const next of ADJACENCY[current]) {
      // Do not backtrack immediately or cycle within the same move
      if (next === prev || path.includes(next)) continue;
      path.push(next);
      dfs(next, remaining - 1, path);
      path.pop();
    }
  };

  dfs(startCityId, steps, [startCityId]);
  bestByDest.delete(startCityId);

  return Array.from(bestByDest.values()).sort((a, b) => a.cityId.localeCompare(b.cityId));
}

/**
 * Returns direct air destinations reachable from `currentCityId` using 1 Flugticket.
 */
export function computeFlightOptions(currentCityId: string): MoveOption[] {
  const destinations = AIR_ADJACENCY[currentCityId] ?? [];
  return destinations.map((dest) => ({
    cityId: dest,
    path: [currentCityId, dest],
    steps: 1,
    viaFlight: true,
  }));
}

/**
 * Computes which target cities a player wants to reach next (remaining targets, or home city if done).
 */
export function getActiveObjectives(player: Player): string[] {
  if (player.targetCityIds.length > 0) return player.targetCityIds;
  return [player.homeCityId];
}

/**
 * Returns the nearest distance from `cityId` to any of the given `objectives`.
 */
export function distanceToNearestObjective(
  cityId: string,
  objectives: string[],
  includeAir = false
): number {
  if (objectives.length === 0) return 0;
  const distMap = computeDistanceMap(cityId, includeAir);
  let best = Infinity;
  for (const obj of objectives) {
    const d = distMap[obj];
    if (d !== undefined && d < best) best = d;
  }
  return best === Infinity ? 99 : best;
}

/**
 * Checks whether moving along `path` visits any of the player's target cities (or home when completed).
 * In Ravensburger Weltreise passing through or landing on a target city counts as visited!
 */
export function findVisitedAlongPath(
  path: string[],
  targetCityIds: string[],
  homeCityId: string
): { visitedNow: string[]; reachedHome: boolean } {
  const targetSet = new Set(targetCityIds);
  const visitedSet = new Set<string>();
  const visitedNow: string[] = [];

  for (let i = 1; i < path.length; i++) {
    const cid = path[i];
    if (targetSet.has(cid) && !visitedSet.has(cid)) {
      visitedSet.add(cid);
      visitedNow.push(cid);
    }
  }

  const remainingAfter = targetCityIds.filter((id) => !visitedSet.has(id));
  const lastCity = path[path.length - 1];
  const reachedHome = remainingAfter.length === 0 && lastCity === homeCityId;

  return { visitedNow, reachedHome };
}

import { ADJACENCY, AIR_ADJACENCY } from './worldData';
import { MoveOption, Player } from './types';

/**
 * Berechnet die kürzeste Schrittanzahl zwischen Städten via BFS.
 * Optional inklusive Flugverbindungen (jeweils Kosten 1 für Heuristiken).
 */
export function computeDistanceMap(fromCityId: string, includeAir = false): Record<string, number> {
  const dist: Record<string, number> = { [fromCityId]: 0 };
  const queue: string[] = [fromCityId];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    const nextDist = dist[curr] + 1;
    const neighbors = includeAir
      ? Array.from(new Set([...(ADJACENCY[curr] ?? []), ...(AIR_ADJACENCY[curr] ?? [])]))
      : ADJACENCY[curr] ?? [];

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
 * Ermittelt alle legalen Zielstädte für eine gewürfelte Augenzahl `steps` (1..6).
 * Regeln:
 * - Exakte Schrittzahl entlang von Land- und Seerouten (oder kürzer, falls eine eigene Zielstadt
 *   bzw. nach Abschluss aller Ziele der eigene Heimatort direkt angesteuert wird).
 * - Kein direktes Zurückgehen und kein Zyklus innerhalb desselben Zugs.
 * - Kein Stehenbleiben auf fremdbesetzten Städten, außer es ist eine eigene Ziel- oder Heimatstadt.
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
    for (const next of ADJACENCY[current] ?? []) {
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
 * Validiert einen konkreten Pfad gegen die Bewegungsregeln.
 * Gibt null zurück, wenn ungültig, ansonsten die Fehlermeldung oder undefined bei Erfolg.
 */
export function validateMovePath(
  path: string[],
  startCityId: string,
  steps: number,
  targetCityIds: string[],
  allTargetsCompleted: boolean,
  homeCityId: string,
  occupiedByOthers: Set<string>
): string | null {
  if (!Array.isArray(path) || path.length < 2) {
    return 'Ungültiger Pfad: zu kurz.';
  }
  if (path[0] !== startCityId) {
    return 'Ungültiger Pfad: Startstadt stimmt nicht überein.';
  }
  const moveSteps = path.length - 1;
  if (moveSteps > steps) {
    return 'Ungültiger Pfad: mehr Schritte als gewürfelt.';
  }

  const seen = new Set<string>([path[0]]);
  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1];
    const curr = path[i];
    if (seen.has(curr)) {
      return 'Ungültiger Pfad: Stadt darf innerhalb eines Zuges nicht zweimal besucht werden.';
    }
    const neighbors = ADJACENCY[prev] ?? [];
    if (!neighbors.includes(curr)) {
      return `Ungültiger Pfad: keine Verbindung zwischen ${prev} und ${curr}.`;
    }
    seen.add(curr);
  }

  const targetSet = new Set(targetCityIds);
  const dest = path[path.length - 1];
  const isGoalStop = targetSet.has(dest) || (allTargetsCompleted && dest === homeCityId);

  if (moveSteps < steps && !isGoalStop) {
    return 'Ungültiger Pfad: vorzeitiges Stoppen ist nur auf einer eigenen Ziel- oder Heimatstadt erlaubt.';
  }

  if (occupiedByOthers.has(dest) && !isGoalStop) {
    return 'Ungültiger Pfad: Zielstadt ist durch eine andere Spielfigur besetzt.';
  }

  return null;
}

/**
 * Liefert direkte Flugziele vom aktuellen Flughafen (1 Flugticket).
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
 * Liefert die aktuell relevanten Zielstädte (offene Pflichtziele oder Heimatort).
 */
export function getActiveObjectives(player: Player): string[] {
  if (player.targetCityIds.length > 0) return player.targetCityIds;
  return [player.homeCityId];
}

/**
 * Kürzeste Schrittdistanz von `cityId` zu einer der Zielstädte in `objectives`.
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
 * Prüft, welche eigenen Zielstädte auf `path` passiert oder erreicht werden.
 * Sowohl Durchqueren als auch Landen wertet ein Ziel als besucht.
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

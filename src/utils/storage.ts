import { GameState } from '../../shared/engine';

export const STORAGE_KEY = 'globetrotter_saved_game_v1';

export function saveGameToStorage(state: GameState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Speicherlimit oder fehlender Zugriff wird still abgefangen
  }
}

export function loadGameFromStorage(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (
      parsed &&
      parsed.version === 1 &&
      Array.isArray(parsed.players) &&
      parsed.players.length >= 2 &&
      typeof parsed.eventSeq === 'number'
    ) {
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

import { describe, expect, it } from 'vitest';
import {
  applyAction,
  calculateScoreBreakdown,
  chooseBotAction,
  createInitialState,
  createSeededRng,
} from '../index';

describe('Bot-Simulation (200 Partien mit festen Seeds)', () => {
  it('3 Bots beenden alle 200 Partien regulär ohne Hänger oder ungültige Züge', () => {
    const totalGames = 200;
    const maxActionsPerGame = 1200;
    let totalEinladungen = 0;

    for (let seed = 1; seed <= totalGames; seed++) {
      const rng = createSeededRng(seed * 7919);
      let state = createInitialState(
        {
          players: [
            { name: 'Bot Leicht', colorId: 'cobalt', isBot: true, botDifficulty: 'leicht' },
            { name: 'Bot Mittel', colorId: 'crimson', isBot: true, botDifficulty: 'mittel' },
            { name: 'Bot Taktisch', colorId: 'emerald', isBot: true, botDifficulty: 'taktisch' },
          ],
          cardsPerRegion: seed % 2 === 0 ? 3 : 2,
          startingTickets: 3,
          startingActions: 3,
          passAndPlayCurtain: false,
          showTargetHints: false,
        },
        rng
      );

      let steps = 0;
      while (state.winnerId === null && steps < maxActionsPerGame) {
        const active = state.players[state.currentPlayerIndex];
        const action = chooseBotAction(state, active.id, rng);
        const result = applyAction(state, action, rng);

        // Keine Aktion eines Bots darf von der Engine abgelehnt werden
        expect(
          result.events.some((e) => e.type === 'ACTION_REJECTED'),
          `Seed ${seed}, Schritt ${steps}, Aktion ${JSON.stringify(action)}: ${JSON.stringify(result.events)}`
        ).toBe(false);

        if (
          result.events.some((e) => e.type === 'ACTION_PLAYED' && e.card === 'einladung')
        ) {
          totalEinladungen += 1;
        }

        state = result.state;
        steps += 1;
      }

      expect(state.winnerId, `Seed ${seed} endete nicht innerhalb von ${maxActionsPerGame} Schritten`).not.toBeNull();
      expect(state.finisherId).not.toBeNull();

      // Konsistenzprüfung: winnerId entspricht exakt dem Punktsieger
      const standings = calculateScoreBreakdown(state.players, state.finisherId);
      expect(state.winnerId).toBe(standings[0].player.id);
    }

    // Sicherstellen, dass Bots die Einladungskarte tatsächlich auch einsetzen
    expect(totalEinladungen).toBeGreaterThan(0);
  });
});

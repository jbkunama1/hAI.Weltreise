import { Player, ScoreBreakdown } from './types';

/**
 * Berechnet die offizielle Endwertung:
 * - +2 Punkte pro besuchter Zielstadt
 * - +4 Punkte für die erste Rückkehr zum Heimatort (finisherId), +2 für weitere Rückkehrer
 * - +1 Punkt pro ungenutztem Flugticket
 * - -1 Punkt pro noch offener Zielkarte
 * Gleichstand: erst returnedHome, dann mehr besuchte Ziele, sonst gleicher Rang.
 */
export function calculateScoreBreakdown(
  players: Player[],
  finisherId: string | null
): ScoreBreakdown[] {
  const rows: ScoreBreakdown[] = players.map((player) => {
    const visitedPoints = player.visitedCityIds.length * 2;
    const returnBonus =
      player.id === finisherId && player.returnedHome ? 4 : player.returnedHome ? 2 : 0;
    const remainingPenalty = player.targetCityIds.length * -1;
    const ticketBonus = player.flightTickets;
    const quizBonus = player.quizBonus ?? 0;
    const totalScore = visitedPoints + returnBonus + remainingPenalty + ticketBonus + quizBonus;

    return {
      player,
      visitedPoints,
      returnBonus,
      remainingPenalty,
      ticketBonus,
      quizBonus,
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
    if (idx > 0) {
      const prev = rows[idx - 1];
      const exactTie =
        row.totalScore === prev.totalScore &&
        row.player.returnedHome === prev.player.returnedHome &&
        row.player.visitedCityIds.length === prev.player.visitedCityIds.length;
      row.rank = exactTie ? prev.rank : idx + 1;
    } else {
      row.rank = 1;
    }
  });

  return rows;
}

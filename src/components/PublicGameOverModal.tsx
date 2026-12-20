import React from 'react';
import { Award, Home, Play } from 'lucide-react';
import { CITY_BY_ID, GAME_NAME } from '../../shared/engine';
import type { GameOverPayload } from '../../shared/multiplayer';

interface PublicGameOverModalProps {
  data: GameOverPayload;
  beamerMode?: boolean;
  onRestart?: () => void;
  onBackHome: () => void;
}

export const PublicGameOverModal: React.FC<PublicGameOverModalProps> = ({
  data,
  beamerMode = false,
  onRestart,
  onBackHome,
}) => {
  const winnerRow = data.standings.find((r) => r.playerId === data.winnerId) ?? data.standings[0];
  const finisherRow = data.standings.find((r) => r.playerId === data.finisherId);
  const tiedTop = data.standings.filter((r) => r.rank === 1);

  const showQuizCol = data.quizEnabled || data.standings.some((r) => (r.quizBonus ?? 0) > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div
        className={`animate-card-pop w-full overflow-hidden rounded-2xl border border-[#3d5469] bg-[#132230] shadow-2xl ${
          beamerMode ? 'max-w-5xl' : 'max-w-xl'
        }`}
      >
        <div
          className={`border-b border-[#253748] bg-gradient-to-r from-[#1c2e40] to-[#132230] ${
            beamerMode ? 'px-10 py-8' : 'px-5 py-5'
          }`}
        >
          <div
            className={`flex items-center gap-2 font-medium text-[#e0a82e] ${
              beamerMode ? 'text-2xl' : 'text-xs'
            }`}
          >
            <Award className={beamerMode ? 'h-7 w-7' : 'h-4 w-4'} />
            Siegerehrung · Nach {data.rounds} Runden
          </div>
          <h2
            className={`mt-2 font-semibold text-[#faf6ed] ${beamerMode ? 'text-5xl' : 'text-2xl'}`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {tiedTop.length > 1
              ? `Gleichstand: ${tiedTop.map((t) => t.name).join(' & ')}`
              : `${winnerRow.name} gewinnt ${GAME_NAME}`}
          </h2>
          <p className={`mt-2 text-[#c4d3df] tabular-nums ${beamerMode ? 'text-2xl' : 'text-sm'}`}>
            Endstand: {winnerRow.totalScore} Punkte ({winnerRow.visitedCount} besuchte Städte)
            {finisherRow && finisherRow.playerId !== winnerRow.playerId && (
              <>
                {' · '}Erster am Heimatort: {finisherRow.name} (
                {CITY_BY_ID[finisherRow.homeCityId]?.name ?? finisherRow.homeCityId})
              </>
            )}
          </p>
        </div>

        <div className={`${beamerMode ? 'px-10 py-7' : 'px-4 py-4'} overflow-x-auto`}>
          <table className={`w-full text-left ${beamerMode ? 'text-2xl' : 'text-sm'}`}>
            <thead>
              <tr
                className={`border-b border-[#26394a] font-medium text-[#95aab9] ${
                  beamerMode ? 'text-xl' : 'text-[11px]'
                }`}
              >
                <th className="py-2 pr-3">Platz</th>
                <th className="py-2 pr-3">Reisender</th>
                <th className="py-2 px-2 text-right">Ziele</th>
                <th className="py-2 px-2 text-right">Heimkehr</th>
                <th className="py-2 px-2 text-right">Tickets</th>
                {showQuizCol && <th className="py-2 px-2 text-right">Quiz</th>}
                <th className="py-2 px-2 text-right">Offen</th>
                <th className="py-2 pl-3 text-right">Punkte</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f3040] tabular-nums">
              {data.standings.map((row) => (
                <tr key={row.playerId} className={row.rank === 1 ? 'bg-[#e0a82e]/12' : ''}>
                  <td className="py-3 pr-3 font-mono font-semibold text-[#e0a82e]">#{row.rank}</td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white ${
                          beamerMode ? 'h-10 w-10 text-base' : 'h-6 w-6 text-[10px]'
                        }`}
                        style={{ backgroundColor: row.colorHex }}
                      >
                        {row.colorGlyph}
                      </span>
                      <span className="font-medium text-[#faf6ed] truncate max-w-[200px]">
                        {row.name}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-2 text-right font-mono text-[#6fcf97]">
                    +{row.visitedPoints}
                  </td>
                  <td className="py-3 px-2 text-right font-mono text-[#f5c249]">
                    {row.returnBonus > 0 ? `+${row.returnBonus}` : '0'}
                  </td>
                  <td className="py-3 px-2 text-right font-mono text-[#c4d3df]">
                    +{row.ticketBonus}
                  </td>
                  {showQuizCol && (
                    <td className="py-3 px-2 text-right font-mono text-[#7eb2ff]">
                      +{row.quizBonus ?? 0}
                    </td>
                  )}
                  <td className="py-3 px-2 text-right font-mono text-[#ef8a84]">
                    {row.remainingPenalty}
                  </td>
                  <td
                    className={`py-3 pl-3 text-right font-mono font-semibold text-white ${
                      beamerMode ? 'text-3xl' : 'text-base'
                    }`}
                  >
                    {row.totalScore}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-t border-[#253748] ${
            beamerMode ? 'px-10 py-6' : 'px-5 py-4'
          }`}
        >
          <button
            type="button"
            onClick={onBackHome}
            className={`inline-flex items-center gap-2 rounded-xl border border-[#3a5368] font-medium text-[#d8e3ec] hover:border-white/50 hover:text-white transition-colors cursor-pointer ${
              beamerMode ? 'px-6 py-3 text-2xl' : 'px-4 py-2 text-sm'
            }`}
          >
            <Home className={beamerMode ? 'h-6 w-6' : 'h-4 w-4'} />
            Startseite
          </button>
          {onRestart && (
            <button
              type="button"
              onClick={onRestart}
              className={`inline-flex items-center gap-2 rounded-xl bg-[#e0a82e] font-semibold text-[#111820] hover:bg-[#eab847] transition-colors cursor-pointer ${
                beamerMode ? 'px-8 py-3.5 text-2xl' : 'px-5 py-2 text-sm'
              }`}
            >
              <Play className={`${beamerMode ? 'h-6 w-6' : 'h-4 w-4'} fill-current`} />
              Revanche starten
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { Award, CheckCircle2, Eye, Home, Monitor, Play, Smartphone } from 'lucide-react';
import { CityCard } from './CityCard';
import { HelpModal } from './HelpModal';
import { I18N } from '../i18n';
import {
  CITY_BY_ID,
  City,
  DiscoveredCityEvent,
  GAME_NAME,
  Player,
  ScoreBreakdown,
} from '../../shared/engine';

interface RulesModalProps {
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ onClose }) => (
  <HelpModal onClose={onClose} />
);

interface CityInspectModalProps {
  city: City;
  event?: DiscoveredCityEvent | null;
  onClose: () => void;
}

export const CityInspectModal: React.FC<CityInspectModalProps> = ({ city, event, onClose }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    onClick={onClose}
  >
    <div
      className="animate-card-pop w-full max-w-md"
      onClick={(e) => e.stopPropagation()}
    >
      {event && (
        <div className="mb-3 flex items-center gap-2.5 rounded-xl border border-[#2e7d5b]/60 bg-[#112a21] px-4 py-3 text-sm text-[#e7f8ef] shadow-lg">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#6fcf97]" />
          <div className="min-w-0">
            <div className="font-semibold">
              {event.isHomeReturn
                ? `${event.playerName} ist wieder zu Hause!`
                : `Reiseziel erreicht: ${city.name}`}
            </div>
            <div className="text-xs text-[#a5dec0]">
              {event.isHomeReturn
                ? 'Alle Pflichtziele erledigt — die Reise ist vollendet.'
                : event.remainingTargets === 0
                ? 'Alle Pflichtziele erledigt! Jetzt zurück zum Startort!'
                : `Noch ${event.remainingTargets} ${event.remainingTargets === 1 ? 'Ziel' : 'Ziele'} bis zur Heimkehr.`}
            </div>
          </div>
        </div>
      )}

      <CityCard city={city} />

      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-[#f2ede2] px-5 py-2 text-sm font-semibold text-[#111820] hover:bg-white transition-colors cursor-pointer"
        >
          Weiter
        </button>
      </div>
    </div>
  </div>
);

interface HandoffOverlayProps {
  nextPlayer: Player;
  onReveal: () => void;
}

export const HandoffOverlay: React.FC<HandoffOverlayProps> = ({ nextPlayer, onReveal }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#09141e]/96 p-6 backdrop-blur-md">
    <div className="animate-card-pop max-w-md w-full rounded-2xl border border-[#2f4558] bg-[#132230] p-8 text-center shadow-2xl">
      <div
        className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#fffdf7] text-xl font-bold text-white shadow-lg"
        style={{ backgroundColor: nextPlayer.colorHex }}
      >
        {nextPlayer.colorGlyph}
      </div>
      <div className="mt-4 text-xs font-medium text-[#e0a82e]">Gerät übergeben</div>
      <h2
        className="mt-1 text-3xl font-semibold text-[#faf6ed]"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {nextPlayer.name} ist dran
      </h2>
      <p className="mt-3 text-sm text-[#b9cad8]">
        Deine geheimen Zielkarten sind verborgen, bis du auf „Karten anzeigen“ klickst.
      </p>
      <button
        type="button"
        onClick={onReveal}
        className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#e0a82e] px-6 py-3 text-sm font-semibold text-[#111820] hover:bg-[#eab847] transition-colors cursor-pointer"
      >
        <Eye className="h-4 w-4" />
        Karten anzeigen
      </button>
    </div>
  </div>
);

interface GameOverModalProps {
  standings: ScoreBreakdown[];
  winnerId: string | null;
  finisherId: string | null;
  rounds: number;
  isProbe?: boolean;
  onPlayAgain: () => void;
  onBackToMenu: () => void;
  onPlayWithFriends?: () => void;
  onJoinGame?: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  standings,
  winnerId,
  finisherId,
  rounds,
  isProbe = false,
  onPlayAgain,
  onBackToMenu,
  onPlayWithFriends,
  onJoinGame,
}) => {
  const winnerRow = standings.find((r) => r.player.id === winnerId) ?? standings[0];
  const finisherRow = finisherId ? standings.find((r) => r.player.id === finisherId) : undefined;
  const tiedTop = standings.filter((r) => r.rank === 1);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="animate-card-pop w-full max-w-2xl overflow-hidden rounded-2xl border border-[#3d5469] bg-[#132230] shadow-2xl">
        <div className="border-b border-[#253748] bg-gradient-to-r from-[#1c2e40] to-[#132230] px-6 py-6 sm:px-8">
          <div className="flex items-center gap-2 text-xs font-medium text-[#e0a82e]">
            <Award className="h-4 w-4" />
            Siegerehrung · Nach {rounds} Runden
          </div>
          <h2
            className="mt-1.5 text-3xl font-semibold text-[#faf6ed]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {tiedTop.length > 1
              ? `Gleichstand an der Spitze: ${tiedTop.map((t) => t.player.name).join(' & ')}`
              : `${winnerRow.player.name} gewinnt ${GAME_NAME}`}
          </h2>
          <p className="mt-1 text-sm text-[#c4d3df] tabular-nums">
            Endstand: {winnerRow.totalScore} Punkte ({winnerRow.player.visitedCityIds.length} besuchte
            Städte)
            {finisherRow && finisherRow.player.id !== winnerRow.player.id && (
              <>
                {' · '}Erster am Heimatort: {finisherRow.player.name} (
                {CITY_BY_ID[finisherRow.player.homeCityId].name})
              </>
            )}
          </p>
        </div>

        <div className="px-6 py-5 sm:px-8 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#26394a] text-[11px] font-medium text-[#95aab9]">
                <th className="py-2 pr-3">Platz</th>
                <th className="py-2 pr-3">Reisender</th>
                <th className="py-2 px-2 text-right">Ziele</th>
                <th className="py-2 px-2 text-right">Heimkehr</th>
                <th className="py-2 px-2 text-right">Tickets</th>
                <th className="py-2 px-2 text-right">Offen</th>
                <th className="py-2 pl-3 text-right">Punkte</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f3040] tabular-nums">
              {standings.map((row) => (
                <tr key={row.player.id} className={row.rank === 1 ? 'bg-[#e0a82e]/10' : ''}>
                  <td className="py-3 pr-3 font-mono font-semibold text-[#e0a82e]">#{row.rank}</td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: row.player.colorHex }}
                      >
                        {row.player.colorGlyph}
                      </span>
                      <span className="font-medium text-[#faf6ed] truncate max-w-[150px]">
                        {row.player.name}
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
                  <td className="py-3 px-2 text-right font-mono text-[#ef8a84]">
                    {row.remainingPenalty}
                  </td>
                  <td className="py-3 pl-3 text-right font-mono text-base font-semibold text-white">
                    {row.totalScore}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#253748] px-6 py-4 sm:px-8">
          <button
            type="button"
            onClick={onBackToMenu}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#3a5368] px-4 py-2 text-sm font-medium text-[#d8e3ec] hover:border-white/50 hover:text-white transition-colors cursor-pointer"
          >
            <Home className="h-4 w-4" />
            Zur Einrichtung
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            {isProbe && onJoinGame && (
              <button
                type="button"
                onClick={onJoinGame}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#3a5368] bg-[#162736] px-4 py-2 text-sm font-semibold text-[#faf6ed] hover:border-[#e0a82e] transition-colors cursor-pointer"
              >
                <Smartphone className="h-4 w-4 text-[#7eb2ff]" />
                {I18N.tutorial.joinGame}
              </button>
            )}
            {isProbe && onPlayWithFriends && (
              <button
                type="button"
                onClick={onPlayWithFriends}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#e0a82e] px-5 py-2 text-sm font-semibold text-[#111820] hover:bg-[#eab847] transition-colors cursor-pointer"
              >
                <Monitor className="h-4 w-4" />
                {I18N.tutorial.playWithFriends}
              </button>
            )}
            <button
              type="button"
              onClick={onPlayAgain}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                isProbe
                  ? 'border border-[#3a5368] bg-[#162736] text-[#faf6ed] hover:border-[#e0a82e]'
                  : 'bg-[#e0a82e] text-[#111820] hover:bg-[#eab847]'
              }`}
            >
              <Play className="h-4 w-4 fill-current" />
              {isProbe ? I18N.tutorial.retryProbe : 'Nochmal spielen'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

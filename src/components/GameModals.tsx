import React from 'react';
import { Award, CheckCircle2, Eye, Home, Play, RotateCcw, X } from 'lucide-react';
import { CityCard } from './CityCard';
import { City, DiscoveredCityEvent, Player, ScoreBreakdown } from '../types/game';

interface RulesModalProps {
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
    <div className="animate-card-pop max-h-[88vh] w-full max-w-2xl overflow-y-auto atlas-scroll rounded-2xl border border-[#344b60] bg-[#132230] p-6 text-[#e8eef3] shadow-2xl sm:p-8">
      <div className="flex items-start justify-between gap-4 border-b border-[#253748] pb-4">
        <div>
          <div className="text-xs font-medium text-[#e0a82e]">Spielanleitung</div>
          <h2
            className="mt-1 text-2xl font-semibold text-[#faf6ed]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            So funktioniert Weltreise
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Schließen"
          className="rounded-lg p-2 text-[#9eb1c0] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-5 space-y-5 text-sm leading-relaxed text-[#cfdbe5]">
        <div>
          <h3 className="font-semibold text-[#faf6ed]">1. Ziel des Spiels</h3>
          <p className="mt-1">
            Zu Beginn erhält jeder Spieler geheime Städtekarten aus drei Regionen:
            <strong className="text-[#ef8a84]"> Rot (Norden)</strong>,{' '}
            <strong className="text-[#6fcf97]">Grün (Mitte)</strong> und{' '}
            <strong className="text-[#f3a860]">Orange (Süden)</strong>. Eine Karte bildet deinen{' '}
            <strong>Start- und Zielort</strong> (mit Fähnchen markiert). Besuche alle übrigen
            Pflichtstädte und kehre als Erster nach Hause zurück.
          </p>
        </div>

        <div>
          <h3 className="font-semibold text-[#faf6ed]">2. Dein Spielzug</h3>
          <p className="mt-1">
            Würfle und ziehe deine Spielfigur entlang der Land- und Seerouten bis zu der gewürfelten
            Augenzahl. Sobald du eine eigene Zielstadt erreichst <em>oder passierst</em>, wird die
            Städtekarte automatisch aufgedeckt und als besucht gewertet. Innerhalb eines Zuges darf
            nicht auf derselben Strecke zurückgegangen werden.
          </p>
        </div>

        <div>
          <h3 className="font-semibold text-[#faf6ed]">3. Flugtickets & Fluglinien</h3>
          <p className="mt-1">
            Stehst du auf einer Stadt mit <strong>Flughafen-Symbol</strong> (weißer Punkt in der
            Mitte), kannst du vor dem Würfeln <strong>1 Flugticket</strong> einlösen, um direkt über
            eine der goldenen gestrichelten Fluglinien zu einem verbundenen Kontinent zu fliegen.
          </p>
        </div>

        <div>
          <h3 className="font-semibold text-[#faf6ed]">4. Aktionskarten</h3>
          <ul className="mt-1.5 space-y-1.5 list-disc pl-5">
            <li>
              <strong>Besuch:</strong> Springe anstelle zu würfeln direkt in die Stadt eines
              gewählten Mitspielers.
            </li>
            <li>
              <strong>Einladung:</strong> Hole einen Mitspieler taktisch in deine Stadt und würfle
              anschließend normal weiter.
            </li>
            <li>
              <strong>Kartentausch:</strong> Tausche eine deiner offenen Zielkarten gegen eine
              neue Karte derselben Farbe vom verdeckten Stapel.
            </li>
          </ul>
        </div>

        <div>
          <h3 className="font-semibold text-[#faf6ed]">5. Spielende & Wertung</h3>
          <p className="mt-1">
            Sobald ein Spieler alle Pflichtziele besucht hat und wieder auf seinem Heimatort landet,
            endet die Partie. Für jedes besuchte Ziel gibt es <strong>+2 Punkte</strong>, für die
            erste Rückkehr nach Hause <strong>+4 Bonus-Punkte</strong>, pro ungenutztem Flugticket{' '}
            <strong>+1 Punkt</strong> und für jede noch offene Zielkarte{' '}
            <strong>−1 Punkt</strong>.
          </p>
        </div>
      </div>

      <div className="mt-6 flex justify-end border-t border-[#253748] pt-4">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-[#e0a82e] px-5 py-2 text-sm font-semibold text-[#111820] hover:bg-[#eab847] transition-colors cursor-pointer"
        >
          Verstanden
        </button>
      </div>
    </div>
  </div>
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
                ? 'Alle Pflichtziele besucht — die Weltreise ist vollendet.'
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
  rounds: number;
  onPlayAgain: () => void;
  onBackToMenu: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  standings,
  rounds,
  onPlayAgain,
  onBackToMenu,
}) => {
  const winner = standings[0];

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
            {winner.player.name} gewinnt die Weltreise
          </h2>
          <p className="mt-1 text-sm text-[#c4d3df] tabular-nums">
            Endstand: {winner.totalScore} Punkte ({winner.player.visitedCityIds.length} besuchte
            Städte)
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
            className="inline-flex items-center gap-2 rounded-lg border border-[#3a5368] px-4 py-2 text-sm font-medium text-[#d8e3ec] hover:border-white/50 hover:text-white transition-colors cursor-pointer"
          >
            <Home className="h-4 w-4" />
            Zur Einrichtung
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="inline-flex items-center gap-2 rounded-lg bg-[#e0a82e] px-5 py-2 text-sm font-semibold text-[#111820] hover:bg-[#eab847] transition-colors cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            Nochmal spielen
          </button>
        </div>

        {/* Hidden accessibility fallback icon guard */}
        <RotateCcw className="hidden" />
      </div>
    </div>
  );
};

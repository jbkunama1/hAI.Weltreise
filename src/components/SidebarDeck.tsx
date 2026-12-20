import React from 'react';
import { Compass, Flag, Plane } from 'lucide-react';
import {
  ACTION_CARD_TYPES,
  ActionCardType,
  CITY_BY_ID,
  City,
  Player,
  ScoreBreakdown,
  TurnStep,
} from '../../shared/engine';
import { ACTION_CARD_META } from '../data/assets';
import { CityCard } from './CityCard';
import { DiceWidget } from './DiceWidget';

interface SidebarDeckProps {
  players: Player[];
  currentPlayer: Player;
  standings: ScoreBreakdown[];
  turnStep: TurnStep;
  diceValue: number | null;
  rolling: boolean;
  isHumanTurn: boolean;
  distanceFromCurrent: Record<string, number>;
  sidebarTab: 'hand' | 'standings';
  onTabChange: (tab: 'hand' | 'standings') => void;
  onRollDice: () => void;
  onToggleFlight: () => void;
  onPlayActionCard: (card: ActionCardType) => void;
  onSelectPlayerTarget: (playerId: string) => void;
  onCancelSubMode: () => void;
  onSwapCityCard: (cityId: string) => void;
  onFocusMap: (cityId: string) => void;
  onInspectCity: (city: City) => void;
}

export const SidebarDeck: React.FC<SidebarDeckProps> = ({
  players,
  currentPlayer,
  standings,
  turnStep,
  diceValue,
  rolling,
  isHumanTurn,
  distanceFromCurrent,
  sidebarTab,
  onTabChange,
  onRollDice,
  onToggleFlight,
  onPlayActionCard,
  onSelectPlayerTarget,
  onCancelSubMode,
  onSwapCityCard,
  onFocusMap,
  onInspectCity,
}) => {
  const atAirport = Boolean(CITY_BY_ID[currentPlayer.currentCityId].isAirport);
  const canFly =
    isHumanTurn && turnStep === 'CHOOSE_ACTION' && atAirport && currentPlayer.flightTickets > 0;

  const actionCounts = currentPlayer.actionCards.reduce<Record<ActionCardType, number>>(
    (acc, card) => {
      acc[card] = (acc[card] ?? 0) + 1;
      return acc;
    },
    { blitzbesuch: 0, einladung: 0, zielwechsel: 0 }
  );

  const turnInstruction = (() => {
    if (currentPlayer.isBot) {
      return `${currentPlayer.name} plant den nächsten Zug …`;
    }
    switch (turnStep) {
      case 'CHOOSE_ACTION':
        return 'Würfle, löse ein Flugticket ein oder spiele eine Aktionskarte (beendet den Zug).';
      case 'MOVING':
        return `Wähle eines der markierten Ziele auf der Weltkarte (bis zu ${diceValue} Schritte).`;
      case 'FLIGHT_SELECT':
        return 'Wähle einen goldenen Zielflughafen für dein Flugticket.';
      case 'ACTION_BLITZBESUCH':
        return 'Klicke auf einen Mitspieler auf der Karte oder in der Liste für Blitzbesuch.';
      case 'ACTION_EINLADUNG':
        return 'Wähle einen Mitspieler, den du in deine Stadt einlädst.';
      case 'ACTION_ZIELWECHSEL':
        return 'Klicke unten auf eine deiner Zielkarten für den Zielwechsel.';
      default:
        return '';
    }
  })();

  const opponents = players.filter((p) => p.id !== currentPlayer.id);
  const isSelectingOpponent =
    isHumanTurn && (turnStep === 'ACTION_BLITZBESUCH' || turnStep === 'ACTION_EINLADUNG');

  return (
    <aside className="flex w-full shrink-0 flex-col border-t border-[#223445] bg-[#101e2b] lg:w-[356px] lg:border-l lg:border-t-0">
      <div className="shrink-0 border-b border-[#223445] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: currentPlayer.colorHex }}
              >
                {currentPlayer.colorGlyph}
              </span>
              <h2
                className="truncate text-lg font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {currentPlayer.name}
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#b5c7d6]">{turnInstruction}</p>
          </div>

          <DiceWidget
            value={diceValue}
            rolling={rolling}
            onClick={isHumanTurn && turnStep === 'CHOOSE_ACTION' ? onRollDice : undefined}
            disabled={!isHumanTurn || turnStep !== 'CHOOSE_ACTION' || rolling}
          />
        </div>

        {isSelectingOpponent && (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#213344] pt-3">
            {opponents.map((op) => (
              <button
                key={op.id}
                type="button"
                onClick={() => onSelectPlayerTarget(op.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#a855f7]/60 bg-[#2b1f3b] px-2.5 py-1.5 text-xs font-medium text-[#eedaff] hover:bg-[#3b2952] transition-colors cursor-pointer whitespace-nowrap"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: op.colorHex }}
                />
                {op.name} ({CITY_BY_ID[op.currentCityId].name})
              </button>
            ))}
            <button
              type="button"
              onClick={onCancelSubMode}
              className="rounded-lg px-2.5 py-1.5 text-xs text-[#9fb2c2] hover:text-white cursor-pointer"
            >
              Abbrechen
            </button>
          </div>
        )}

        <div className="mt-3.5 flex items-center gap-2">
          <button
            type="button"
            disabled={!isHumanTurn || turnStep !== 'CHOOSE_ACTION' || rolling}
            onClick={onRollDice}
            className="flex-1 rounded-lg bg-[#e0a82e] px-4 py-2 text-sm font-semibold text-[#111820] transition-colors hover:bg-[#eab847] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            {rolling ? 'Würfelt …' : 'Würfeln'}
          </button>

          <button
            type="button"
            disabled={!isHumanTurn || (turnStep !== 'FLIGHT_SELECT' && !canFly)}
            onClick={onToggleFlight}
            title={
              atAirport
                ? `${currentPlayer.flightTickets} Flugticket(s) verfügbar`
                : 'Nur an Flughäfen nutzbar'
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 ${
              turnStep === 'FLIGHT_SELECT'
                ? 'border-[#f5c249] bg-[#e0a82e]/25 text-[#ffe190]'
                : 'border-[#334b61] bg-[#162635] text-[#f0d07a] hover:border-[#e0a82e]'
            }`}
          >
            <Plane className="h-3.5 w-3.5" />
            <span className="tabular-nums">{currentPlayer.flightTickets}</span>
          </button>
        </div>

        {!currentPlayer.isBot && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {ACTION_CARD_TYPES.map((cardType) => {
              const count = actionCounts[cardType];
              const meta = ACTION_CARD_META[cardType];
              const isActive =
                (cardType === 'blitzbesuch' && turnStep === 'ACTION_BLITZBESUCH') ||
                (cardType === 'einladung' && turnStep === 'ACTION_EINLADUNG') ||
                (cardType === 'zielwechsel' && turnStep === 'ACTION_ZIELWECHSEL');
              const disabled =
                !isHumanTurn ||
                count === 0 ||
                (cardType === 'zielwechsel' && currentPlayer.targetCityIds.length === 0) ||
                (turnStep !== 'CHOOSE_ACTION' && !isActive);

              return (
                <button
                  key={cardType}
                  type="button"
                  disabled={disabled}
                  onClick={() => onPlayActionCard(cardType)}
                  title={meta.fullDesc}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-35 ${
                    isActive
                      ? 'border-[#e0a82e] bg-[#e0a82e]/20 text-[#ffe190]'
                      : 'border-[#2b3f52] bg-[#142331] text-[#d5e0e9] hover:border-[#52708a]'
                  }`}
                >
                  <Compass className="h-3 w-3 shrink-0" />
                  {meta.title}
                  <span className="font-mono text-[10px] text-[#9eb1c0] tabular-nums">×{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="shrink-0 px-4 pt-3">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0b1620] p-1 border border-[#223445]">
          <button
            type="button"
            onClick={() => onTabChange('hand')}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              sidebarTab === 'hand' ? 'bg-[#223547] text-white' : 'text-[#8ea3b5] hover:text-white'
            }`}
          >
            Reiseziele ({currentPlayer.targetCityIds.length})
          </button>
          <button
            type="button"
            onClick={() => onTabChange('standings')}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              sidebarTab === 'standings'
                ? 'bg-[#223547] text-white'
                : 'text-[#8ea3b5] hover:text-white'
            }`}
          >
            Mitspieler ({players.length})
          </button>
        </div>
      </div>

      <div className="atlas-scroll flex-1 overflow-y-auto px-4 py-3">
        {sidebarTab === 'hand' ? (
          currentPlayer.isBot ? (
            <div className="rounded-xl border border-[#243647] bg-[#13212f] p-4 text-xs leading-relaxed text-[#9eb1c0]">
              Die Zielkarten von <strong className="text-[#f2ede2]">{currentPlayer.name}</strong>{' '}
              bleiben geheim. Bereits erreichte Ziele:{' '}
              <span className="font-mono text-[#6fcf97] tabular-nums">
                {currentPlayer.visitedCityIds.length}
              </span>
              {' · '}Offen:{' '}
              <span className="font-mono text-[#e0a82e] tabular-nums">
                {currentPlayer.targetCityIds.length}
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="mb-2.5">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[#e0a82e]">
                  <Flag className="h-3 w-3" />
                  {currentPlayer.allTargetsCompleted
                    ? 'Jetzt zurück zum Heimatort!'
                    : 'Dein Start- und Zielort'}
                </div>
                <CityCard
                  compact
                  city={CITY_BY_ID[currentPlayer.homeCityId]}
                  isHome
                  distance={distanceFromCurrent[currentPlayer.homeCityId]}
                  onFocusMap={onFocusMap}
                />
              </div>

              {currentPlayer.targetCityIds.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#9eb1c0]">
                    {turnStep === 'ACTION_ZIELWECHSEL'
                      ? 'Wähle eine Karte für den Zielwechsel'
                      : 'Offene Pflichtreiseziele'}
                  </div>
                  {currentPlayer.targetCityIds.map((cid) => (
                    <CityCard
                      key={cid}
                      compact
                      city={CITY_BY_ID[cid]}
                      distance={distanceFromCurrent[cid]}
                      isSwapSelectable={turnStep === 'ACTION_ZIELWECHSEL'}
                      onFocusMap={onFocusMap}
                      onSelectSwap={onSwapCityCard}
                    />
                  ))}
                </div>
              )}

              {currentPlayer.visitedCityIds.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <div className="text-[11px] font-medium text-[#6fcf97]">
                    Bereits erreicht ({currentPlayer.visitedCityIds.length})
                  </div>
                  {currentPlayer.visitedCityIds.map((cid) => (
                    <CityCard
                      key={`vis_${cid}`}
                      compact
                      city={CITY_BY_ID[cid]}
                      isVisited
                      onFocusMap={(id) => onInspectCity(CITY_BY_ID[id])}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        ) : (
          <div className="space-y-2">
            {standings.map((row) => {
              const p = row.player;
              const isTurn = p.id === currentPlayer.id;
              return (
                <div
                  key={p.id}
                  className={`rounded-lg border px-3 py-2.5 ${
                    isTurn ? 'border-[#e0a82e]/65 bg-[#1b2b39]' : 'border-[#223547] bg-[#132230]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: p.colorHex }}
                      >
                        {p.colorGlyph}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#faf6ed]">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-[#9eb1c0] truncate">
                          {CITY_BY_ID[p.currentCityId].name} · Start: {CITY_BY_ID[p.homeCityId].name}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-xs font-semibold text-[#6fcf97]">
                        {p.visitedCityIds.length}/
                        {p.visitedCityIds.length + p.targetCityIds.length}
                      </div>
                      <div className="text-[10px] text-[#9eb1c0]">{p.flightTickets} Flüge</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};

import React, { useState } from 'react';
import { Compass, Play, Plus, RotateCcw, Trash2, Users, Volume2, VolumeX } from 'lucide-react';
import { GAME_ASSETS } from '../data/assets';
import { useSoundMute } from '../utils/audio';
import { HelpButton } from './HelpModal';
import {
  BotDifficulty,
  DEFAULT_STARTING_ACTIONS,
  GAME_NAME,
  GameConfig,
  PLAYER_COLORS,
  PlayerConfig,
} from '../../shared/engine';

interface TitleScreenProps {
  hasSavedGame: boolean;
  savedSummary?: string;
  onStartGame: (config: GameConfig) => void;
  onResumeGame: () => void;
  onStartProbe?: () => void;
  onOpenRules: () => void;
}

const DEFAULT_PLAYERS: PlayerConfig[] = [
  { name: 'Du', colorId: 'cobalt', isBot: false, botDifficulty: 'mittel' },
  { name: 'Clara (KI)', colorId: 'crimson', isBot: true, botDifficulty: 'mittel' },
  { name: 'Lukas (KI)', colorId: 'emerald', isBot: true, botDifficulty: 'taktisch' },
];

const BOT_NAMES = ['Clara (KI)', 'Lukas (KI)', 'Sofia (KI)', 'Jonas (KI)', 'Mila (KI)', 'Ben (KI)'];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSavedGame,
  savedSummary,
  onStartGame,
  onResumeGame,
  onStartProbe,
  onOpenRules,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [players, setPlayers] = useState<PlayerConfig[]>(DEFAULT_PLAYERS);
  const [cardsPerRegion, setCardsPerRegion] = useState<2 | 3>(3);
  const [startingTickets, setStartingTickets] = useState(3);
  const [passAndPlayCurtain, setPassAndPlayCurtain] = useState(true);
  const [showTargetHints, setShowTargetHints] = useState(true);
  const [muted, toggleMute] = useSoundMute();

  const humanCount = players.filter((p) => !p.isBot).length;

  const addPlayer = () => {
    if (players.length >= 6) return;
    const usedIds = new Set(players.map((p) => p.colorId));
    const nextColor = PLAYER_COLORS.find((c) => !usedIds.has(c.id)) ?? PLAYER_COLORS[players.length % 6];
    setPlayers((prev) => [
      ...prev,
      {
        name: BOT_NAMES[prev.length % BOT_NAMES.length],
        colorId: nextColor.id,
        isBot: true,
        botDifficulty: 'mittel',
      },
    ]);
  };

  const removePlayer = (index: number) => {
    if (players.length <= 2) return;
    setPlayers((prev) => prev.filter((_, i) => i !== index));
  };

  const updatePlayer = (index: number, patch: Partial<PlayerConfig>) => {
    setPlayers((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  };

  const handleStart = () => {
    onStartGame({
      players,
      cardsPerRegion,
      startingTickets,
      startingActions: DEFAULT_STARTING_ACTIONS,
      passAndPlayCurtain: humanCount >= 2 ? passAndPlayCurtain : false,
      showTargetHints,
    });
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#0c1721] text-[#f2ede2]">
      {/* Background Hero Photography with Measured Scrim */}
      <div className="fixed inset-0 z-0">
        {!heroImgFailed && (
          <img
            src={GAME_ASSETS.heroCompass}
            alt={`${GAME_NAME} Spielplan mit Kompass und Spielfiguren`}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-full w-full object-cover object-center opacity-50"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-br from-[#0b1620]/92 via-[#0d1c29]/82 to-[#0b1620]/96" />
      </div>

      {/* Minimal Top Bar */}
      <header className="relative z-10 mx-auto flex max-w-[1220px] items-center justify-between gap-8 px-6 py-5">
        <span
          className="text-xl font-semibold tracking-tight text-[#f7f2e7] whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {GAME_NAME}
        </span>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
            aria-pressed={muted}
            title={muted ? 'Ton einschalten (M)' : 'Ton stummschalten (M)'}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer ${
              muted
                ? 'border-[#304558] text-[#9fb2c2] hover:border-[#4b6a84] hover:text-white'
                : 'border-[#e0a82e]/50 bg-[#e0a82e]/10 text-[#f5c249] hover:border-[#e0a82e]'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span className="hidden sm:inline">{muted ? 'Stumm' : 'Ton'}</span>
          </button>
          <HelpButton onClick={onOpenRules} />
        </div>
      </header>

      {/* Main Split Content */}
      <main className="relative z-10 mx-auto grid max-w-[1220px] grid-cols-1 gap-10 px-6 pb-16 pt-6 lg:grid-cols-12 lg:items-start lg:gap-12 lg:pt-12">
        {/* Left Editorial Hero Column */}
        <section className="lg:col-span-5 lg:pt-6">
          <p className="text-xs font-medium text-[#e0a82e]">
            Klassisches Brettspiel · 2 bis 6 Spieler
          </p>
          <h1
            className="mt-3 text-balance font-semibold leading-[1.06] tracking-tight text-[#faf6ed]"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(2.5rem, 4.4vw, 4rem)',
            }}
          >
            Eine Reise um die ganze Welt
          </h1>
          <p className="mt-5 max-w-[46ch] text-[15px] leading-relaxed text-[#c6d3de]">
            Ziehe geheime Städtekarten in drei Regionen — Rot im Norden, Grün in der Mitte und
            Orange im Süden. Verbinde deine Route mit Würfelglück, Flugtickets und Aktionskarten
            und kehre als Erster zu deinem Startort zurück.
          </p>

          {/* Compact regional breakdown strip */}
          <div className="mt-8 grid grid-cols-3 gap-4 border-t border-[#2d4052] pt-6">
            <div>
              <div className="text-xs font-semibold text-[#ef8a84]">Rot · Nord</div>
              <div className="mt-1 font-mono text-lg font-medium text-[#f7f2e7] tabular-nums">
                20 Städte
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-[#6fcf97]">Grün · Mitte</div>
              <div className="mt-1 font-mono text-lg font-medium text-[#f7f2e7] tabular-nums">
                20 Städte
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-[#f3a860]">Orange · Süd</div>
              <div className="mt-1 font-mono text-lg font-medium text-[#f7f2e7] tabular-nums">
                20 Städte
              </div>
            </div>
          </div>

          {onStartProbe && (
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onStartProbe}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#e0a82e]/60 bg-[#e0a82e]/15 px-5 py-2.5 text-sm font-semibold text-[#ffd87a] hover:bg-[#e0a82e]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] transition-colors cursor-pointer"
              >
                <Compass className="h-4 w-4" />
                Probespielen (Tutorial)
              </button>
            </div>
          )}

          {/* Resume saved game button if available */}
          {hasSavedGame && (
            <div className="mt-6 rounded-xl border border-[#e0a82e]/45 bg-[#192632]/90 p-4 backdrop-blur-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-[#e0a82e]">Gespeicherte Partie</div>
                  <div className="mt-0.5 text-sm text-[#f2ede2]">{savedSummary}</div>
                </div>
                <button
                  type="button"
                  onClick={onResumeGame}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#e0a82e] bg-[#e0a82e]/15 px-4 py-2 text-sm font-semibold text-[#ffd87a] hover:bg-[#e0a82e]/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-4 w-4" />
                  Fortsetzen
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right Game Setup Card */}
        <section className="lg:col-span-7">
          <div className="rounded-2xl border border-[#2f4558] bg-[#111f2c]/92 p-6 shadow-2xl backdrop-blur-md sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#253748] pb-4">
              <div className="flex items-center gap-2.5">
                <Users className="h-5 w-5 text-[#e0a82e]" />
                <h2
                  className="text-xl font-semibold text-[#faf6ed]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Partie einrichten
                </h2>
              </div>
              {players.length < 6 && (
                <button
                  type="button"
                  onClick={addPlayer}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#3a5368] px-3 py-1.5 text-xs font-medium text-[#d9e4ec] hover:border-[#e0a82e] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Spieler hinzufügen
                </button>
              )}
            </div>

            {/* Player List */}
            <div className="mt-4 space-y-2.5">
              {players.map((p, idx) => {
                const colorSpec = PLAYER_COLORS.find((c) => c.id === p.colorId) ?? PLAYER_COLORS[idx];
                return (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center gap-2.5 rounded-lg border border-[#243647] bg-[#162533] px-3 py-2.5"
                  >
                    {/* Color Selector */}
                    <button
                      type="button"
                      title="Spielfarbe wechseln"
                      onClick={() => {
                        const used = new Set(players.filter((_, i) => i !== idx).map((x) => x.colorId));
                        const currIdx = PLAYER_COLORS.findIndex((c) => c.id === p.colorId);
                        let nextIdx = (currIdx + 1) % PLAYER_COLORS.length;
                        for (let tries = 0; tries < PLAYER_COLORS.length; tries++) {
                          if (!used.has(PLAYER_COLORS[nextIdx].id)) break;
                          nextIdx = (nextIdx + 1) % PLAYER_COLORS.length;
                        }
                        updatePlayer(idx, { colorId: PLAYER_COLORS[nextIdx].id });
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-[#fffdf7]/80 text-xs font-bold text-white shadow cursor-pointer transition-transform hover:scale-105"
                      style={{ backgroundColor: colorSpec.hex }}
                    >
                      {colorSpec.glyph}
                    </button>

                    {/* Player Name Input */}
                    <input
                      type="text"
                      value={p.name}
                      maxLength={16}
                      onChange={(e) => updatePlayer(idx, { name: e.target.value })}
                      aria-label={`Name für Spieler ${idx + 1}`}
                      className="min-w-[120px] flex-1 rounded-md border border-transparent bg-[#0f1b26] px-2.5 py-1.5 text-sm text-[#f7f2e7] placeholder-[#6c8194] focus:border-[#e0a82e] focus:outline-none"
                    />

                    {/* Human / Bot Segmented Toggle */}
                    <div className="flex items-center rounded-md bg-[#0e1a24] p-0.5 border border-[#243647]">
                      <button
                        type="button"
                        onClick={() =>
                          updatePlayer(idx, {
                            isBot: false,
                            name: p.name.replace(' (KI)', '') || `Spieler ${idx + 1}`,
                          })
                        }
                        className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          !p.isBot ? 'bg-[#2a3f53] text-white' : 'text-[#8ea3b5] hover:text-white'
                        }`}
                      >
                        Mensch
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePlayer(idx, {
                            isBot: true,
                            name: p.name.includes('(KI)') ? p.name : `${p.name} (KI)`,
                          })
                        }
                        className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          p.isBot ? 'bg-[#2a3f53] text-white' : 'text-[#8ea3b5] hover:text-white'
                        }`}
                      >
                        KI
                      </button>
                    </div>

                    {/* Bot Difficulty */}
                    {p.isBot && (
                      <select
                        value={p.botDifficulty}
                        onChange={(e) =>
                          updatePlayer(idx, { botDifficulty: e.target.value as BotDifficulty })
                        }
                        aria-label={`Schwierigkeit für ${p.name}`}
                        className="rounded-md border border-[#2b4054] bg-[#0e1a24] px-2 py-1.5 text-xs text-[#d6e1ea] focus:border-[#e0a82e] focus:outline-none cursor-pointer"
                      >
                        <option value="leicht">Leicht</option>
                        <option value="mittel">Mittel</option>
                        <option value="taktisch">Taktisch</option>
                      </select>
                    )}

                    {/* Remove Button */}
                    {players.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removePlayer(idx)}
                        aria-label={`${p.name} entfernen`}
                        className="rounded-md p-1.5 text-[#7f95a7] hover:bg-[#c83e37]/20 hover:text-[#f89b96] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Game Variant Options */}
            <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#253748] pt-5 sm:grid-cols-2">
              <div>
                <div className="text-xs font-medium text-[#9fb2c2]">Reiselänge</div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg bg-[#0d1924] p-1 border border-[#243647]">
                  <button
                    type="button"
                    onClick={() => setCardsPerRegion(2)}
                    className={`rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      cardsPerRegion === 2
                        ? 'bg-[#e0a82e] text-[#111820] font-semibold'
                        : 'text-[#b5c6d4] hover:text-white'
                    }`}
                  >
                    Kurz (5 Ziele)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardsPerRegion(3)}
                    className={`rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      cardsPerRegion === 3
                        ? 'bg-[#e0a82e] text-[#111820] font-semibold'
                        : 'text-[#b5c6d4] hover:text-white'
                    }`}
                  >
                    Klassisch (8 Ziele)
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-[#9fb2c2]">Flugtickets zu Beginn</div>
                <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg bg-[#0d1924] p-1 border border-[#243647]">
                  {[2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setStartingTickets(count)}
                      className={`rounded-md px-3 py-2 text-xs font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                        startingTickets === count
                          ? 'bg-[#2a3f53] text-white font-semibold'
                          : 'text-[#b5c6d4] hover:text-white'
                      }`}
                    >
                      {count} Stück
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Subtle toggles */}
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#b5c6d4]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showTargetHints}
                  onChange={(e) => setShowTargetHints(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#e0a82e]"
                />
                Eigene Zielstädte auf der Karte markieren
              </label>
              {humanCount >= 2 && (
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={passAndPlayCurtain}
                    onChange={(e) => setPassAndPlayCurtain(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#e0a82e]"
                  />
                  Sichtschutz zwischen Spielern aktivieren
                </label>
              )}
            </div>

            {/* Primary Start CTA */}
            <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#253748] pt-5">
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#e0a82e] px-7 py-3 text-sm font-semibold text-[#111820] shadow-lg transition-all duration-150 hover:bg-[#eab847] active:scale-[0.99] cursor-pointer whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                {GAME_NAME} starten
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

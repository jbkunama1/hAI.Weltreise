import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Dices,
  HelpCircle,
  Home,
  Plane,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ActionCardType,
  BotDifficulty,
  CITY_BY_ID,
  GAME_NAME,
  MoveOption,
  computeFlightOptions,
  computeReachableMoves,
} from '../../shared/engine';
import {
  QUIZ_TIMER_SECONDS,
  buildPlayJoinUrl,
  type InactivityMode,
  type PublicDiscoveryEvent,
  type QuizLevel,
} from '../../shared/multiplayer';
import { CityCard } from '../components/CityCard';
import { DiceWidget } from '../components/DiceWidget';
import { HelpButton, HelpModal } from '../components/HelpModal';
import { PublicGameOverModal } from '../components/PublicGameOverModal';
import { WorldBoard } from '../components/WorldBoard';
import { ACTION_CARD_META } from '../data/assets';
import { useMultiplayerSocket } from '../hooks/useMultiplayerSocket';
import { I18N, translateErrorToast } from '../i18n';
import { soundEngine, useSoundMute } from '../utils/audio';
import {
  clearHostSession,
  loadHostSession,
  saveHostSession,
} from '../utils/mpSession';
import { usePublicBaseUrl } from '../utils/publicUrl';

type DemoSubMode = 'NONE' | 'FLIGHT' | 'BLITZBESUCH' | 'EINLADUNG' | 'ZIELWECHSEL';

export const HostPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const mp = useMultiplayerSocket();
  const initAttemptedRef = useRef(false);

  const [newBotDifficulty, setNewBotDifficulty] = useState<BotDifficulty>('mittel');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showDiceOverlay, setShowDiceOverlay] = useState(false);
  const [activeDiscovery, setActiveDiscovery] = useState<PublicDiscoveryEvent | null>(null);
  const [inspectedCityId, setInspectedCityId] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [demoSubMode, setDemoSubMode] = useState<DemoSubMode>('NONE');
  const [muted, toggleMute] = useSoundMute();

  const lastRollSeqRef = useRef(0);
  const lastDiscoveryIdRef = useRef<string | null>(null);
  const lastLogIdRef = useRef<string | null>(null);
  const lastQuizSoundKeyRef = useRef<string | null>(null);
  const lastWinnerIdRef = useRef<string | null>(null);
  const lastGameRoomRef = useRef<string | null>(null);
  const diceTimerRef = useRef<number | null>(null);
  const discoveryTimerRef = useRef<number | null>(null);

  // Tastaturbedienung am Host (Escape schließt Modale/Untermodi, M schaltet Ton um)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') {
        setShowHelp(false);
        setConfirmLeaveOpen(false);
        setInspectedCityId(null);
        setActiveDiscovery(null);
        setDemoSubMode('NONE');
      } else if (e.key.toLowerCase() === 'm') {
        soundEngine.toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Tick countdown clock once per second
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  // Create or reconnect host room once socket connects
  useEffect(() => {
    if (!mp.connected || initAttemptedRef.current) return;
    initAttemptedRef.current = true;

    const urlCode = searchParams.get('code')?.toUpperCase();
    const stored = loadHostSession();

    const createFresh = async () => {
      const res = await mp.createRoom();
      if (res.ok && res.code && res.sessionToken) {
        saveHostSession({ code: res.code, sessionToken: res.sessionToken, role: 'host' });
        setSearchParams({ code: res.code }, { replace: true });
      }
    };

    if (stored && stored.role === 'host' && (!urlCode || stored.code === urlCode)) {
      mp.joinRoom({ code: stored.code, sessionToken: stored.sessionToken }).then((res) => {
        if (res.ok && res.code && res.sessionToken) {
          saveHostSession({ code: res.code, sessionToken: res.sessionToken, role: 'host' });
          setSearchParams({ code: res.code }, { replace: true });
        } else {
          clearHostSession();
          createFresh();
        }
      });
    } else {
      createFresh();
    }
  }, [mp.connected, mp.createRoom, mp.joinRoom, searchParams, setSearchParams]);

  // Animate large dice overlay on new roll
  useEffect(() => {
    const roll = mp.publicState?.lastRoll;
    if (!roll || roll.seq === lastRollSeqRef.current) return;
    lastRollSeqRef.current = roll.seq;
    setShowDiceOverlay(true);
    soundEngine.diceRoll();
    if (diceTimerRef.current !== null) window.clearTimeout(diceTimerRef.current);
    diceTimerRef.current = window.setTimeout(() => {
      setShowDiceOverlay(false);
      diceTimerRef.current = null;
    }, 2400);
  }, [mp.publicState?.lastRoll]);

  // Display large CityCard postcard when a player reaches a target city or home
  useEffect(() => {
    const disc = mp.publicState?.discovery;
    if (!disc || disc.id === lastDiscoveryIdRef.current) return;
    lastDiscoveryIdRef.current = disc.id;
    setActiveDiscovery(disc);
    if (!mp.publicState?.winnerId) {
      if (disc.isHomeReturn) {
        soundEngine.homeReturned();
      } else {
        soundEngine.cityDiscovered();
      }
    }
    if (discoveryTimerRef.current !== null) window.clearTimeout(discoveryTimerRef.current);
    discoveryTimerRef.current = window.setTimeout(() => {
      setActiveDiscovery(null);
      discoveryTimerRef.current = null;
    }, 4500);
  }, [mp.publicState?.discovery, mp.publicState?.winnerId]);

  // Play card-draw jingle when a match starts on Beamer
  useEffect(() => {
    const pub = mp.publicState;
    if (!pub) {
      lastGameRoomRef.current = null;
      lastLogIdRef.current = null;
      lastWinnerIdRef.current = null;
      lastQuizSoundKeyRef.current = null;
      return;
    }
    if (lastGameRoomRef.current !== pub.roomCode) {
      lastGameRoomRef.current = pub.roomCode;
      lastLogIdRef.current = pub.logs[0]?.id ?? null;
      if (pub.roundNumber <= 1 && !pub.winnerId) {
        soundEngine.cardDraw();
      }
    }
  }, [mp.publicState]);

  // Play sounds for incoming player/bot moves, flights, and action cards via logs
  useEffect(() => {
    const logs = mp.publicState?.logs;
    if (!logs || logs.length === 0) return;
    const newest = logs[0];
    if (newest.id === lastLogIdRef.current) return;

    const prevId = lastLogIdRef.current;
    lastLogIdRef.current = newest.id;
    if (!prevId) return;

    const idxPrev = logs.findIndex((l) => l.id === prevId);
    const freshEntries = idxPrev > 0 ? logs.slice(0, Math.min(idxPrev, 4)) : [newest];

    for (const entry of freshEntries) {
      if (entry.kind === 'flight') {
        soundEngine.flightTakeoff();
      } else if (entry.kind === 'move') {
        soundEngine.pawnStep();
      } else if (entry.kind === 'action') {
        if (entry.text.includes('Zielwechsel')) {
          soundEngine.cardDraw();
        } else {
          soundEngine.actionCard();
        }
      }
    }
  }, [mp.publicState?.logs]);

  // Play quiz prompt and result chimes on Beamer
  useEffect(() => {
    const quiz = mp.publicState?.activeQuiz;
    if (!quiz) return;
    const key = `${quiz.quizId}:${quiz.phase}`;
    if (lastQuizSoundKeyRef.current === key) return;
    lastQuizSoundKeyRef.current = key;
    if (quiz.phase === 'QUESTION') {
      soundEngine.quizPrompt();
    } else if (quiz.phase === 'RESULT') {
      if (quiz.isCorrect) {
        soundEngine.quizCorrect();
      } else {
        soundEngine.quizWrong();
      }
    }
  }, [mp.publicState?.activeQuiz]);

  // Play celebratory victory fanfare when game ends
  useEffect(() => {
    const winnerId = mp.publicState?.winnerId ?? null;
    if (!winnerId || lastWinnerIdRef.current === winnerId) return;
    lastWinnerIdRef.current = winnerId;
    soundEngine.victory();
  }, [mp.publicState?.winnerId]);

  useEffect(() => {
    return () => {
      if (diceTimerRef.current !== null) window.clearTimeout(diceTimerRef.current);
      if (discoveryTimerRef.current !== null) window.clearTimeout(discoveryTimerRef.current);
    };
  }, []);

  const publicBaseUrl = usePublicBaseUrl();

  const joinUrl = useMemo(() => {
    if (!mp.lobby?.code) return '';
    return buildPlayJoinUrl(publicBaseUrl, mp.lobby.code);
  }, [publicBaseUrl, mp.lobby?.code]);

  const handleLeaveHost = async () => {
    clearHostSession();
    await mp.leaveRoom();
    navigate('/');
  };

  const remainingSeconds = mp.publicState?.turnDeadlineAt
    ? Math.max(0, Math.ceil((mp.publicState.turnDeadlineAt - nowMs) / 1000))
    : null;
  const activeQuiz = mp.publicState?.activeQuiz ?? null;
  const quizRemainingSeconds = activeQuiz
    ? Math.max(0, Math.ceil((activeQuiz.deadlineAt - nowMs) / 1000))
    : 0;

  // LOBBY VIEW (Beamer scale, >= 24px typography)
  if (!mp.lobby || mp.lobby.phase === 'LOBBY') {
    const lobby = mp.lobby;
    return (
      <div className="min-h-screen bg-[#0c1721] text-[#f2ede2] p-6 lg:p-10">
        <div className="mx-auto max-w-[1440px]">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#253748] pb-5">
            <div className="flex items-center gap-4">
              <span
                className="text-4xl font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {GAME_NAME}
              </span>
              <span className="text-2xl text-[#e0a82e] font-medium">Beamer-Lobby</span>
            </div>
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-2 text-2xl text-[#b9cad8]">
                {mp.connected ? (
                  <Wifi className="h-6 w-6 text-[#6fcf97]" />
                ) : (
                  <WifiOff className="h-6 w-6 text-[#ef8a84]" />
                )}
                {mp.connected ? 'Verbunden' : 'Verbinde…'}
              </span>
              <HelpButton size="lg" onClick={() => setShowHelp(true)} />
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Ton einschalten (Taste M)' : 'Ton stummschalten (Taste M)'}
                aria-pressed={muted}
                title={muted ? 'Ton einschalten (M)' : 'Ton stummschalten (M)'}
                className={`inline-flex min-h-[48px] items-center gap-2 rounded-xl border px-4 py-2 text-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer ${
                  muted
                    ? 'border-[#3a5368] text-[#9fb2c2] hover:border-white hover:text-white'
                    : 'border-[#e0a82e]/60 bg-[#e0a82e]/15 text-[#ffd87a] hover:border-[#e0a82e]'
                }`}
              >
                {muted ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}
                <span>{muted ? 'Stumm' : 'Ton'}</span>
              </button>
              <button
                type="button"
                onClick={handleLeaveHost}
                className="inline-flex items-center gap-2 rounded-xl border border-[#3a5368] px-5 py-2.5 text-2xl text-[#d8e3ec] hover:border-white hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer"
              >
                <Home className="h-6 w-6" />
                Startseite
              </button>
            </div>
          </header>

          {!lobby ? (
            <div className="flex h-[60vh] items-center justify-center text-3xl text-[#b9cad8]">
              Raum wird erstellt…
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
              {/* Huge QR Code & Room Code */}
              <section className="flex flex-col items-center justify-center rounded-3xl border border-[#e0a82e]/45 bg-[#122230] p-8 text-center shadow-2xl lg:col-span-5">
                <div className="text-2xl font-medium text-[#e0a82e]">Mit dem Handy scannen</div>
                <div className="mt-6 rounded-3xl bg-white p-6 shadow-xl">
                  <QRCodeSVG value={joinUrl} size={290} level="M" includeMargin={false} />
                </div>
                <div className="mt-7 text-2xl text-[#b9cad8]">Raumcode</div>
                <div className="mt-1 font-mono text-7xl font-bold tracking-[0.22em] text-[#faf6ed]">
                  {lobby.code}
                </div>
                <div className="mt-4 break-all font-mono text-xl text-[#9fb2c2]">
                  {joinUrl}
                </div>
                <p className="mt-4 max-w-sm text-base leading-relaxed text-[#b9cad8]">
                  Der erste beigetretene Spieler wird automatisch{' '}
                  <strong className="text-[#ffd87a]">Raum-Admin</strong> und steuert Bots, Regeln
                  &amp; Spielstart direkt vom Handy.
                </p>
              </section>

              {/* Players & Settings */}
              <section className="flex flex-col gap-6 lg:col-span-7">
                <div className="rounded-3xl border border-[#2f4558] bg-[#122230] p-7 shadow-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#253748] pb-4">
                    <div className="flex items-center gap-3 text-3xl font-semibold text-[#faf6ed]">
                      <Users className="h-8 w-8 text-[#e0a82e]" />
                      Spieler ({lobby.players.length}/6)
                    </div>
                    {lobby.players.length < 6 && (
                      <div className="flex flex-wrap items-center gap-3">
                        <select
                          value={newBotDifficulty}
                          onChange={(e) => setNewBotDifficulty(e.target.value as BotDifficulty)}
                          aria-label="Bot-Schwierigkeit"
                          className="rounded-xl border border-[#3a5368] bg-[#0b1620] px-4 py-2.5 text-2xl text-[#f2ede2] focus:border-[#e0a82e] focus:outline-none cursor-pointer"
                        >
                          <option value="leicht">Bot: Leicht</option>
                          <option value="mittel">Bot: Mittel</option>
                          <option value="taktisch">Bot: Taktisch</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => mp.addBot({ botDifficulty: newBotDifficulty })}
                          className="inline-flex items-center gap-2 rounded-xl bg-[#274057] px-5 py-2.5 text-2xl font-semibold text-[#faf6ed] hover:bg-[#33526e] transition-colors cursor-pointer"
                        >
                          <Plus className="h-6 w-6" />
                          Bot
                        </button>
                      </div>
                    )}
                  </div>

                  {lobby.players.length === 0 ? (
                    <div className="py-12 text-center text-2xl text-[#9fb2c2]">
                      Warte auf Spieler oder füge Bots hinzu…
                    </div>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {lobby.players.map((p) => (
                        <div
                          key={p.slotId}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-[#2a3f52] bg-[#162736] px-5 py-4"
                        >
                          <div className="flex min-w-0 items-center gap-4">
                            <span
                              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#fffdf7] text-xl font-bold text-white shadow"
                              style={{ backgroundColor: p.colorHex }}
                            >
                              {p.colorGlyph}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-2xl font-semibold text-[#faf6ed]">
                                {p.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-xl text-[#9fb2c2]">
                                {p.isBot ? (
                                  <>
                                    <Bot className="h-5 w-5 text-[#e0a82e]" />
                                    <span className="capitalize">{p.botDifficulty}</span>
                                  </>
                                ) : p.connected ? (
                                  <span className="text-[#6fcf97]">Bereit</span>
                                ) : (
                                  <span className="text-[#ef8a84]">Getrennt</span>
                                )}
                                {lobby.adminSlotId === p.slotId && (
                                  <span className="font-semibold text-[#ffd87a]">
                                    · Raum-Admin
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => mp.removePlayer(p.slotId)}
                            aria-label={`${p.name} entfernen`}
                            className="rounded-xl p-2.5 text-[#8ea3b5] hover:bg-[#c83e37]/25 hover:text-[#f89b96] cursor-pointer"
                          >
                            <Trash2 className="h-6 w-6" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Settings & Start */}
                <div className="rounded-3xl border border-[#2f4558] bg-[#122230] p-7 shadow-2xl">
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <div>
                      <div className="text-2xl text-[#9fb2c2]">Reiselänge</div>
                      <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-[#243647] bg-[#0b1620] p-1.5">
                        <button
                          type="button"
                          onClick={() => mp.updateSettings({ cardsPerRegion: 2 })}
                          className={`rounded-xl px-4 py-3 text-2xl font-semibold transition-colors cursor-pointer ${
                            lobby.cardsPerRegion === 2
                              ? 'bg-[#e0a82e] text-[#111820]'
                              : 'text-[#c6d3de] hover:text-white'
                          }`}
                        >
                          5 Ziele
                        </button>
                        <button
                          type="button"
                          onClick={() => mp.updateSettings({ cardsPerRegion: 3 })}
                          className={`rounded-xl px-4 py-3 text-2xl font-semibold transition-colors cursor-pointer ${
                            lobby.cardsPerRegion === 3
                              ? 'bg-[#e0a82e] text-[#111820]'
                              : 'text-[#c6d3de] hover:text-white'
                          }`}
                        >
                          8 Ziele
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="text-2xl text-[#9fb2c2]">Nach 90s Inaktivität</div>
                      <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-[#243647] bg-[#0b1620] p-1.5">
                        {(['bot', 'skip'] as InactivityMode[]).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => mp.updateSettings({ inactivityMode: mode })}
                            className={`rounded-xl px-4 py-3 text-2xl font-semibold transition-colors cursor-pointer ${
                              lobby.inactivityMode === mode
                                ? 'bg-[#2a3f53] text-white'
                                : 'text-[#c6d3de] hover:text-white'
                            }`}
                          >
                            {mode === 'bot' ? 'Bot zieht' : 'Überspringen'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Weltwissen-Quiz Option */}
                  <div className="mt-6 grid grid-cols-1 gap-6 border-t border-[#253748] pt-6 md:grid-cols-2">
                    <div>
                      <div className="flex items-center gap-2 text-2xl text-[#9fb2c2]">
                        <HelpCircle className="h-6 w-6 text-[#e0a82e]" />
                        Weltwissen-Quiz
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-[#243647] bg-[#0b1620] p-1.5">
                        <button
                          type="button"
                          onClick={() => mp.updateSettings({ quizEnabled: false })}
                          className={`rounded-xl px-4 py-3 text-2xl font-semibold transition-colors cursor-pointer ${
                            !lobby.quizEnabled
                              ? 'bg-[#2a3f53] text-white'
                              : 'text-[#c6d3de] hover:text-white'
                          }`}
                        >
                          Aus
                        </button>
                        <button
                          type="button"
                          onClick={() => mp.updateSettings({ quizEnabled: true })}
                          className={`rounded-xl px-4 py-3 text-2xl font-semibold transition-colors cursor-pointer ${
                            lobby.quizEnabled
                              ? 'bg-[#e0a82e] text-[#111820]'
                              : 'text-[#c6d3de] hover:text-white'
                          }`}
                        >
                          Ein (+1 Bonus)
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="text-2xl text-[#9fb2c2]">Quiz-Stufe</div>
                      <div
                        className={`mt-3 grid grid-cols-3 gap-2 rounded-2xl border border-[#243647] bg-[#0b1620] p-1.5 ${
                          !lobby.quizEnabled ? 'opacity-45' : ''
                        }`}
                      >
                        {(
                          [
                            { id: 'einsteiger', label: 'Einsteiger' },
                            { id: 'kenner', label: 'Kenner' },
                            { id: 'profi', label: 'Profi' },
                          ] as Array<{ id: QuizLevel; label: string }>
                        ).map((lvl) => (
                          <button
                            key={lvl.id}
                            type="button"
                            disabled={!lobby.quizEnabled}
                            onClick={() => mp.updateSettings({ quizLevel: lvl.id })}
                            className={`rounded-xl px-3 py-3 text-2xl font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed ${
                              lobby.quizLevel === lvl.id
                                ? 'bg-[#e0a82e] text-[#111820]'
                                : 'text-[#c6d3de] hover:text-white'
                            }`}
                          >
                            {lvl.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-[#253748] pt-6">
                    <div className="text-2xl text-[#9fb2c2]">
                      {lobby.players.length < 2
                        ? 'Mindestens 2 Spieler zum Start'
                        : 'Alle bereit — wir können loslegen!'}
                    </div>
                    <button
                      type="button"
                      disabled={lobby.players.length < 2}
                      onClick={() => mp.startGame()}
                      className="inline-flex items-center gap-3 rounded-2xl bg-[#e0a82e] px-10 py-4 text-3xl font-bold text-[#111820] shadow-xl transition-all hover:bg-[#eab847] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                    >
                      <Play className="h-8 w-8 fill-current" />
                      Partie starten
                    </button>
                  </div>

                  {/* Beamer Demo Mode Launcher (ohne Handys testbar) */}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#38536b] bg-[#0e1b27] px-5 py-4">
                    <div className="max-w-xl">
                      <div className="text-xl font-semibold text-[#ffd87a]">
                        {I18N.demo.bannerBadge}
                      </div>
                      <div className="text-lg text-[#b9cad8]">{I18N.demo.lobbyHint}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await mp.startDemo();
                        if (!res.ok && res.error) {
                          mp.showToast(translateErrorToast(res.error));
                        }
                      }}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#e0a82e] bg-[#e0a82e]/15 px-5 py-3 text-xl font-semibold text-[#ffd87a] hover:bg-[#e0a82e]/25 cursor-pointer whitespace-nowrap"
                    >
                      <Play className="h-5 w-5 fill-current" />
                      {I18N.demo.lobbyCta}
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>

        {showHelp && <HelpModal beamerMode onClose={() => setShowHelp(false)} />}

        {mp.toast && (
          <div className="fixed bottom-8 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-[#e0a82e]/70 bg-[#101e2b] px-7 py-4 text-2xl font-medium text-[#ffe39c] shadow-2xl">
            {mp.toast.message}
          </div>
        )}
      </div>
    );
  }

  // ACTIVE BEAMER GAME VIEW (NEVER sees secret targetCityIds unless demoMode === true!)
  const pub = mp.publicState;
  if (!pub) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0c1721] text-3xl text-[#b9cad8]">
        Weltkarte wird geladen…
      </div>
    );
  }

  const activePlayer = pub.players[pub.currentPlayerIndex];
  const isDemoMode = Boolean(pub.demoMode && mp.privateState);
  const demoPriv = isDemoMode ? mp.privateState! : null;
  const demoHumanPlayer = demoPriv
    ? pub.players.find((p) => p.id === demoPriv.viewerPlayerId) ?? activePlayer
    : null;
  const isDemoHumanTurn = Boolean(
    isDemoMode &&
      demoPriv &&
      activePlayer &&
      !activePlayer.isBot &&
      activePlayer.id === demoPriv.viewerPlayerId &&
      !pub.winnerId
  );

  const demoReachableMoves: MoveOption[] = (() => {
    if (!isDemoHumanTurn || !demoPriv || !demoHumanPlayer) return [];
    if (demoPriv.turnStep === 'MOVING' && demoPriv.diceValue !== null) {
      const occupied = new Set(
        pub.players.filter((p) => p.id !== demoHumanPlayer.id).map((p) => p.currentCityId)
      );
      return computeReachableMoves(
        demoHumanPlayer.currentCityId,
        demoPriv.diceValue,
        demoPriv.targetCityIds,
        demoHumanPlayer.allTargetsCompleted,
        demoHumanPlayer.homeCityId,
        occupied
      );
    }
    if (demoSubMode === 'FLIGHT' && demoPriv.turnStep === 'CHOOSE_ACTION') {
      return computeFlightOptions(demoHumanPlayer.currentCityId);
    }
    return [];
  })();

  const demoFlightOptions = demoHumanPlayer
    ? computeFlightOptions(demoHumanPlayer.currentCityId)
    : [];
  const demoOpponents = demoHumanPlayer
    ? pub.players.filter((p) => p.id !== demoHumanPlayer.id)
    : [];

  const handleDemoSelectDestination = async (move: MoveOption) => {
    if (!isDemoHumanTurn || !demoPriv) return;
    if (demoSubMode === 'FLIGHT') {
      const res = await mp.sendAction({ type: 'FLY', payload: { cityId: move.cityId } });
      if (res.ok) {
        setDemoSubMode('NONE');
      }
    } else if (demoPriv.turnStep === 'MOVING') {
      await mp.sendAction({ type: 'MOVE', payload: { path: move.path } });
    }
  };

  const handleDemoSelectPlayerTarget = async (targetPlayerId: string) => {
    if (!isDemoHumanTurn) return;
    const type =
      demoSubMode === 'BLITZBESUCH'
        ? 'PLAY_BLITZBESUCH'
        : demoSubMode === 'EINLADUNG'
        ? 'PLAY_EINLADUNG'
        : null;
    if (!type) return;
    const res = await mp.sendAction({ type, payload: { targetPlayerId } });
    if (res.ok) {
      setDemoSubMode('NONE');
    }
  };

  const handleDemoSwapCard = async (cityId: string) => {
    if (!isDemoHumanTurn || demoSubMode !== 'ZIELWECHSEL') return;
    const res = await mp.sendAction({ type: 'PLAY_ZIELWECHSEL', payload: { cityId } });
    if (res.ok) {
      setDemoSubMode('NONE');
    }
  };

  const totalTargetsPerPlayer = pub.config.cardsPerRegion * 3 - 1;
  const latestLog = pub.logs[0];
  const tickerText = pub.logs
    .slice(0, 6)
    .map((l) => `${l.playerName} ${l.text}`)
    .join('   •   ');

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0c1721] text-[#f2ede2]">
      {/* Top Beamer Player Bar (all text >= 24px) */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#253748] bg-[#101e2b] px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-[#e0a82e]/50 bg-[#1a2b3b] px-4 py-1.5 font-mono text-2xl font-bold tracking-widest text-[#f5c249]">
            {pub.roomCode}
          </div>
          {pub.players.map((p) => {
            const isActive = p.id === activePlayer.id;
            const visitedCount = p.visitedCityIds.length;
            const online = pub.connectedMap[p.id] ?? true;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-1.5 transition-all ${
                  isActive
                    ? 'border-[#ffd166] bg-[#1e3346] shadow-lg'
                    : 'border-[#293d50] bg-[#132230] opacity-85'
                }`}
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-[#fffdf7] text-lg font-bold text-white"
                  style={{ backgroundColor: p.colorHex }}
                >
                  {p.colorGlyph}
                </span>
                <div className="leading-tight">
                  <div className="flex items-center gap-2 text-2xl font-semibold text-[#faf6ed]">
                    <span className="truncate max-w-[160px]">{p.name}</span>
                    {!online && !p.isBot && (
                      <WifiOff className="h-5 w-5 text-[#ef8a84]" aria-label="Getrennt" />
                    )}
                  </div>
                  <div className="flex items-center gap-3 font-mono text-2xl text-[#c4d3df] tabular-nums">
                    <span className={p.allTargetsCompleted ? 'text-[#ffd166] font-bold' : 'text-[#6fcf97]'}>
                      {p.allTargetsCompleted
                        ? 'Heimkehr!'
                        : `${visitedCount}/${totalTargetsPerPlayer} Ziele`}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#f5c249]">
                      <Plane className="h-5 w-5" />
                      {p.flightTickets}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-4">
          {remainingSeconds !== null && (
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-1.5 font-mono text-2xl font-semibold tabular-nums ${
                remainingSeconds <= 15
                  ? 'border-[#c83e37] bg-[#c83e37]/20 text-[#ffb4b0]'
                  : 'border-[#334b61] bg-[#152635] text-[#f2ede2]'
              }`}
            >
              <Clock className="h-6 w-6" />
              {remainingSeconds}s
            </div>
          )}
          <div className="font-mono text-2xl text-[#9fb2c2]">Runde {pub.roundNumber}</div>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Ton einschalten (Taste M)' : 'Ton stummschalten (Taste M)'}
            aria-pressed={muted}
            title={muted ? 'Ton einschalten (M)' : 'Ton stummschalten (M)'}
            className={`inline-flex min-h-[48px] items-center gap-2 rounded-xl border px-3.5 py-2 text-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer ${
              muted
                ? 'border-[#3a5368] text-[#9fb2c2] hover:border-white hover:text-white'
                : 'border-[#e0a82e]/60 bg-[#e0a82e]/15 text-[#ffd87a] hover:border-[#e0a82e]'
            }`}
          >
            {muted ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}
            <span className="hidden xl:inline">{muted ? 'Stumm' : 'Ton'}</span>
          </button>
          <HelpButton size="lg" onClick={() => setShowHelp(true)} />
          <button
            type="button"
            onClick={() => {
              if (isDemoMode) {
                void handleLeaveHost();
              } else {
                setConfirmLeaveOpen(true);
              }
            }}
            aria-label="Beamer-Modus abbrechen und zur Startseite zurückkehren"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#3a5368] px-4 py-2 text-2xl text-[#d8e3ec] hover:border-white hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer"
          >
            <ArrowLeft className="h-6 w-6" />
            {isDemoMode ? 'Abbrechen' : 'Zurück'}
          </button>
        </div>
      </header>

      {/* Fullscreen WorldBoard — strictly zero secret target hints in regular mode */}
      <main className="relative min-h-0 flex-1 p-2">
        <WorldBoard
          players={pub.players}
          currentPlayer={demoHumanPlayer ?? activePlayer}
          targetCityIds={demoPriv ? demoPriv.targetCityIds : []}
          reachableMoves={isDemoHumanTurn ? demoReachableMoves : []}
          isFlightMode={isDemoHumanTurn && demoSubMode === 'FLIGHT'}
          isActionBlitzbesuchMode={isDemoHumanTurn && demoSubMode === 'BLITZBESUCH'}
          isActionEinladungMode={isDemoHumanTurn && demoSubMode === 'EINLADUNG'}
          showTargetHints={isDemoMode}
          focusedCityId={null}
          beamerMode
          onSelectDestination={handleDemoSelectDestination}
          onSelectPlayerTarget={handleDemoSelectPlayerTarget}
          onCityInspect={(city) => setInspectedCityId(city.id)}
          onSelfCityTap={
            isDemoHumanTurn ? () => mp.showToast(I18N.errors.backtracking) : undefined
          }
        />

        {/* Large Centered Dice Display */}
        {(showDiceOverlay || pub.diceValue !== null) && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2">
            <div
              className={`flex flex-col items-center gap-3 rounded-3xl border-2 border-[#e0a82e]/80 bg-[#0f1d2a]/92 px-8 py-6 shadow-2xl backdrop-blur-md transition-opacity duration-300 ${
                showDiceOverlay ? 'scale-110 opacity-100' : 'scale-95 opacity-85'
              }`}
            >
              <DiceWidget
                value={pub.lastRoll?.value ?? pub.diceValue}
                rolling={showDiceOverlay}
                size="xl"
              />
              <div className="text-3xl font-bold text-[#faf6ed]">
                {showDiceOverlay && pub.lastRoll
                  ? `${pub.lastRoll.playerName}: ${pub.lastRoll.value}!`
                  : `${activePlayer.name} zieht (${pub.diceValue ?? pub.lastRoll?.value ?? ''})`}
              </div>
            </div>
          </div>
        )}

        {/* Large Discovery Postcard Overlay (only revealed city, NEVER secret goals) */}
        {!activeQuiz && activeDiscovery && CITY_BY_ID[activeDiscovery.cityId] && (
          <div
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm"
            onClick={() => setActiveDiscovery(null)}
          >
            <div
              className="animate-card-pop w-full max-w-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-center justify-between gap-4 rounded-2xl border border-[#2e7d5b] bg-[#102920] px-6 py-4 text-[#e7f8ef] shadow-2xl">
                <div className="flex items-center gap-4">
                  <CheckCircle2 className="h-10 w-10 shrink-0 text-[#6fcf97]" />
                  <div>
                    <div className="text-3xl font-bold">
                      {activeDiscovery.isHomeReturn
                        ? `${activeDiscovery.playerName} ist zu Hause!`
                        : `${activeDiscovery.playerName} erreicht ${CITY_BY_ID[activeDiscovery.cityId].name}!`}
                    </div>
                    <div className="text-2xl text-[#a5dec0]">
                      {activeDiscovery.isHomeReturn
                        ? 'Alle Ziele erledigt — Siegerehrung folgt!'
                        : activeDiscovery.remainingTargets === 0
                        ? 'Alle Pflichtziele geschafft! Auf zum Heimatort!'
                        : `Noch ${activeDiscovery.remainingTargets} offene Ziele.`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDiscovery(null)}
                  aria-label="Schließen"
                  className="rounded-xl p-2 hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-8 w-8" />
                </button>
              </div>
              <CityCard
                city={CITY_BY_ID[activeDiscovery.cityId]}
                factOverride={activeDiscovery.factOverride}
                landmarkOverride={activeDiscovery.landmarkOverride}
              />
            </div>
          </div>
        )}

        {/* Large Beamer Weltwissen-Quiz Overlay (Question & Timer only — A/B/C options are ONLY on player's phone) */}
        {activeQuiz && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-6 backdrop-blur-md">
            <div className="animate-card-pop w-full max-w-4xl overflow-hidden rounded-3xl border-2 border-[#e0a82e] bg-[#11202e] shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#253748] bg-[#172b3d] px-8 py-5">
                <div className="flex items-center gap-4">
                  <span
                    className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white text-xl font-bold text-white"
                    style={{ backgroundColor: activeQuiz.playerColor }}
                  >
                    ?
                  </span>
                  <div>
                    <div className="text-2xl font-medium text-[#e0a82e]">
                      Weltwissen-Quiz · {activeQuiz.cityName} · Stufe {activeQuiz.schwierigkeit}
                    </div>
                    <div className="text-3xl font-bold text-[#faf6ed]">
                      {activeQuiz.playerName} ist gefragt
                    </div>
                  </div>
                </div>

                {activeQuiz.phase === 'QUESTION' && (
                  <div
                    className={`inline-flex items-center gap-2 rounded-2xl border px-5 py-2 font-mono text-3xl font-bold tabular-nums ${
                      quizRemainingSeconds <= 5
                        ? 'border-[#c83e37] bg-[#c83e37]/25 text-[#ffb4b0]'
                        : 'border-[#e0a82e]/60 bg-[#0d1924] text-[#ffd87a]'
                    }`}
                  >
                    <Clock className="h-7 w-7" />
                    {quizRemainingSeconds}s
                  </div>
                )}
              </div>

              {activeQuiz.phase === 'QUESTION' && (
                <div className="h-2 w-full bg-[#0b151e]">
                  <div
                    className="h-full bg-[#e0a82e] transition-all duration-500"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(0, (quizRemainingSeconds / QUIZ_TIMER_SECONDS) * 100)
                      )}%`,
                    }}
                  />
                </div>
              )}

              <div className="px-10 py-10">
                <h2
                  className="text-4xl lg:text-5xl font-semibold leading-snug text-[#faf6ed]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {activeQuiz.frage}
                </h2>

                {activeQuiz.phase === 'QUESTION' ? (
                  isDemoMode && demoPriv?.activeQuiz?.options ? (
                    <div className="mt-8 space-y-4">
                      <div className="text-xl font-semibold text-[#ffd87a]">
                        {I18N.demo.bannerBadge} — Test-Antwort am Beamer wählen:
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {(['A', 'B', 'C'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => mp.answerQuiz({ quizId: activeQuiz.quizId, option: opt })}
                            className="flex items-center gap-3 rounded-2xl border border-[#e0a82e]/60 bg-[#162736] px-5 py-4 text-left text-2xl font-medium text-[#faf6ed] hover:bg-[#1e3346] cursor-pointer"
                          >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e0a82e] font-mono text-2xl font-bold text-[#111820]">
                              {opt}
                            </span>
                            <span>{demoPriv.activeQuiz!.options![opt]}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-8 rounded-2xl border border-[#2c4358] bg-[#0e1b27] px-6 py-5 text-2xl text-[#b9cad8]">
                      Die Antwortmöglichkeiten A, B und C erscheinen jetzt exklusiv auf dem Smartphone
                      von <strong className="text-[#ffd87a]">{activeQuiz.playerName}</strong>.
                    </div>
                  )
                ) : (
                  <div className="mt-8 space-y-5">
                    <div
                      className={`rounded-2xl border px-6 py-4 text-3xl font-bold ${
                        activeQuiz.isCorrect
                          ? 'border-[#2e7d5b] bg-[#102920] text-[#6fcf97]'
                          : 'border-[#e0a82e]/50 bg-[#1a2836] text-[#ffd87a]'
                      }`}
                    >
                      {activeQuiz.isCorrect
                        ? `Richtig! +1 Bonuspunkt für ${activeQuiz.playerName}`
                        : activeQuiz.selectedOption === null
                        ? 'Zeit abgelaufen — kein Punktabzug.'
                        : `Leider falsch (gewählt: ${activeQuiz.selectedOption}) — kein Punktabzug.`}
                      <div className="mt-1 text-2xl font-medium text-[#faf6ed]">
                        Richtige Antwort ({activeQuiz.correctOption}): {activeQuiz.correctAnswerText}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#2c4358] bg-[#0e1b27] px-6 py-5">
                      <div className="text-xl font-semibold text-[#e0a82e]">Funfact</div>
                      <p className="mt-1 text-2xl leading-relaxed text-[#e8eef3]">
                        {activeQuiz.funfact}
                      </p>
                      <div className="mt-3 text-base text-[#8ea3b5]">
                        Quelle: {activeQuiz.quelle || 'Weltatlas-Redaktion'}, Stand:{' '}
                        {activeQuiz.standDatum || '2025-01-01'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Optional click-to-inspect postcard */}
        {inspectedCityId && !activeDiscovery && !activeQuiz && CITY_BY_ID[inspectedCityId] && (
          <div
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm"
            onClick={() => setInspectedCityId(null)}
          >
            <div className="animate-card-pop w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
              <CityCard city={CITY_BY_ID[inspectedCityId]} />
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setInspectedCityId(null)}
                  className="rounded-xl bg-[#f2ede2] px-6 py-2.5 text-2xl font-semibold text-[#111820] cursor-pointer"
                >
                  Schließen
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Beamer Demo Control Dock (only visible when demoMode === true) */}
      {isDemoMode && demoPriv && demoHumanPlayer && (
        <section className="shrink-0 border-t border-[#e0a82e]/45 bg-[#11202e] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-lg bg-[#e0a82e]/20 px-3 py-1 text-lg font-bold text-[#ffd87a]">
                {I18N.demo.bannerBadge}
              </span>
              <span className="text-xl text-[#dce6ef]">
                {I18N.demo.targetsLabel}:{' '}
                <strong className="text-[#faf6ed]">
                  {demoPriv.targetCityIds.length > 0
                    ? demoPriv.targetCityIds.map((cid) => CITY_BY_ID[cid]?.name).join(', ')
                    : `Heimatort ${CITY_BY_ID[demoHumanPlayer.homeCityId]?.name}`}
                </strong>
              </span>
            </div>

            {!isDemoHumanTurn ? (
              <div className="text-xl font-medium text-[#b9cad8]">{I18N.demo.botTurnHint}</div>
            ) : demoPriv.turnStep === 'MOVING' ? (
              <div className="text-xl font-semibold text-[#ffd87a]">
                Würfel: {demoPriv.diceValue} — Klicke auf eine golden markierte Stadt auf der Karte.
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setDemoSubMode('NONE');
                    mp.sendAction({ type: 'ROLL' });
                  }}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#e0a82e] px-5 py-2 text-xl font-bold text-[#111820] hover:bg-[#eab847] cursor-pointer"
                >
                  <Dices className="h-6 w-6" />
                  {I18N.demo.rollButton}
                </button>

                {demoHumanPlayer.flightTickets > 0 && demoFlightOptions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDemoSubMode((m) => (m === 'FLIGHT' ? 'NONE' : 'FLIGHT'))}
                    className={`inline-flex min-h-[48px] items-center gap-2 rounded-xl border px-4 py-2 text-xl font-semibold cursor-pointer ${
                      demoSubMode === 'FLIGHT'
                        ? 'border-[#ffd166] bg-[#e0a82e]/25 text-[#ffd87a]'
                        : 'border-[#3a5368] bg-[#162736] text-[#faf6ed]'
                    }`}
                  >
                    <Plane className="h-5 w-5 text-[#e0a82e]" />
                    {I18N.demo.flightLabel} ({demoHumanPlayer.flightTickets})
                  </button>
                )}

                {(['blitzbesuch', 'einladung', 'zielwechsel'] as ActionCardType[]).map((cardType) => {
                  const count = demoPriv.actionCards.filter((c) => c === cardType).length;
                  if (count <= 0) return null;
                  const targetMode: DemoSubMode =
                    cardType === 'blitzbesuch'
                      ? 'BLITZBESUCH'
                      : cardType === 'einladung'
                      ? 'EINLADUNG'
                      : 'ZIELWECHSEL';
                  return (
                    <button
                      key={cardType}
                      type="button"
                      onClick={() =>
                        setDemoSubMode((m) => (m === targetMode ? 'NONE' : targetMode))
                      }
                      className={`inline-flex min-h-[48px] items-center gap-2 rounded-xl border px-4 py-2 text-xl font-semibold cursor-pointer ${
                        demoSubMode === targetMode
                          ? 'border-[#ffd166] bg-[#e0a82e]/25 text-[#ffd87a]'
                          : 'border-[#3a5368] bg-[#162736] text-[#faf6ed]'
                      }`}
                    >
                      <Sparkles className="h-5 w-5 text-[#a855f7]" />
                      {ACTION_CARD_META[cardType].title} ×{count}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {isDemoHumanTurn && (demoSubMode === 'BLITZBESUCH' || demoSubMode === 'EINLADUNG') && (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#253748] pt-2">
              <span className="text-lg text-[#ffd87a]">Mitspieler wählen:</span>
              {demoOpponents.map((opp) => (
                <button
                  key={opp.id}
                  type="button"
                  onClick={() => handleDemoSelectPlayerTarget(opp.id)}
                  className="rounded-xl border border-[#e0a82e]/60 bg-[#162736] px-4 py-1.5 text-lg font-semibold text-[#faf6ed] cursor-pointer"
                >
                  {opp.name}
                </button>
              ))}
            </div>
          )}

          {isDemoHumanTurn && demoSubMode === 'ZIELWECHSEL' && (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#253748] pt-2">
              <span className="text-lg text-[#ffd87a]">Zielkarte tauschen:</span>
              {demoPriv.targetCityIds.map((tid) => (
                <button
                  key={tid}
                  type="button"
                  onClick={() => handleDemoSwapCard(tid)}
                  className="rounded-xl border border-[#e0a82e]/60 bg-[#162736] px-4 py-1.5 text-lg font-semibold text-[#faf6ed] cursor-pointer"
                >
                  {CITY_BY_ID[tid]?.name}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Bottom Beamer Ticker Logbook (>= 24px) */}
      <footer className="flex shrink-0 items-center gap-5 border-t border-[#253748] bg-[#0e1b27] px-6 py-3">
        <span className="shrink-0 rounded-lg bg-[#e0a82e]/20 px-3 py-1 text-2xl font-semibold text-[#f5c249]">
          Logbuch
        </span>
        <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-2xl text-[#e2eaf0]">
          {latestLog ? (
            <span className="inline-block truncate max-w-full">
              {tickerText}
            </span>
          ) : (
            <span>Die Reise beginnt…</span>
          )}
        </div>
      </footer>

      {showHelp && <HelpModal beamerMode onClose={() => setShowHelp(false)} />}

      {confirmLeaveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="beamer-leave-title"
          onClick={() => setConfirmLeaveOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-[#3a5368] bg-[#122230] p-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="beamer-leave-title"
              className="text-3xl font-semibold text-[#faf6ed]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Beamer-Ansicht verlassen?
            </h2>
            <p className="mt-3 text-xl leading-relaxed text-[#b9cad8]">
              Möchtest du die Beamer-Ansicht abbrechen und zur Startseite zurückkehren?
            </p>
            <div className="mt-7 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(false)}
                className="min-h-[48px] rounded-xl border border-[#3a5368] px-6 py-3 text-xl font-semibold text-[#faf6ed] hover:border-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer"
              >
                Weiterspielen
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  void handleLeaveHost();
                }}
                className="min-h-[48px] rounded-xl bg-[#e0a82e] px-6 py-3 text-xl font-bold text-[#111820] hover:bg-[#eab847] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer"
              >
                Ja, zurück
              </button>
            </div>
          </div>
        </div>
      )}

      {mp.gameOver && (
        <PublicGameOverModal
          data={mp.gameOver}
          beamerMode
          onRestart={() => mp.restartGame()}
          onBackHome={handleLeaveHost}
        />
      )}

      {mp.toast && (
        <div className="fixed left-1/2 top-24 z-50 -translate-x-1/2 rounded-2xl border border-[#e0a82e]/70 bg-[#101e2b] px-7 py-3.5 text-2xl font-medium text-[#ffe39c] shadow-2xl">
          {mp.toast.message}
        </div>
      )}
    </div>
  );
};

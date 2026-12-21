import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Dices,
  HelpCircle,
  Home,
  Map as MapIcon,
  Plane,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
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
  PLAYER_COLORS,
  computeDistanceMap,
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
import { I18N, TooltipPhaseId, translateErrorToast } from '../i18n';
import { soundEngine, useSoundMute } from '../utils/audio';
import {
  clearPlayerSession,
  loadPlayerSession,
  savePlayerSession,
} from '../utils/mpSession';
import { usePublicBaseUrl } from '../utils/publicUrl';

type MobileTab = 'map' | 'goals' | 'actions';
type LocalSubMode = 'NONE' | 'FLIGHT' | 'BLITZBESUCH' | 'EINLADUNG' | 'ZIELWECHSEL';

const PLAY_HINTS_STORAGE_KEY = 'globetrotter_play_hints_v1';

function loadSeenPhaseHints(): Partial<Record<TooltipPhaseId, boolean>> {
  try {
    const raw = window.localStorage.getItem(PLAY_HINTS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<TooltipPhaseId, boolean>>;
  } catch {
    return {};
  }
}

function saveSeenPhaseHints(seen: Partial<Record<TooltipPhaseId, boolean>>): void {
  try {
    window.localStorage.setItem(PLAY_HINTS_STORAGE_KEY, JSON.stringify(seen));
  } catch {
    // Ignore storage error
  }
}

export const PlayPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const mp = useMultiplayerSocket();

  const initialCode = searchParams.get('code')?.toUpperCase() ?? '';
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [colorId, setColorId] = useState(PLAYER_COLORS[0].id);
  const [joinedInfo, setJoinedInfo] = useState<{
    code: string;
    playerId: string | null;
    slotId: string | null;
  } | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [tab, setTab] = useState<MobileTab>('actions');
  const [subMode, setSubMode] = useState<LocalSubMode>('NONE');
  const [focusedCityId, setFocusedCityId] = useState<string | null>(null);
  const [rollingAnim, setRollingAnim] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeDiscovery, setActiveDiscovery] = useState<PublicDiscoveryEvent | null>(null);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [answeredQuizId, setAnsweredQuizId] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [newBotDifficulty, setNewBotDifficulty] = useState<BotDifficulty>('mittel');
  const [showInviteQr, setShowInviteQr] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const publicBaseUrl = usePublicBaseUrl();
  const [muted, toggleMute] = useSoundMute();
  const [seenHints, setSeenHints] = useState<Partial<Record<TooltipPhaseId, boolean>>>(() =>
    loadSeenPhaseHints()
  );

  const dismissPhaseHint = (phaseId: TooltipPhaseId) => {
    setSeenHints((prev) => {
      const next = { ...prev, [phaseId]: true };
      saveSeenPhaseHints(next);
      return next;
    });
  };

  const reconnectTriedRef = useRef(false);
  const lastTurnIdRef = useRef<string | null>(null);
  const lastDiscoveryIdRef = useRef<string | null>(null);
  const lastQuizSoundKeyRef = useRef<string | null>(null);
  const lastWinnerIdRef = useRef<string | null>(null);
  const lastToastIdRef = useRef<number | null>(null);
  const rollTimerRef = useRef<number | null>(null);
  const discoveryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (rollTimerRef.current !== null) window.clearTimeout(rollTimerRef.current);
      if (discoveryTimerRef.current !== null) window.clearTimeout(discoveryTimerRef.current);
    };
  }, []);

  // Auto-reconnect on reload via stored session token
  useEffect(() => {
    if (!mp.connected || reconnectTriedRef.current) return;
    reconnectTriedRef.current = true;

    const urlCode = searchParams.get('code')?.toUpperCase() ?? null;
    const stored = loadPlayerSession(urlCode);
    if (!stored || stored.role !== 'player') return;
    if (urlCode && stored.code !== urlCode) return;

    setJoining(true);
    mp.joinRoom({ code: stored.code, sessionToken: stored.sessionToken }).then((res) => {
      setJoining(false);
      if (res.ok && res.code && res.sessionToken) {
        savePlayerSession({
          code: res.code,
          sessionToken: res.sessionToken,
          role: 'player',
          playerName: stored.playerName,
          colorId: stored.colorId,
        });
        setJoinedInfo({
          code: res.code,
          playerId: res.playerId ?? null,
          slotId: res.slotId ?? null,
        });
        setSearchParams({ code: res.code }, { replace: true });
      } else {
        clearPlayerSession();
      }
    });
  }, [mp.connected, mp.joinRoom, searchParams, setSearchParams]);

  // Also keep playerId synced once lobby transitions to PLAYING
  useEffect(() => {
    if (!mp.privateState) return;
    setJoinedInfo((prev) =>
      prev && prev.playerId === mp.privateState!.viewerPlayerId
        ? prev
        : {
            code: mp.privateState!.roomCode,
            playerId: mp.privateState!.viewerPlayerId,
            slotId: prev?.slotId ?? null,
          }
    );
  }, [mp.privateState]);

  // If removed from lobby by host or room admin, return to join form
  useEffect(() => {
    if (!joinedInfo || !joinedInfo.slotId || !mp.lobby) return;
    if (mp.lobby.code !== joinedInfo.code || mp.lobby.phase !== 'LOBBY') return;
    const stillInLobby = mp.lobby.players.some((p) => p.slotId === joinedInfo.slotId);
    if (!stillInLobby) {
      clearPlayerSession();
      setJoinedInfo(null);
    }
  }, [joinedInfo, mp.lobby]);

  const priv = mp.privateState;
  const activePlayer = priv ? priv.players[priv.currentPlayerIndex] : null;
  const me = priv ? priv.players.find((p) => p.id === priv.viewerPlayerId) ?? null : null;
  const isMyTurn = Boolean(priv && activePlayer && activePlayer.id === priv.viewerPlayerId && !priv.winnerId);

  // Vibrate & auto-switch to actions when my turn begins
  useEffect(() => {
    if (!priv || !activePlayer) return;
    const turnKey = `${priv.roundNumber}_${priv.currentPlayerIndex}_${activePlayer.id}`;
    if (lastTurnIdRef.current === turnKey) return;
    lastTurnIdRef.current = turnKey;
    setSubMode('NONE');

    if (activePlayer.id === priv.viewerPlayerId && !priv.winnerId) {
      soundEngine.turnNotify();
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate([120, 60, 120]);
        } catch {
          // Ignore browsers blocking vibrate before interaction
        }
      }
      setTab('actions');
    }
  }, [priv, activePlayer]);

  // Automatically show map when dice roll produces movable paths
  useEffect(() => {
    if (isMyTurn && priv?.turnStep === 'MOVING') {
      setTab('map');
    }
  }, [isMyTurn, priv?.turnStep]);

  // Discovery postcard briefly on target visit
  useEffect(() => {
    const disc = priv?.discovery;
    if (!disc || disc.id === lastDiscoveryIdRef.current) return;
    lastDiscoveryIdRef.current = disc.id;
    if (disc.playerId === priv?.viewerPlayerId) {
      setActiveDiscovery(disc);
      if (!priv?.winnerId) {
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
      }, 3800);
    }
  }, [priv?.discovery, priv?.viewerPlayerId, priv?.winnerId]);

  // Quiz chimes on active player's phone
  useEffect(() => {
    const quiz = priv?.activeQuiz;
    if (!quiz || !me || quiz.playerId !== me.id) return;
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
  }, [priv?.activeQuiz, me]);

  // Victory fanfare when game ends
  useEffect(() => {
    const winnerId = priv?.winnerId ?? null;
    if (!winnerId || lastWinnerIdRef.current === winnerId) return;
    lastWinnerIdRef.current = winnerId;
    soundEngine.victory();
  }, [priv?.winnerId]);

  // Subtle error knock on server rejection toast
  useEffect(() => {
    if (!mp.toast) {
      lastToastIdRef.current = null;
      return;
    }
    if (mp.toast.id !== lastToastIdRef.current) {
      lastToastIdRef.current = mp.toast.id;
      soundEngine.errorToast();
    }
  }, [mp.toast]);

  const reachableMoves = useMemo<MoveOption[]>(() => {
    if (!priv || !me || !isMyTurn) return [];
    if (priv.turnStep === 'MOVING' && priv.diceValue !== null) {
      const occupied = new Set(priv.players.filter((p) => p.id !== me.id).map((p) => p.currentCityId));
      return computeReachableMoves(
        me.currentCityId,
        priv.diceValue,
        priv.targetCityIds,
        me.allTargetsCompleted,
        me.homeCityId,
        occupied
      );
    }
    if (subMode === 'FLIGHT' && priv.turnStep === 'CHOOSE_ACTION') {
      return computeFlightOptions(me.currentCityId);
    }
    return [];
  }, [priv, me, isMyTurn, subMode]);

  const flightOptions = useMemo(() => {
    if (!me) return [];
    return computeFlightOptions(me.currentCityId);
  }, [me]);

  const distanceMap = useMemo(() => {
    if (!me) return {};
    return computeDistanceMap(me.currentCityId, false);
  }, [me]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const cleaned = code.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{4}$/.test(cleaned)) {
      setJoinError('Bitte einen gültigen 4-stelligen Raumcode eingeben.');
      return;
    }
    const trimmedName = name.replace(/\s+/g, ' ').trim();
    if (!trimmedName) {
      setJoinError('Bitte gib einen Spielernamen ein.');
      return;
    }
    if (trimmedName.length > 16) {
      setJoinError('Der Spielername darf maximal 16 Zeichen lang sein.');
      return;
    }
    setJoining(true);
    const res = await mp.joinRoom({
      code: cleaned,
      name: trimmedName,
      color: colorId,
    });
    setJoining(false);
    if (!res.ok || !res.code || !res.sessionToken) {
      setJoinError(res.error ?? 'Beitritt fehlgeschlagen.');
      return;
    }
    savePlayerSession({
      code: res.code,
      sessionToken: res.sessionToken,
      role: 'player',
      playerName: trimmedName,
      colorId,
    });
    setJoinedInfo({
      code: res.code,
      playerId: res.playerId ?? null,
      slotId: res.slotId ?? null,
    });
    setSearchParams({ code: res.code }, { replace: true });
  };

  const handleLeave = async () => {
    clearPlayerSession();
    setJoinedInfo(null);
    await mp.leaveRoom();
    navigate('/');
  };

  const handleRoll = async () => {
    if (!isMyTurn || !priv || priv.turnStep !== 'CHOOSE_ACTION' || rollingAnim) return;
    setRollingAnim(true);
    soundEngine.diceRoll();
    if (rollTimerRef.current !== null) window.clearTimeout(rollTimerRef.current);
    rollTimerRef.current = window.setTimeout(() => {
      setRollingAnim(false);
      rollTimerRef.current = null;
    }, 450);
    await mp.sendAction({ type: 'ROLL' });
  };

  const handleSelectDestination = async (move: MoveOption) => {
    if (!isMyTurn || !priv) return;
    if (subMode === 'FLIGHT') {
      const res = await mp.sendAction({ type: 'FLY', payload: { cityId: move.cityId } });
      if (res.ok) {
        soundEngine.flightTakeoff();
        setSubMode('NONE');
      }
    } else if (priv.turnStep === 'MOVING') {
      const res = await mp.sendAction({ type: 'MOVE', payload: { path: move.path } });
      if (res.ok) soundEngine.pawnStep();
    }
  };

  const handleSelectPlayerTarget = async (targetPlayerId: string) => {
    if (!isMyTurn || !priv) return;
    const type =
      subMode === 'BLITZBESUCH'
        ? 'PLAY_BLITZBESUCH'
        : subMode === 'EINLADUNG'
        ? 'PLAY_EINLADUNG'
        : null;
    if (!type) return;
    const res = await mp.sendAction({ type, payload: { targetPlayerId } });
    if (res.ok) {
      soundEngine.actionCard();
      setSubMode('NONE');
    }
  };

  const handleSwapCard = async (cityId: string) => {
    if (!isMyTurn || subMode !== 'ZIELWECHSEL') return;
    const res = await mp.sendAction({ type: 'PLAY_ZIELWECHSEL', payload: { cityId } });
    if (res.ok) {
      soundEngine.cardDraw();
      setSubMode('NONE');
    }
  };

  // JOIN SCREEN (Mobile-First)
  if (!joinedInfo) {
    return (
      <div className="min-h-screen bg-[#0c1721] px-5 py-6 text-[#f2ede2] flex flex-col justify-between">
        <div className="mx-auto w-full max-w-md">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 text-sm text-[#b9cad8] hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Zurück
            </button>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-[#9fb2c2]">
                {mp.connected ? (
                  <Wifi className="h-4 w-4 text-[#6fcf97]" />
                ) : (
                  <WifiOff className="h-4 w-4 text-[#ef8a84]" />
                )}
                {mp.connected ? 'Online' : 'Verbinde…'}
              </div>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
                aria-pressed={muted}
                title={muted ? 'Ton einschalten' : 'Ton stummschalten'}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border p-2 transition-colors cursor-pointer ${
                  muted
                    ? 'border-[#324a60] text-[#9fb2c2] hover:text-white'
                    : 'border-[#e0a82e]/50 bg-[#e0a82e]/10 text-[#f5c249]'
                }`}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <HelpButton size="sm" showLabel={false} onClick={() => setShowHelp(true)} />
            </div>
          </div>

          <div className="mt-6 flex items-center gap-2.5">
            <Compass className="h-7 w-7 text-[#e0a82e]" />
            <h1
              className="text-3xl font-semibold text-[#faf6ed]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {GAME_NAME}
            </h1>
          </div>
          <p className="mt-2 text-sm text-[#b9cad8]">
            Gib den Raumcode vom Beamer ein und wähle deine Spielfarbe.
          </p>

          <form
            onSubmit={handleJoinSubmit}
            className="mt-6 space-y-5 rounded-2xl border border-[#2f4558] bg-[#122230] p-5 shadow-xl"
          >
            <div>
              <label className="block text-xs font-medium text-[#9fb2c2]">Raumcode (4 Zeichen)</label>
              <input
                type="text"
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 4))
                }
                placeholder="ABCD"
                maxLength={4}
                required
                className="mt-2 w-full rounded-xl border border-[#344d63] bg-[#0b1620] px-4 py-3.5 text-center font-mono text-3xl font-bold tracking-[0.28em] text-[#faf6ed] placeholder-[#4f6477] focus:border-[#e0a82e] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="player-name-input" className="block text-xs font-medium text-[#9fb2c2]">
                Dein Name (max. 16 Zeichen)
              </label>
              <input
                id="player-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z. B. Anna"
                maxLength={16}
                required
                className="mt-2 w-full rounded-xl border border-[#344d63] bg-[#0b1620] px-4 py-3 text-base text-[#faf6ed] placeholder-[#4f6477] focus:border-[#e0a82e] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#9fb2c2]">Spielfarbe</label>
              <div className="mt-2 grid grid-cols-6 gap-2">
                {PLAYER_COLORS.map((c) => {
                  const selected = c.id === colorId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setColorId(c.id)}
                      aria-label={c.label}
                      className={`flex h-12 items-center justify-center rounded-xl border-2 text-base font-bold text-white transition-transform cursor-pointer ${
                        selected ? 'scale-105 border-[#ffd166] ring-2 ring-[#ffd166]/40' : 'border-transparent opacity-80'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    >
                      {c.glyph}
                    </button>
                  );
                })}
              </div>
            </div>

            {joinError && (
              <div className="rounded-xl border border-[#c83e37]/60 bg-[#c83e37]/15 px-3.5 py-2.5 text-sm text-[#ffb4b0]">
                {joinError}
              </div>
            )}

            <button
              type="submit"
              disabled={joining || !mp.connected}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#e0a82e] px-5 py-4 text-base font-bold text-[#111820] shadow-lg transition-all hover:bg-[#eab847] disabled:opacity-45 cursor-pointer"
            >
              <Send className="h-5 w-5" />
              {joining ? 'Verbinde…' : 'Jetzt beitreten'}
            </button>
          </form>
        </div>
        {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
      </div>
    );
  }

  const isRoomAdmin = Boolean(
    mp.lobby?.adminSlotId && joinedInfo.slotId && mp.lobby.adminSlotId === joinedInfo.slotId
  );

  // WAITING LOBBY SCREEN
  if (!priv || !me || !activePlayer || mp.lobby?.phase === 'LOBBY') {
    const lobby = mp.lobby;
    const myLobby = lobby?.players.find((p) => p.slotId === joinedInfo.slotId);
    const adminPlayer = lobby?.players.find((p) => p.slotId === lobby.adminSlotId) ?? null;
    const inviteUrl = buildPlayJoinUrl(publicBaseUrl, joinedInfo.code);

    const handleCopyInvite = async () => {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        setCopiedInvite(true);
        window.setTimeout(() => setCopiedInvite(false), 1800);
      } catch {
        // Ignore clipboard errors in non-HTTPS browsers
      }
    };

    return (
      <div className="min-h-screen bg-[#0c1721] px-5 py-6 text-[#f2ede2] flex flex-col">
        <div className="mx-auto w-full max-w-md flex-1 pb-8">
          <header className="flex items-center justify-between border-b border-[#253748] pb-4">
            <div>
              <div className="text-xs text-[#e0a82e]">Raum</div>
              <div className="font-mono text-2xl font-bold tracking-widest text-[#faf6ed]">
                {joinedInfo.code}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowInviteQr((v) => !v)}
                aria-expanded={showInviteQr}
                aria-label="QR-Code und Einladungslink anzeigen"
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer ${
                  showInviteQr
                    ? 'border-[#e0a82e] bg-[#e0a82e]/15 text-[#ffd87a]'
                    : 'border-[#3a5368] text-[#d8e3ec]'
                }`}
              >
                <QrCode className="h-4 w-4" />
                Einladen
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
                aria-pressed={muted}
                title={muted ? 'Ton einschalten' : 'Ton stummschalten'}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border p-2 transition-colors cursor-pointer ${
                  muted
                    ? 'border-[#3a5368] text-[#9fb2c2] hover:text-white'
                    : 'border-[#e0a82e]/50 bg-[#e0a82e]/10 text-[#f5c249]'
                }`}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <HelpButton size="sm" showLabel={false} onClick={() => setShowHelp(true)} />
              <button
                type="button"
                onClick={handleLeave}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#3a5368] px-3.5 py-2 text-xs text-[#d8e3ec] cursor-pointer"
              >
                <Home className="h-4 w-4" />
                Verlassen
              </button>
            </div>
          </header>

          {showInviteQr && (
            <div className="mt-4 flex items-center gap-4 rounded-2xl border border-[#324a60] bg-[#122230] p-4">
              <div className="shrink-0 rounded-xl bg-white p-2 shadow">
                <QRCodeSVG
                  value={inviteUrl}
                  size={84}
                  level="M"
                  includeMargin={false}
                  aria-label={`QR-Code für Raum ${joinedInfo.code}`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[#e0a82e]">
                  Weitere Handys einladen
                </div>
                <div className="mt-1 break-all font-mono text-xs text-[#c6d3de]">{inviteUrl}</div>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#344d63] bg-[#0b1620] px-2.5 py-1 text-xs font-medium text-[#d8e3ec] cursor-pointer"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#6fcf97]" />
                      Kopiert
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Link kopieren
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {myLobby && (
            <div className="mt-5 flex items-center gap-4 rounded-2xl border border-[#e0a82e]/50 bg-[#142535] p-4">
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#fffdf7] text-lg font-bold text-white"
                style={{ backgroundColor: myLobby.colorHex }}
              >
                {myLobby.colorGlyph}
              </span>
              <div className="min-w-0">
                <div className="text-xs text-[#e0a82e]">
                  {isRoomAdmin ? 'Du bist Raum-Admin!' : 'Du bist dabei!'}
                </div>
                <div className="truncate text-xl font-semibold text-[#faf6ed]">{myLobby.name}</div>
                {isRoomAdmin && (
                  <div className="mt-0.5 text-xs text-[#b9cad8]">
                    Du kannst Bots, Optionen und den Spielstart direkt hier steuern.
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mt-5 rounded-2xl border border-[#2f4558] bg-[#122230] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium text-[#b9cad8]">
                Mitspieler ({lobby?.players.length ?? 0}/6)
              </div>
              {isRoomAdmin && (lobby?.players.length ?? 0) < 6 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={newBotDifficulty}
                    onChange={(e) => setNewBotDifficulty(e.target.value as BotDifficulty)}
                    aria-label="Bot-Schwierigkeit"
                    className="min-h-[44px] rounded-lg border border-[#3a5368] bg-[#0b1620] px-2.5 py-1.5 text-xs text-[#f2ede2] focus:border-[#e0a82e] focus:outline-none cursor-pointer"
                  >
                    <option value="leicht">Bot: Leicht</option>
                    <option value="mittel">Bot: Mittel</option>
                    <option value="taktisch">Bot: Taktisch</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => mp.addBot({ botDifficulty: newBotDifficulty })}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-[#274057] px-3 py-1.5 text-xs font-semibold text-[#faf6ed] hover:bg-[#33526e] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Bot
                  </button>
                </div>
              )}
            </div>

            <div className="mt-3 space-y-2">
              {lobby?.players.map((p) => {
                const pIsAdmin = lobby.adminSlotId === p.slotId;
                return (
                  <div
                    key={p.slotId}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#172838] px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: p.colorHex }}
                      >
                        {p.colorGlyph}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#faf6ed]">
                          {p.name}
                          {pIsAdmin && (
                            <span className="ml-1.5 text-xs font-semibold text-[#ffd87a]">
                              · Raum-Admin
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-[#9fb2c2]">
                          {p.isBot ? (
                            <>
                              <Bot className="h-3.5 w-3.5 text-[#e0a82e]" />
                              <span className="capitalize">Bot ({p.botDifficulty})</span>
                            </>
                          ) : p.connected ? (
                            <span className="text-[#6fcf97]">Bereit</span>
                          ) : (
                            <span className="text-[#ef8a84]">Offline</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isRoomAdmin && p.slotId !== joinedInfo.slotId && (
                      <button
                        type="button"
                        onClick={() => mp.removePlayer(p.slotId)}
                        aria-label={`${p.name} entfernen`}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#8ea3b5] hover:bg-[#c83e37]/20 hover:text-[#f89b96] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {isRoomAdmin && lobby ? (
            <div className="mt-5 space-y-4 rounded-2xl border border-[#e0a82e]/40 bg-[#122230] p-4">
              <div className="text-sm font-semibold text-[#ffd87a]">
                Raum-Einstellungen (Admin)
              </div>

              <div>
                <div className="text-xs text-[#9fb2c2]">Reiselänge</div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-xl border border-[#243647] bg-[#0b1620] p-1">
                  <button
                    type="button"
                    onClick={() => mp.updateSettings({ cardsPerRegion: 2 })}
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      lobby.cardsPerRegion === 2
                        ? 'bg-[#e0a82e] text-[#111820]'
                        : 'text-[#c6d3de] hover:text-white'
                    }`}
                  >
                    5 Ziele (kurz)
                  </button>
                  <button
                    type="button"
                    onClick={() => mp.updateSettings({ cardsPerRegion: 3 })}
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      lobby.cardsPerRegion === 3
                        ? 'bg-[#e0a82e] text-[#111820]'
                        : 'text-[#c6d3de] hover:text-white'
                    }`}
                  >
                    8 Ziele (klassisch)
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs text-[#9fb2c2]">Nach 90s Inaktivität</div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-xl border border-[#243647] bg-[#0b1620] p-1">
                  {(['bot', 'skip'] as InactivityMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => mp.updateSettings({ inactivityMode: mode })}
                      className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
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

              <div>
                <div className="text-xs text-[#9fb2c2]">Weltwissen-Quiz</div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-xl border border-[#243647] bg-[#0b1620] p-1">
                  <button
                    type="button"
                    onClick={() => mp.updateSettings({ quizEnabled: false })}
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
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
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      lobby.quizEnabled
                        ? 'bg-[#e0a82e] text-[#111820]'
                        : 'text-[#c6d3de] hover:text-white'
                    }`}
                  >
                    Ein (+1 Bonus)
                  </button>
                </div>

                {lobby.quizEnabled && (
                  <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl border border-[#243647] bg-[#0b1620] p-1">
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
                        onClick={() => mp.updateSettings({ quizLevel: lvl.id })}
                        className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          lobby.quizLevel === lvl.id
                            ? 'bg-[#e0a82e] text-[#111820]'
                            : 'text-[#c6d3de] hover:text-white'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={lobby.players.length < 2}
                onClick={() => mp.startGame()}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#e0a82e] px-5 py-3.5 text-base font-bold text-[#111820] shadow-lg transition-all hover:bg-[#eab847] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <Play className="h-5 w-5 fill-current" />
                {lobby.players.length < 2
                  ? 'Mindestens 2 Spieler nötig'
                  : 'Partie starten'}
              </button>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-[#253748] bg-[#101e2b] p-4 text-center">
              {lobby && (
                <div className="text-xs text-[#b9cad8]">
                  {lobby.cardsPerRegion === 2 ? '5 Ziele (kurz)' : '8 Ziele (klassisch)'} ·{' '}
                  {lobby.quizEnabled ? `Quiz (${lobby.quizLevel})` : 'Ohne Quiz'}
                </div>
              )}
              <p className="mt-1.5 text-sm text-[#9fb2c2]">
                Warte darauf, dass{' '}
                <strong className="text-[#faf6ed]">
                  {adminPlayer ? adminPlayer.name : 'der Raum-Admin'}
                </strong>{' '}
                oder der Beamer die Partie startet…
              </p>
            </div>
          )}
        </div>
        {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
      </div>
    );
  }

  // ACTIVE MOBILE PLAY VIEW
  const remainingSeconds = priv.turnDeadlineAt
    ? Math.max(0, Math.ceil((priv.turnDeadlineAt - nowMs) / 1000))
    : null;
  const opponents = priv.players.filter((p) => p.id !== me.id);
  const handCardCounts = (['blitzbesuch', 'einladung', 'zielwechsel'] as ActionCardType[]).map(
    (type) => ({
      type,
      count: priv.actionCards.filter((c) => c === type).length,
    })
  );
  const goalCityIds = [...priv.targetCityIds, me.homeCityId];
  const activeGoalId =
    selectedGoalId && goalCityIds.includes(selectedGoalId) ? selectedGoalId : goalCityIds[0];

  const activeTooltipPhase: TooltipPhaseId | null = (() => {
    if (priv.activeQuiz && priv.activeQuiz.phase === 'QUESTION' && priv.activeQuiz.playerId === me.id) {
      return 'QUIZ';
    }
    if (!isMyTurn) return null;
    if (subMode === 'FLIGHT') return 'FLIGHT';
    if (subMode === 'BLITZBESUCH' || subMode === 'EINLADUNG' || subMode === 'ZIELWECHSEL') {
      return 'ACTION';
    }
    if (priv.turnStep === 'MOVING') return 'MOVING';
    if (priv.turnStep === 'CHOOSE_ACTION') return 'CHOOSE_ACTION';
    return null;
  })();
  const visiblePhaseTooltip =
    activeTooltipPhase && !seenHints[activeTooltipPhase] ? activeTooltipPhase : null;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#0c1721] text-[#f2ede2]">
      {/* Turn Banner (Thumb-clear status at top) */}
      <header
        className={`shrink-0 border-b px-4 py-3 transition-colors ${
          isMyTurn
            ? 'border-[#e0a82e] bg-gradient-to-r from-[#3a2a0b] via-[#2b220f] to-[#1a222c]'
            : 'border-[#253748] bg-[#101e2b]'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#fffdf7] text-sm font-bold text-white"
              style={{ backgroundColor: isMyTurn ? me.colorHex : activePlayer.colorHex }}
            >
              {isMyTurn ? me.colorGlyph : activePlayer.colorGlyph}
            </span>
            <div className="min-w-0">
              <div
                className={`truncate text-base font-bold ${
                  isMyTurn ? 'text-[#ffd87a]' : 'text-[#e8eef3]'
                }`}
              >
                {isMyTurn
                  ? priv.turnStep === 'MOVING'
                    ? `Du bist dran! Wähle ein Ziel (${priv.diceValue})`
                    : 'Du bist dran!'
                  : `${activePlayer.name} zieht …`}
              </div>
              <div className="flex items-center gap-2 text-xs text-[#a9bccb] tabular-nums">
                <span>
                  {me.allTargetsCompleted
                    ? `Heimkehr nach ${CITY_BY_ID[me.homeCityId].name}`
                    : `${me.visitedCityIds.length}/${priv.config.cardsPerRegion * 3 - 1} Ziele`}
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-[#f5c249]">
                  <Plane className="h-3 w-3" />
                  {me.flightTickets}
                </span>
                {remainingSeconds !== null && (
                  <>
                    <span>·</span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono ${
                        remainingSeconds <= 15 ? 'text-[#ff9c96] font-bold' : ''
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {remainingSeconds}s
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
              aria-pressed={muted}
              title={muted ? 'Ton einschalten' : 'Ton stummschalten'}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer ${
                muted
                  ? 'border-[#324a60] text-[#9fb2c2] hover:text-white'
                  : 'border-[#e0a82e]/50 bg-[#e0a82e]/10 text-[#f5c249]'
              }`}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <HelpButton size="sm" showLabel={false} onClick={() => setShowHelp(true)} />
            <button
              type="button"
              onClick={handleLeave}
              aria-label="Raum verlassen"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#324a60] p-2 text-[#a9bccb] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166] cursor-pointer"
            >
              <Home className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* First-Time-Per-Phase Contextual Tooltip */}
      {visiblePhaseTooltip && visiblePhaseTooltip !== 'QUIZ' && (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 flex items-center justify-between gap-2.5 border-b border-[#e0a82e]/40 bg-[#172837] px-3.5 py-2 text-xs text-[#faf6ed]"
        >
          <div className="min-w-0">
            <span className="font-semibold text-[#ffd87a]">
              {I18N.tooltips.phases[visiblePhaseTooltip].title}:{' '}
            </span>
            <span className="text-[#dce6ef]">
              {I18N.tooltips.phases[visiblePhaseTooltip].body}
            </span>
          </div>
          <button
            type="button"
            onClick={() => dismissPhaseHint(visiblePhaseTooltip)}
            className="shrink-0 min-h-[36px] rounded-lg bg-[#e0a82e] px-3 py-1 text-xs font-bold text-[#111820] hover:bg-[#eab847] cursor-pointer"
          >
            {I18N.tooltips.dismiss}
          </button>
        </div>
      )}

      {/* Main Content Area (1 of 3 tabs) */}
      <main className="relative min-h-0 flex-1 overflow-y-auto atlas-scroll">
        {/* TAB 1: Karte */}
        {tab === 'map' && (
          <div className="flex h-full flex-col p-2">
            {(subMode !== 'NONE' || (isMyTurn && priv.turnStep === 'MOVING')) && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#e0a82e]/50 bg-[#1a2631] px-3 py-2 text-xs text-[#ffe39c]">
                <span>
                  {subMode === 'FLIGHT'
                    ? 'Tippe auf einen markierten Zielflughafen.'
                    : subMode === 'BLITZBESUCH'
                    ? 'Tippe auf eine Mitspieler-Figur.'
                    : subMode === 'EINLADUNG'
                    ? 'Tippe auf eine Mitspieler-Figur zum Einladen.'
                    : `Würfel: ${priv.diceValue} — tippe auf eine markierte Stadt.`}
                </span>
                {subMode !== 'NONE' && (
                  <button
                    type="button"
                    onClick={() => setSubMode('NONE')}
                    className="rounded-lg bg-white/10 px-2.5 py-1 font-semibold text-white cursor-pointer"
                  >
                    Abbrechen
                  </button>
                )}
              </div>
            )}
            <div className="min-h-[300px] flex-1">
              <WorldBoard
                players={priv.players}
                currentPlayer={me}
                targetCityIds={priv.targetCityIds}
                reachableMoves={reachableMoves}
                isFlightMode={subMode === 'FLIGHT'}
                isActionBlitzbesuchMode={isMyTurn && subMode === 'BLITZBESUCH'}
                isActionEinladungMode={isMyTurn && subMode === 'EINLADUNG'}
                showTargetHints
                focusedCityId={focusedCityId}
                compactMobile
                onSelectDestination={handleSelectDestination}
                onSelectPlayerTarget={handleSelectPlayerTarget}
                onCityInspect={() => {}}
                onSelfCityTap={() => mp.showToast(I18N.errors.backtracking)}
              />
            </div>
          </div>
        )}

        {/* TAB 2: Meine Ziele (CityCards als Fächer) */}
        {tab === 'goals' && (
          <div className="p-4 pb-8">
            <div className="flex items-center justify-between">
              <h2
                className="text-lg font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Meine Reiseziele
              </h2>
              <span className="text-xs text-[#a9bccb]">
                {priv.targetCityIds.length} offen · {me.visitedCityIds.length} besucht
              </span>
            </div>

            {subMode === 'ZIELWECHSEL' && isMyTurn && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-[#e0a82e] bg-[#2c2411] px-3.5 py-2.5 text-xs text-[#ffe39c]">
                <span>Tippe unten auf das Ziel, das du tauschen möchtest.</span>
                <button
                  type="button"
                  onClick={() => setSubMode('NONE')}
                  className="rounded bg-white/15 px-2 py-1 font-semibold text-white cursor-pointer"
                >
                  Abbrechen
                </button>
              </div>
            )}

            {/* Fächer-Vorschau (horizontal scrollbar, thumb-friendly) */}
            <div className="mt-4 flex items-stretch gap-2 overflow-x-auto pb-3 atlas-scroll snap-x">
              {goalCityIds.map((cityId, idx) => {
                const city = CITY_BY_ID[cityId];
                const isHome = cityId === me.homeCityId;
                const isSelected = cityId === activeGoalId;
                const tilt = (idx - (goalCityIds.length - 1) / 2) * 1.4;
                return (
                  <button
                    key={cityId}
                    type="button"
                    onClick={() => {
                      if (!isHome && subMode === 'ZIELWECHSEL' && isMyTurn) {
                        handleSwapCard(cityId);
                      } else {
                        setSelectedGoalId(cityId);
                      }
                    }}
                    style={{ transform: `rotate(${isSelected ? 0 : tilt}deg)` }}
                    className={`snap-center shrink-0 w-36 rounded-xl border text-left transition-transform cursor-pointer ${
                      isSelected
                        ? 'scale-[1.03] border-[#ffd166] shadow-xl'
                        : isHome
                        ? 'border-[#e0a82e]/60 opacity-95'
                        : 'border-[#334b60] opacity-85'
                    }`}
                  >
                    <CityCard
                      city={city}
                      distance={distanceMap[cityId]}
                      isHome={isHome}
                      isSwapSelectable={!isHome && subMode === 'ZIELWECHSEL' && isMyTurn}
                      compact
                    />
                  </button>
                );
              })}
            </div>

            {/* Detail-Postkarte der ausgewählten Karte */}
            {activeGoalId && CITY_BY_ID[activeGoalId] && (
              <div className="mt-3">
                {activeGoalId === me.homeCityId && (
                  <div className="mb-2 inline-flex items-center gap-1.5 rounded-lg bg-[#e0a82e]/20 px-3 py-1 text-xs font-semibold text-[#ffd87a]">
                    <Home className="h-3.5 w-3.5" />
                    Heimatort (Start & Ziel deiner Reise)
                  </div>
                )}
                <CityCard city={CITY_BY_ID[activeGoalId]} />
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedCityId(activeGoalId);
                      setTab('map');
                    }}
                    className="flex-1 rounded-xl border border-[#3a5368] bg-[#162736] py-3 text-sm font-semibold text-[#faf6ed] cursor-pointer"
                  >
                    Auf Karte zeigen
                  </button>
                  {activeGoalId !== me.homeCityId && subMode === 'ZIELWECHSEL' && isMyTurn && (
                    <button
                      type="button"
                      onClick={() => handleSwapCard(activeGoalId)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#e0a82e] py-3 text-sm font-bold text-[#111820] cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Tauschen
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Aktionen (One-hand friendly big controls) */}
        {tab === 'actions' && (
          <div className="space-y-4 p-4 pb-8">
            {/* Big Dice Button */}
            <div className="rounded-2xl border border-[#2f4558] bg-[#122230] p-5 text-center shadow-lg">
              <div className="flex flex-col items-center gap-3">
                <DiceWidget
                  value={priv.diceValue}
                  rolling={rollingAnim}
                  onClick={isMyTurn && priv.turnStep === 'CHOOSE_ACTION' ? handleRoll : undefined}
                  disabled={!isMyTurn || priv.turnStep !== 'CHOOSE_ACTION'}
                  size="lg"
                />
                {isMyTurn && priv.turnStep === 'CHOOSE_ACTION' ? (
                  <button
                    type="button"
                    onClick={handleRoll}
                    disabled={rollingAnim}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#e0a82e] px-5 py-4 text-lg font-bold text-[#111820] shadow-lg active:scale-[0.98] cursor-pointer"
                  >
                    <Dices className="h-6 w-6" />
                    Würfeln
                  </button>
                ) : isMyTurn && priv.turnStep === 'MOVING' ? (
                  <button
                    type="button"
                    onClick={() => setTab('map')}
                    className="w-full rounded-xl bg-[#2e7d5b] px-5 py-4 text-base font-bold text-white cursor-pointer"
                  >
                    Zielstadt wählen ({priv.diceValue}) → Karte
                  </button>
                ) : (
                  <div className="text-sm text-[#9fb2c2]">
                    {activePlayer.name} ist gerade am Zug…
                  </div>
                )}
              </div>
            </div>

            {/* Flight Ticket Section */}
            <div className="rounded-2xl border border-[#2f4558] bg-[#122230] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[#faf6ed]">
                  <Plane className="h-5 w-5 text-[#e0a82e]" />
                  Flugticket ({me.flightTickets} übrig)
                </div>
                <span className="text-xs text-[#9fb2c2]">
                  {CITY_BY_ID[me.currentCityId]?.name}
                </span>
              </div>
              {flightOptions.length === 0 ? (
                <p className="mt-2 text-xs text-[#8ea3b5]">
                  Dein aktueller Standort hat keinen internationalen Flughafen.
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!isMyTurn || priv.turnStep !== 'CHOOSE_ACTION' || me.flightTickets <= 0}
                    onClick={() => setSubMode((m) => (m === 'FLIGHT' ? 'NONE' : 'FLIGHT'))}
                    className="mt-3 w-full rounded-xl border border-[#e0a82e]/60 bg-[#e0a82e]/15 py-3 text-sm font-semibold text-[#ffd87a] disabled:opacity-40 cursor-pointer"
                  >
                    {subMode === 'FLIGHT' ? 'Flugauswahl schließen' : '1 Flugticket einlösen'}
                  </button>
                  {subMode === 'FLIGHT' && isMyTurn && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {flightOptions.map((opt) => (
                        <button
                          key={opt.cityId}
                          type="button"
                          onClick={() => handleSelectDestination(opt)}
                          className="rounded-xl border border-[#e0a82e]/50 bg-[#1a2c3d] px-3 py-3 text-left text-sm font-semibold text-[#faf6ed] cursor-pointer"
                        >
                          {CITY_BY_ID[opt.cityId]?.name}
                          <div className="text-[11px] font-normal text-[#9fb2c2]">
                            {CITY_BY_ID[opt.cityId]?.country}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Action Cards */}
            <div className="rounded-2xl border border-[#2f4558] bg-[#122230] p-4">
              <div className="flex items-center gap-2 font-semibold text-[#faf6ed]">
                <Sparkles className="h-5 w-5 text-[#a855f7]" />
                Aktionskarten
              </div>
              <p className="mt-1 text-xs text-[#9fb2c2]">
                Vor dem Würfeln spielbar — beendet deinen Zug.
              </p>

              <div className="mt-3 space-y-2.5">
                {handCardCounts.map(({ type, count }) => {
                  const meta = ACTION_CARD_META[type];
                  const modeForCard: LocalSubMode =
                    type === 'blitzbesuch'
                      ? 'BLITZBESUCH'
                      : type === 'einladung'
                      ? 'EINLADUNG'
                      : 'ZIELWECHSEL';
                  const isOpen = subMode === modeForCard;
                  const canPlay = isMyTurn && priv.turnStep === 'CHOOSE_ACTION' && count > 0;

                  return (
                    <div
                      key={type}
                      className={`rounded-xl border p-3 transition-colors ${
                        isOpen
                          ? 'border-[#e0a82e] bg-[#1e2d3b]'
                          : 'border-[#293d50] bg-[#152533]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!canPlay}
                        onClick={() => {
                          if (!isOpen) soundEngine.cardFlip();
                          setSubMode(isOpen ? 'NONE' : modeForCard);
                        }}
                        className="flex w-full items-center justify-between gap-3 text-left disabled:opacity-45 cursor-pointer"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="font-semibold text-[#faf6ed]">{meta.title}</span>
                          </div>
                          <div className="mt-0.5 text-xs text-[#9fb2c2]">{meta.shortDesc}</div>
                        </div>
                        <span className="shrink-0 rounded-lg bg-[#0d1822] px-2.5 py-1 font-mono text-sm font-bold text-[#f2ede2]">
                          ×{count}
                        </span>
                      </button>

                      {isOpen && (type === 'blitzbesuch' || type === 'einladung') && (
                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#2d4358] pt-3">
                          {opponents.map((opp) => (
                            <button
                              key={opp.id}
                              type="button"
                              onClick={() => handleSelectPlayerTarget(opp.id)}
                              className="flex items-center gap-2 rounded-xl border border-[#3a5368] bg-[#0f1d2a] px-3 py-2.5 text-left text-sm font-medium text-[#faf6ed] cursor-pointer"
                            >
                              <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                                style={{ backgroundColor: opp.colorHex }}
                              >
                                {opp.colorGlyph}
                              </span>
                              <span className="truncate">{opp.name}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {isOpen && type === 'zielwechsel' && (
                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#2d4358] pt-3">
                          {priv.targetCityIds.map((tid) => (
                            <button
                              key={tid}
                              type="button"
                              onClick={() => handleSwapCard(tid)}
                              className="rounded-xl border border-[#e0a82e]/50 bg-[#0f1d2a] px-3 py-2.5 text-left text-sm font-medium text-[#faf6ed] cursor-pointer"
                            >
                              {CITY_BY_ID[tid]?.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* One-Hand Bottom Tab Bar */}
      <nav className="grid shrink-0 grid-cols-3 border-t border-[#253748] bg-[#0e1b27]">
        {[
          { id: 'map' as const, label: 'Karte', icon: MapIcon },
          { id: 'goals' as const, label: 'Meine Ziele', icon: Compass },
          { id: 'actions' as const, label: 'Aktionen', icon: Dices },
        ].map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'goals' && tab !== 'goals') {
                  soundEngine.cardFlip();
                }
                setTab(id);
              }}
              className={`flex flex-col items-center justify-center gap-1 py-3 text-xs font-semibold transition-colors cursor-pointer ${
                active ? 'text-[#ffd87a] bg-[#162736]' : 'text-[#95aab9] hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5" />
              {label}
            </button>
          );
        })}
      </nav>

      {/* Brief Discovery Postcard Modal */}
      {!priv.activeQuiz && activeDiscovery && CITY_BY_ID[activeDiscovery.cityId] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setActiveDiscovery(null)}
        >
          <div className="animate-card-pop w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#2e7d5b] bg-[#102920] px-3.5 py-2.5 text-sm text-[#e7f8ef]">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-5 w-5 text-[#6fcf97]" />
                {activeDiscovery.isHomeReturn
                  ? 'Heimatort erreicht!'
                  : `Entdeckt: ${CITY_BY_ID[activeDiscovery.cityId].name}`}
              </div>
              <button
                type="button"
                onClick={() => setActiveDiscovery(null)}
                aria-label="Schließen"
                className="p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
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

      {/* Weltwissen-Quiz Overlay (Antworten NUR am Handy des aktiven Spielers) */}
      {priv.activeQuiz && (() => {
        const quiz = priv.activeQuiz;
        const quizRemaining = Math.max(0, Math.ceil((quiz.deadlineAt - nowMs) / 1000));
        const isQuizForMe = quiz.playerId === me.id;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="animate-card-pop w-full max-w-md overflow-hidden rounded-2xl border-2 border-[#e0a82e] bg-[#122230] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#253748] bg-[#172b3d] px-4 py-3">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-5 w-5 text-[#e0a82e]" />
                  <div>
                    <div className="text-xs font-semibold text-[#e0a82e]">
                      Weltwissen-Quiz · {quiz.cityName}
                    </div>
                    <div className="text-xs text-[#b9cad8]">
                      Stufe {quiz.schwierigkeit} · +1 Bonuspunkt
                    </div>
                  </div>
                </div>
                {quiz.phase === 'QUESTION' && (
                  <div
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-sm font-bold tabular-nums ${
                      quizRemaining <= 5
                        ? 'border-[#c83e37] bg-[#c83e37]/25 text-[#ffb4b0]'
                        : 'border-[#e0a82e]/60 bg-[#0d1924] text-[#ffd87a]'
                    }`}
                  >
                    <Clock className="h-4 w-4" />
                    {quizRemaining}s
                  </div>
                )}
              </div>

              {quiz.phase === 'QUESTION' && (
                <div className="h-1.5 w-full bg-[#0b151e]">
                  <div
                    className="h-full bg-[#e0a82e] transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.max(0, (quizRemaining / QUIZ_TIMER_SECONDS) * 100))}%`,
                    }}
                  />
                </div>
              )}

              <div className="p-4 space-y-4">
                <div
                  className="text-lg font-semibold leading-snug text-[#faf6ed]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {quiz.frage}
                </div>

                {visiblePhaseTooltip === 'QUIZ' && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e0a82e]/50 bg-[#172837] px-3 py-2 text-xs text-[#dce6ef]">
                    <span>{I18N.tooltips.phases.QUIZ.body}</span>
                    <button
                      type="button"
                      onClick={() => dismissPhaseHint('QUIZ')}
                      className="shrink-0 rounded-md bg-[#e0a82e] px-2.5 py-1 font-bold text-[#111820] cursor-pointer"
                    >
                      {I18N.tooltips.dismiss}
                    </button>
                  </div>
                )}

                {quiz.phase === 'QUESTION' ? (
                  isQuizForMe && quiz.options ? (
                    <div className="space-y-2.5">
                      {(['A', 'B', 'C'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          disabled={answeredQuizId === quiz.quizId}
                          onClick={async () => {
                            setAnsweredQuizId(quiz.quizId);
                            await mp.answerQuiz({ quizId: quiz.quizId, option: opt });
                          }}
                          className="flex w-full items-center gap-3 rounded-xl border border-[#3a5368] bg-[#162736] px-4 py-3.5 text-left text-sm font-medium text-[#faf6ed] hover:border-[#e0a82e] hover:bg-[#1e3346] active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e0a82e] font-mono text-sm font-bold text-[#111820]">
                            {opt}
                          </span>
                          <span>{quiz.options![opt]}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#2c4358] bg-[#0e1b27] px-4 py-3 text-sm text-[#b9cad8]">
                      <strong className="text-[#ffd87a]">{quiz.playerName}</strong> beantwortet
                      gerade diese Frage auf seinem Gerät…
                    </div>
                  )
                ) : (
                  <div className="space-y-3">
                    <div
                      className={`rounded-xl border px-3.5 py-3 text-sm font-semibold ${
                        quiz.isCorrect
                          ? 'border-[#2e7d5b] bg-[#102920] text-[#6fcf97]'
                          : 'border-[#e0a82e]/50 bg-[#1a2836] text-[#ffd87a]'
                      }`}
                    >
                      {quiz.isCorrect
                        ? 'Richtig! +1 Bonuspunkt'
                        : quiz.selectedOption === null
                        ? 'Zeit abgelaufen — kein Punktabzug.'
                        : 'Leider falsch — kein Punktabzug.'}
                      <div className="mt-1 text-xs font-normal text-[#faf6ed]">
                        Richtig ({quiz.correctOption}): {quiz.correctAnswerText}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#2c4358] bg-[#0e1b27] p-3.5">
                      <div className="text-xs font-semibold text-[#e0a82e]">Funfact</div>
                      <p className="mt-1 text-sm leading-relaxed text-[#e8eef3]">{quiz.funfact}</p>
                      <div className="mt-2 text-[11px] text-[#8ea3b5]">
                        Quelle: {quiz.quelle || 'Weltatlas-Redaktion'}, Stand:{' '}
                        {quiz.standDatum || '2025-01-01'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}

      {mp.gameOver && (
        <PublicGameOverModal
          data={mp.gameOver}
          onRestart={isRoomAdmin ? () => mp.restartGame() : undefined}
          onBackHome={handleLeave}
        />
      )}

      {mp.toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-20 z-50 w-[90%] max-w-sm -translate-x-1/2 rounded-xl border border-[#e0a82e]/70 bg-[#101e2b] px-4 py-3 text-center text-sm font-medium text-[#ffe39c] shadow-2xl"
        >
          {translateErrorToast(mp.toast.message)}
        </div>
      )}
    </div>
  );
};

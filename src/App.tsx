import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Eye,
  EyeOff,
  Flag,
  Home,
  Plane,
  ScrollText,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CityCard } from './components/CityCard';
import { DiceWidget } from './components/DiceWidget';
import {
  CityInspectModal,
  GameOverModal,
  HandoffOverlay,
  RulesModal,
} from './components/GameModals';
import { TitleScreen } from './components/TitleScreen';
import { WorldBoard } from './components/WorldBoard';
import { ACTION_CARD_META } from './data/assets';
import { CITY_BY_ID } from './data/worldData';
import {
  ActionCardType,
  City,
  DiscoveredCityEvent,
  GameConfig,
  GamePhase,
  LogEntry,
  MoveOption,
  Player,
  SavedGameState,
  TurnStep,
} from './types/game';
import { soundEngine } from './utils/audio';
import {
  calculateScoreBreakdown,
  chooseBotActionCard,
  chooseBotMove,
  clearGameFromStorage,
  initializeGameState,
  loadGameFromStorage,
  saveGameToStorage,
  shouldBotFly,
} from './utils/gameLogic';
import {
  computeDistanceMap,
  computeFlightOptions,
  computeReachableMoves,
  findVisitedAlongPath,
} from './utils/pathfinding';

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [gameState, setGameState] = useState<SavedGameState | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<SavedGameState | null>(() => loadGameFromStorage());
  const [rolling, setRolling] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showLogDrawer, setShowLogDrawer] = useState(false);
  const [inspectedCity, setInspectedCity] = useState<City | null>(null);
  const [discoveredEvent, setDiscoveredEvent] = useState<DiscoveredCityEvent | null>(null);
  const [focusedCityId, setFocusedCityId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'hand' | 'standings'>('hand');
  const [localTargetHints, setLocalTargetHints] = useState(true);

  const botTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const pendingHandoffRef = useRef(false);
  const pendingBotActionRef = useRef<{ card: ActionCardType; targetPlayerId?: string; swapCityId?: string } | null>(null);

  const showTransientBanner = useCallback((msg: string) => {
    setStatusBanner(msg);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setStatusBanner(null), 3200);
  }, []);

  const clearBotTimer = useCallback(() => {
    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearBotTimer();
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, [clearBotTimer]);

  // Persist active game state cleanly in localStorage
  useEffect(() => {
    if (gameState && phase !== 'TITLE_MENU') {
      saveGameToStorage(gameState);
      setSavedSnapshot(gameState);
    }
  }, [gameState, phase]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.muted = next;
      return next;
    });
  }, []);

  const currentPlayer = gameState ? gameState.players[gameState.currentPlayerIndex] : null;
  const isHumanTurn = Boolean(currentPlayer && !currentPlayer.isBot && phase === 'PLAYING');

  // Compute legal destinations for the active turn step
  const reachableMoves = useMemo<MoveOption[]>(() => {
    if (!gameState || !currentPlayer) return [];
    if (gameState.turnStep === 'MOVING' && gameState.diceValue) {
      const occupied = new Set(
        gameState.players.filter((p) => p.id !== currentPlayer.id).map((p) => p.currentCityId)
      );
      return computeReachableMoves(
        currentPlayer.currentCityId,
        gameState.diceValue,
        currentPlayer.targetCityIds,
        currentPlayer.allTargetsCompleted,
        currentPlayer.homeCityId,
        occupied
      );
    }
    if (gameState.turnStep === 'FLIGHT_SELECT') {
      return computeFlightOptions(currentPlayer.currentCityId);
    }
    return [];
  }, [gameState, currentPlayer]);

  // Distance map for current human player's hand cards
  const distanceFromCurrent = useMemo(() => {
    if (!currentPlayer) return {};
    return computeDistanceMap(currentPlayer.currentCityId, false);
  }, [currentPlayer]);

  const addLog = (state: SavedGameState, entry: Omit<LogEntry, 'id' | 'turn'>): LogEntry[] => {
    const newEntry: LogEntry = {
      ...entry,
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      turn: state.roundNumber,
    };
    return [newEntry, ...state.logs].slice(0, 60);
  };

  // Start a new game
  const handleStartGame = useCallback(
    (config: GameConfig) => {
      clearBotTimer();
      const fresh = initializeGameState(config);
      setGameState(fresh);
      setLocalTargetHints(config.showTargetHints);
      setDiscoveredEvent(null);
      setInspectedCity(null);
      setFocusedCityId(null);
      setSidebarTab('hand');
      setPhase('PLAYING');
      soundEngine.cardFlip();
    },
    [clearBotTimer]
  );

  // Resume saved game
  const handleResumeGame = useCallback(() => {
    const loaded = loadGameFromStorage();
    if (!loaded) return;
    setGameState(loaded);
    setLocalTargetHints(loaded.config.showTargetHints);
    setPhase(loaded.winnerId ? 'GAME_OVER' : 'PLAYING');
    soundEngine.cardFlip();
  }, []);

  // Advance to the next player's turn
  const advanceTurn = useCallback(
    (prev: SavedGameState): { nextState: SavedGameState; triggerHandoff: boolean; gameOver: boolean } => {
      if (prev.winnerId) {
        return {
          nextState: { ...prev, turnStep: 'CHOOSE_ACTION', diceValue: null },
          triggerHandoff: false,
          gameOver: true,
        };
      }

      const nextIndex = (prev.currentPlayerIndex + 1) % prev.players.length;
      const nextRound = nextIndex === 0 ? prev.roundNumber + 1 : prev.roundNumber;
      const nextPlayer = prev.players[nextIndex];
      const humanCount = prev.players.filter((p) => !p.isBot).length;
      const shouldCurtain =
        prev.config.passAndPlayCurtain && humanCount >= 2 && !nextPlayer.isBot;

      return {
        nextState: {
          ...prev,
          currentPlayerIndex: nextIndex,
          roundNumber: nextRound,
          turnStep: 'CHOOSE_ACTION',
          diceValue: null,
        },
        triggerHandoff: shouldCurtain,
        gameOver: false,
      };
    },
    []
  );

  // Execute movement (from dice roll or flight ticket)
  const executeMove = useCallback(
    (move: MoveOption, isFlight = false) => {
      if (!gameState) return;
      const active = gameState.players[gameState.currentPlayerIndex];
      const destCity = CITY_BY_ID[move.cityId];

      if (isFlight) {
        soundEngine.flightTakeoff();
      } else {
        soundEngine.pawnStep();
      }

      const { visitedNow, reachedHome } = findVisitedAlongPath(
        move.path,
        active.targetCityIds,
        active.homeCityId
      );

      const newTargets = active.targetCityIds.filter((id) => !visitedNow.includes(id));
      const newVisited = [...active.visitedCityIds, ...visitedNow];
      const allDone = newTargets.length === 0;
      const returnedHome = reachedHome || (allDone && move.cityId === active.homeCityId);

      const updatedPlayer: Player = {
        ...active,
        currentCityId: move.cityId,
        targetCityIds: newTargets,
        visitedCityIds: newVisited,
        flightTickets: isFlight ? Math.max(0, active.flightTickets - 1) : active.flightTickets,
        flightsUsed: isFlight ? active.flightsUsed + 1 : active.flightsUsed,
        allTargetsCompleted: allDone,
        returnedHome,
        turnsTaken: active.turnsTaken + 1,
      };

      const updatedPlayers = gameState.players.map((p, i) =>
        i === gameState.currentPlayerIndex ? updatedPlayer : p
      );

      let nextLogs = addLog(gameState, {
        playerName: active.name,
        playerColor: active.colorHex,
        kind: isFlight ? 'flight' : 'move',
        text: isFlight
          ? `fliegt mit Flugticket nach ${destCity.name}.`
          : `zieht nach ${destCity.name} (${move.steps} ${move.steps === 1 ? 'Schritt' : 'Schritte'}).`,
      });

      let winnerId = gameState.winnerId;
      let finisherId = gameState.finisherId;

      if (visitedNow.length > 0) {
        soundEngine.cityDiscovered();
        const names = visitedNow.map((id) => CITY_BY_ID[id].name).join(', ');
        const visitEntry: LogEntry = {
          id: `log_visit_${Date.now()}`,
          turn: gameState.roundNumber,
          playerName: active.name,
          playerColor: active.colorHex,
          kind: 'visit',
          text: `besucht Pflichtziel: ${names}!`,
        };
        nextLogs = [visitEntry, ...nextLogs].slice(0, 60);
      }

      if (returnedHome) {
        soundEngine.victory();
        finisherId = active.id;
        winnerId = active.id;
        const winEntry: LogEntry = {
          id: `log_win_${Date.now()}`,
          turn: gameState.roundNumber,
          playerName: active.name,
          playerColor: active.colorHex,
          kind: 'win',
          text: `kehrt als Erster zum Heimatort ${CITY_BY_ID[active.homeCityId].name} zurück!`,
        };
        nextLogs = [winEntry, ...nextLogs].slice(0, 60);
      }

      const workingState: SavedGameState = {
        ...gameState,
        players: updatedPlayers,
        logs: nextLogs,
        winnerId,
        finisherId,
      };

      // Show celebration postcard for human discovery
      if (!active.isBot && (visitedNow.length > 0 || returnedHome)) {
        const lastDiscoveredId = visitedNow[visitedNow.length - 1] ?? active.homeCityId;
        setDiscoveredEvent({
          playerId: active.id,
          playerName: active.name,
          playerColor: active.colorHex,
          city: CITY_BY_ID[lastDiscoveredId],
          isHomeReturn: returnedHome,
          remainingTargets: newTargets.length,
        });
        setInspectedCity(CITY_BY_ID[lastDiscoveredId]);
      } else if (visitedNow.length > 0) {
        showTransientBanner(`${active.name} besucht ${CITY_BY_ID[visitedNow[visitedNow.length - 1]].name}!`);
      }

      if (returnedHome) {
        setGameState({ ...workingState, turnStep: 'CHOOSE_ACTION', diceValue: null });
        setPhase('GAME_OVER');
        return;
      }

      const { nextState, triggerHandoff } = advanceTurn(workingState);
      setGameState(nextState);
      if (triggerHandoff) {
        if (!active.isBot && visitedNow.length > 0) {
          pendingHandoffRef.current = true;
        } else {
          setPhase('HANDOFF');
        }
      }
    },
    [advanceTurn, gameState, showTransientBanner]
  );

  // Roll the die
  const handleRollDice = useCallback(() => {
    if (!gameState || !currentPlayer || gameState.turnStep !== 'CHOOSE_ACTION' || rolling) return;

    setRolling(true);
    soundEngine.diceRoll();

    const rolled = 1 + Math.floor(Math.random() * 6);
    window.setTimeout(() => {
      setRolling(false);
      setGameState((prev) => {
        if (!prev) return prev;
        const p = prev.players[prev.currentPlayerIndex];
        const logs = addLog(prev, {
          playerName: p.name,
          playerColor: p.colorHex,
          kind: 'roll',
          text: `würfelt eine ${rolled}.`,
        });

        const occupied = new Set(prev.players.filter((x) => x.id !== p.id).map((x) => x.currentCityId));
        const opts = computeReachableMoves(
          p.currentCityId,
          rolled,
          p.targetCityIds,
          p.allTargetsCompleted,
          p.homeCityId,
          occupied
        );

        // If no legal move exists (extremely rare), pass turn cleanly
        if (opts.length === 0) {
          showTransientBanner(`${p.name} kann mit einer ${rolled} nicht ziehen.`);
          const { nextState } = advanceTurn({ ...prev, logs });
          return nextState;
        }

        return {
          ...prev,
          diceValue: rolled,
          turnStep: 'MOVING',
          logs,
        };
      });
    }, 380);
  }, [advanceTurn, currentPlayer, gameState, rolling, showTransientBanner]);

  // Toggle Flight Ticket mode
  const handleToggleFlight = useCallback(() => {
    if (!gameState || !currentPlayer || currentPlayer.isBot) return;
    if (gameState.turnStep === 'FLIGHT_SELECT') {
      setGameState((prev) => (prev ? { ...prev, turnStep: 'CHOOSE_ACTION' } : prev));
      return;
    }
    if (gameState.turnStep !== 'CHOOSE_ACTION') return;
    if (currentPlayer.flightTickets <= 0) {
      showTransientBanner('Keine Flugtickets mehr übrig.');
      return;
    }
    const flightOpts = computeFlightOptions(currentPlayer.currentCityId);
    if (flightOpts.length === 0) {
      showTransientBanner('Diese Stadt hat keinen internationalen Flughafen.');
      return;
    }
    soundEngine.cardFlip();
    setGameState((prev) => (prev ? { ...prev, turnStep: 'FLIGHT_SELECT' } : prev));
  }, [currentPlayer, gameState, showTransientBanner]);

  // Initiate an action card
  const handlePlayActionCard = useCallback(
    (card: ActionCardType) => {
      if (!gameState || !currentPlayer || currentPlayer.isBot) return;
      if (gameState.turnStep !== 'CHOOSE_ACTION' && gameState.turnStep !== 'ACTION_BESUCH' && gameState.turnStep !== 'ACTION_EINLADUNG' && gameState.turnStep !== 'ACTION_TAUSCH') {
        return;
      }

      const stepByCard: Record<ActionCardType, TurnStep> = {
        besuch: 'ACTION_BESUCH',
        einladung: 'ACTION_EINLADUNG',
        kartentausch: 'ACTION_TAUSCH',
      };
      const targetStep = stepByCard[card];

      if (gameState.turnStep === targetStep) {
        setGameState((prev) => (prev ? { ...prev, turnStep: 'CHOOSE_ACTION' } : prev));
        return;
      }

      soundEngine.cardFlip();
      setGameState((prev) => (prev ? { ...prev, turnStep: targetStep } : prev));
    },
    [currentPlayer, gameState]
  );

  // Execute Besuch or Einladung against an opponent
  const handleSelectPlayerTarget = useCallback(
    (targetPlayerId: string) => {
      if (!gameState || !currentPlayer) return;
      const target = gameState.players.find((p) => p.id === targetPlayerId);
      if (!target || target.id === currentPlayer.id) return;

      const cardIdx = (type: ActionCardType) => currentPlayer.actionCards.indexOf(type);

      if (gameState.turnStep === 'ACTION_BESUCH') {
        const idx = cardIdx('besuch');
        if (idx === -1) return;
        soundEngine.actionCard();

        const newHand = currentPlayer.actionCards.filter((_, i) => i !== idx);
        const destCityId = target.currentCityId;
        const { visitedNow, reachedHome } = findVisitedAlongPath(
          [currentPlayer.currentCityId, destCityId],
          currentPlayer.targetCityIds,
          currentPlayer.homeCityId
        );
        const newTargets = currentPlayer.targetCityIds.filter((id) => !visitedNow.includes(id));
        const newVisited = [...currentPlayer.visitedCityIds, ...visitedNow];
        const allDone = newTargets.length === 0;
        const returnedHome = reachedHome || (allDone && destCityId === currentPlayer.homeCityId);

        const updatedActive: Player = {
          ...currentPlayer,
          currentCityId: destCityId,
          targetCityIds: newTargets,
          visitedCityIds: newVisited,
          allTargetsCompleted: allDone,
          returnedHome,
          actionCards: newHand,
          actionsUsed: currentPlayer.actionsUsed + 1,
        };

        const logs = addLog(gameState, {
          playerName: currentPlayer.name,
          playerColor: currentPlayer.colorHex,
          kind: 'action',
          text: `nutzt „Besuch“ und springt zu ${target.name} nach ${CITY_BY_ID[destCityId].name}.`,
        });

        const nextStateBase: SavedGameState = {
          ...gameState,
          players: gameState.players.map((p) => (p.id === currentPlayer.id ? updatedActive : p)),
          logs,
          winnerId: returnedHome ? currentPlayer.id : gameState.winnerId,
          finisherId: returnedHome ? currentPlayer.id : gameState.finisherId,
        };

        if (!currentPlayer.isBot && (visitedNow.length > 0 || returnedHome)) {
          const cid = visitedNow[visitedNow.length - 1] ?? currentPlayer.homeCityId;
          setDiscoveredEvent({
            playerId: currentPlayer.id,
            playerName: currentPlayer.name,
            playerColor: currentPlayer.colorHex,
            city: CITY_BY_ID[cid],
            isHomeReturn: returnedHome,
            remainingTargets: newTargets.length,
          });
          setInspectedCity(CITY_BY_ID[cid]);
        }

        if (returnedHome) {
          soundEngine.victory();
          setGameState({ ...nextStateBase, turnStep: 'CHOOSE_ACTION', diceValue: null });
          setPhase('GAME_OVER');
          return;
        }

        // After Besuch you still get to take a normal turn!
        setGameState({ ...nextStateBase, turnStep: 'CHOOSE_ACTION' });
        showTransientBanner(`Besuch bei ${target.name} ausgeführt! Du darfst jetzt würfeln.`);
        return;
      }

      if (gameState.turnStep === 'ACTION_EINLADUNG') {
        const idx = cardIdx('einladung');
        if (idx === -1) return;
        soundEngine.actionCard();

        const newHand = currentPlayer.actionCards.filter((_, i) => i !== idx);
        const updatedActive: Player = {
          ...currentPlayer,
          actionCards: newHand,
          actionsUsed: currentPlayer.actionsUsed + 1,
        };
        const updatedTarget: Player = {
          ...target,
          currentCityId: currentPlayer.currentCityId,
        };

        const logs = addLog(gameState, {
          playerName: currentPlayer.name,
          playerColor: currentPlayer.colorHex,
          kind: 'action',
          text: `nutzt „Einladung“ und holt ${target.name} nach ${CITY_BY_ID[currentPlayer.currentCityId].name}.`,
        });

        setGameState({
          ...gameState,
          players: gameState.players.map((p) => {
            if (p.id === currentPlayer.id) return updatedActive;
            if (p.id === target.id) return updatedTarget;
            return p;
          }),
          logs,
          turnStep: 'CHOOSE_ACTION',
        });
        showTransientBanner(`${target.name} wurde nach ${CITY_BY_ID[currentPlayer.currentCityId].name} eingeladen!`);
      }
    },
    [currentPlayer, gameState, showTransientBanner]
  );

  // Execute Kartentausch on a chosen target city card
  const handleSwapCityCard = useCallback(
    (swapCityId: string, fromBot = false) => {
      if (!gameState || !currentPlayer || (!fromBot && gameState.turnStep !== 'ACTION_TAUSCH')) return;
      const idx = currentPlayer.actionCards.indexOf('kartentausch');
      if (idx === -1) return;

      const oldCity = CITY_BY_ID[swapCityId];
      const pool = [...gameState.deckByRegion[oldCity.region]];
      const replacementId = pool.pop();
      if (!replacementId) {
        showTransientBanner('Keine weiteren Karten in dieser Region im Stapel.');
        setGameState((prev) => (prev ? { ...prev, turnStep: 'CHOOSE_ACTION' } : prev));
        return;
      }

      soundEngine.actionCard();
      pool.unshift(swapCityId); // Put old card back under the stack

      const updatedTargets = currentPlayer.targetCityIds.map((id) =>
        id === swapCityId ? replacementId : id
      );
      const updatedActive: Player = {
        ...currentPlayer,
        targetCityIds: updatedTargets,
        actionCards: currentPlayer.actionCards.filter((_, i) => i !== idx),
        actionsUsed: currentPlayer.actionsUsed + 1,
      };

      const logs = addLog(gameState, {
        playerName: currentPlayer.name,
        playerColor: currentPlayer.colorHex,
        kind: 'action',
        text: `tauscht eine Zielkarte der Region ${oldCity.region === 'red' ? 'Rot' : oldCity.region === 'green' ? 'Grün' : 'Orange'}.`,
      });

      setGameState({
        ...gameState,
        players: gameState.players.map((p) => (p.id === currentPlayer.id ? updatedActive : p)),
        deckByRegion: {
          ...gameState.deckByRegion,
          [oldCity.region]: pool,
        },
        logs,
        turnStep: 'CHOOSE_ACTION',
      });
      showTransientBanner(`Neues Reiseziel gezogen: ${CITY_BY_ID[replacementId].name}!`);
    },
    [currentPlayer, gameState, showTransientBanner]
  );

  // Automatic AI Bot Scheduler
  useEffect(() => {
    if (phase !== 'PLAYING' || !gameState || !currentPlayer || !currentPlayer.isBot || rolling) return;

    clearBotTimer();

    if (gameState.turnStep === 'CHOOSE_ACTION') {
      botTimerRef.current = window.setTimeout(() => {
        // 1. Consider a smart action card first
        const actionChoice = chooseBotActionCard(currentPlayer, gameState.players);
        if (actionChoice && actionChoice.card === 'besuch' && actionChoice.targetPlayerId) {
          const target = gameState.players.find((p) => p.id === actionChoice.targetPlayerId);
          if (target) {
            pendingBotActionRef.current = actionChoice;
            setGameState((prev) => (prev ? { ...prev, turnStep: 'ACTION_BESUCH' } : prev));
            return;
          }
        }
        if (actionChoice && actionChoice.card === 'kartentausch' && actionChoice.swapCityId) {
          handleSwapCityCard(actionChoice.swapCityId, true);
          return;
        }

        // 2. Consider flying via Flugticket
        const flightOpt = shouldBotFly(currentPlayer);
        if (flightOpt) {
          executeMove(flightOpt, true);
          return;
        }

        // 3. Otherwise roll the die!
        handleRollDice();
      }, 650);
      return;
    }

    if (gameState.turnStep === 'ACTION_BESUCH') {
      const actionChoice = pendingBotActionRef.current;
      pendingBotActionRef.current = null;
      if (actionChoice?.targetPlayerId) {
        botTimerRef.current = window.setTimeout(() => {
          handleSelectPlayerTarget(actionChoice.targetPlayerId!);
        }, 480);
      } else {
        setGameState((prev) => (prev ? { ...prev, turnStep: 'CHOOSE_ACTION' } : prev));
      }
      return;
    }

    if (gameState.turnStep === 'MOVING' && gameState.diceValue) {
      botTimerRef.current = window.setTimeout(() => {
        const best = chooseBotMove(currentPlayer, reachableMoves);
        if (best) {
          executeMove(best, false);
        }
      }, 720);
    }
  }, [
    clearBotTimer,
    currentPlayer,
    executeMove,
    gameState,
    handleRollDice,
    handleSelectPlayerTarget,
    handleSwapCityCard,
    phase,
    reachableMoves,
    rolling,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') {
        setShowRules(false);
        setShowLogDrawer(false);
        setInspectedCity(null);
        setDiscoveredEvent(null);
        if (
          gameState &&
          (gameState.turnStep === 'FLIGHT_SELECT' ||
            gameState.turnStep === 'ACTION_BESUCH' ||
            gameState.turnStep === 'ACTION_EINLADUNG' ||
            gameState.turnStep === 'ACTION_TAUSCH')
        ) {
          setGameState((prev) => (prev ? { ...prev, turnStep: 'CHOOSE_ACTION' } : prev));
        }
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if ((e.key === ' ' || e.key === 'Enter') && phase === 'PLAYING' && isHumanTurn && gameState?.turnStep === 'CHOOSE_ACTION' && !inspectedCity && !showRules) {
        e.preventDefault();
        handleRollDice();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, handleRollDice, inspectedCity, isHumanTurn, phase, showRules, toggleMute]);

  const handleBackToMenu = () => {
    clearBotTimer();
    setPhase('TITLE_MENU');
    setDiscoveredEvent(null);
    setInspectedCity(null);
  };

  const handlePlayAgain = () => {
    if (!gameState) return;
    clearGameFromStorage();
    handleStartGame(gameState.config);
  };

  const standings = useMemo(() => {
    if (!gameState) return [];
    return calculateScoreBreakdown(gameState.players, gameState.finisherId);
  }, [gameState]);

  // Render Title Menu
  if (phase === 'TITLE_MENU' || !gameState || !currentPlayer) {
    const savedSummary = savedSnapshot
      ? `Runde ${savedSnapshot.roundNumber} · ${savedSnapshot.players.length} Reisende`
      : undefined;
    return (
      <>
        <TitleScreen
          hasSavedGame={Boolean(savedSnapshot && !savedSnapshot.winnerId)}
          savedSummary={savedSummary}
          onStartGame={handleStartGame}
          onResumeGame={handleResumeGame}
          onOpenRules={() => setShowRules(true)}
        />
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </>
    );
  }

  const atAirport = Boolean(CITY_BY_ID[currentPlayer.currentCityId].isAirport);
  const canFly =
    isHumanTurn &&
    gameState.turnStep === 'CHOOSE_ACTION' &&
    atAirport &&
    currentPlayer.flightTickets > 0;

  // Group unique action cards in hand with counts
  const actionCounts = currentPlayer.actionCards.reduce<Record<ActionCardType, number>>(
    (acc, card) => {
      acc[card] = (acc[card] ?? 0) + 1;
      return acc;
    },
    { besuch: 0, einladung: 0, kartentausch: 0 }
  );

  // Determine clear German turn prompt
  const turnInstruction = (() => {
    if (currentPlayer.isBot) {
      return `${currentPlayer.name} plant den nächsten Zug …`;
    }
    switch (gameState.turnStep) {
      case 'CHOOSE_ACTION':
        return 'Würfle, löse ein Flugticket ein oder spiele eine Aktionskarte.';
      case 'MOVING':
        return `Wähle eines der markierten Ziele auf der Weltkarte (bis zu ${gameState.diceValue} Schritte).`;
      case 'FLIGHT_SELECT':
        return 'Wähle einen goldenen Zielflughafen für dein Flugticket.';
      case 'ACTION_BESUCH':
        return 'Klicke auf einen Mitspieler auf der Karte oder in der Liste, um ihn zu besuchen.';
      case 'ACTION_EINLADUNG':
        return 'Wähle einen Mitspieler, den du in deine Stadt einlädst.';
      case 'ACTION_TAUSCH':
        return 'Klicke unten auf eine deiner Zielkarten, um sie gegen eine neue zu tauschen.';
      default:
        return '';
    }
  })();

  const opponents = gameState.players.filter((p) => p.id !== currentPlayer.id);
  const isSelectingOpponent =
    isHumanTurn && (gameState.turnStep === 'ACTION_BESUCH' || gameState.turnStep === 'ACTION_EINLADUNG');

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0c1721] text-[#f2ede2]">
      {/* Compact Single-Row Top Bar (3-zone contract) */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-6 border-b border-[#223445] bg-[#0e1b26] px-4 sm:px-5">
        <button
          type="button"
          onClick={handleBackToMenu}
          className="text-lg font-semibold tracking-tight text-[#faf6ed] hover:text-[#e0a82e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Weltreise
        </button>

        {/* Center quiet metadata — zero pills */}
        <div className="hidden md:flex items-center gap-2.5 text-xs text-[#a9bccb] tabular-nums whitespace-nowrap">
          <span>Runde {gameState.roundNumber}</span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1.5 font-medium text-[#faf6ed]">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: currentPlayer.colorHex }}
            />
            {currentPlayer.name}
          </span>
          <span aria-hidden="true">·</span>
          <span>Standort: {CITY_BY_ID[currentPlayer.currentCityId].name}</span>
        </div>

        {/* Right utility controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLocalTargetHints((v) => !v)}
            title={localTargetHints ? 'Zielmarkierungen ausblenden' : 'Zielmarkierungen einblenden'}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#c6d4e0] hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {localTargetHints ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Ziele</span>
          </button>
          <button
            type="button"
            onClick={() => setShowLogDrawer(true)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#c6d4e0] hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <ScrollText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Logbuch</span>
          </button>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#c6d4e0] hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Regeln</span>
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Ton einschalten' : 'Ton ausschalten'}
            className="rounded-lg p-1.5 text-[#c6d4e0] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleBackToMenu}
            aria-label="Zurück zum Menü"
            title="Menü"
            className="rounded-lg p-1.5 text-[#c6d4e0] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <Home className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace: World Map + Right Control Deck */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Dominant Interactive World Board */}
        <div className="relative min-h-[340px] flex-1 p-2.5 sm:p-3.5">
          <WorldBoard
            players={gameState.players}
            currentPlayer={currentPlayer}
            reachableMoves={isHumanTurn ? reachableMoves : []}
            isFlightMode={gameState.turnStep === 'FLIGHT_SELECT'}
            isActionBesuchMode={isHumanTurn && gameState.turnStep === 'ACTION_BESUCH'}
            isActionEinladungMode={isHumanTurn && gameState.turnStep === 'ACTION_EINLADUNG'}
            showTargetHints={!currentPlayer.isBot && localTargetHints}
            focusedCityId={focusedCityId}
            onSelectDestination={(move) => {
              if (!isHumanTurn) return;
              executeMove(move, gameState.turnStep === 'FLIGHT_SELECT');
            }}
            onSelectPlayerTarget={(pid) => {
              if (!isHumanTurn) return;
              handleSelectPlayerTarget(pid);
            }}
            onCityInspect={(city) => {
              setDiscoveredEvent(null);
              setInspectedCity(city);
            }}
          />

          {/* Subtle Transient Notification Banner */}
          {statusBanner && (
            <div className="pointer-events-none absolute left-1/2 top-6 z-30 -translate-x-1/2 rounded-lg border border-[#e0a82e]/60 bg-[#101e2b]/95 px-4 py-2 text-xs font-medium text-[#ffe39c] shadow-xl backdrop-blur-sm">
              {statusBanner}
            </div>
          )}
        </div>

        {/* Sleek Right Atlas Deck */}
        <aside className="flex w-full shrink-0 flex-col border-t border-[#223445] bg-[#101e2b] lg:w-[356px] lg:border-l lg:border-t-0">
          {/* Active Turn & Dice Zone */}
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
                value={gameState.diceValue}
                rolling={rolling}
                onClick={isHumanTurn && gameState.turnStep === 'CHOOSE_ACTION' ? handleRollDice : undefined}
                disabled={!isHumanTurn || gameState.turnStep !== 'CHOOSE_ACTION' || rolling}
              />
            </div>

            {/* Opponent quick picker for Besuch / Einladung */}
            {isSelectingOpponent && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#213344] pt-3">
                {opponents.map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => handleSelectPlayerTarget(op.id)}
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
                  onClick={() => setGameState((prev) => (prev ? { ...prev, turnStep: 'CHOOSE_ACTION' } : prev))}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-[#9fb2c2] hover:text-white cursor-pointer"
                >
                  Abbrechen
                </button>
              </div>
            )}

            {/* Primary Turn Action Buttons */}
            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                disabled={!isHumanTurn || gameState.turnStep !== 'CHOOSE_ACTION' || rolling}
                onClick={handleRollDice}
                className="flex-1 rounded-lg bg-[#e0a82e] px-4 py-2 text-sm font-semibold text-[#111820] transition-colors hover:bg-[#eab847] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                {rolling ? 'Würfelt …' : 'Würfeln'}
              </button>

              <button
                type="button"
                disabled={
                  !isHumanTurn ||
                  (gameState.turnStep !== 'FLIGHT_SELECT' && !canFly)
                }
                onClick={handleToggleFlight}
                title={
                  atAirport
                    ? `${currentPlayer.flightTickets} Flugticket(s) verfügbar`
                    : 'Nur an Flughäfen nutzbar'
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 ${
                  gameState.turnStep === 'FLIGHT_SELECT'
                    ? 'border-[#f5c249] bg-[#e0a82e]/25 text-[#ffe190]'
                    : 'border-[#334b61] bg-[#162635] text-[#f0d07a] hover:border-[#e0a82e]'
                }`}
              >
                <Plane className="h-3.5 w-3.5" />
                <span className="tabular-nums">{currentPlayer.flightTickets}</span>
              </button>
            </div>

            {/* Action Cards Strip */}
            {!currentPlayer.isBot && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {(['besuch', 'einladung', 'kartentausch'] as ActionCardType[]).map((cardType) => {
                  const count = actionCounts[cardType];
                  const meta = ACTION_CARD_META[cardType];
                  const isActive =
                    (cardType === 'besuch' && gameState.turnStep === 'ACTION_BESUCH') ||
                    (cardType === 'einladung' && gameState.turnStep === 'ACTION_EINLADUNG') ||
                    (cardType === 'kartentausch' && gameState.turnStep === 'ACTION_TAUSCH');
                  const disabled =
                    !isHumanTurn ||
                    count === 0 ||
                    (cardType === 'kartentausch' && currentPlayer.targetCityIds.length === 0) ||
                    (gameState.turnStep !== 'CHOOSE_ACTION' && !isActive);

                  return (
                    <button
                      key={cardType}
                      type="button"
                      disabled={disabled}
                      onClick={() => handlePlayActionCard(cardType)}
                      title={meta.fullDesc}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-35 ${
                        isActive
                          ? 'border-[#e0a82e] bg-[#e0a82e]/20 text-[#ffe190]'
                          : 'border-[#2b3f52] bg-[#142331] text-[#d5e0e9] hover:border-[#52708a]'
                      }`}
                    >
                      <Compass className="h-3 w-3 shrink-0" />
                      {meta.title}
                      <span className="font-mono text-[10px] text-[#9eb1c0] tabular-nums">
                        ×{count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Segmented Tabs: Reiseziele vs Rangliste */}
          <div className="shrink-0 px-4 pt-3">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0b1620] p-1 border border-[#223445]">
              <button
                type="button"
                onClick={() => setSidebarTab('hand')}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  sidebarTab === 'hand'
                    ? 'bg-[#223547] text-white'
                    : 'text-[#8ea3b5] hover:text-white'
                }`}
              >
                Reiseziele ({currentPlayer.targetCityIds.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('standings')}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  sidebarTab === 'standings'
                    ? 'bg-[#223547] text-white'
                    : 'text-[#8ea3b5] hover:text-white'
                }`}
              >
                Mitspieler ({gameState.players.length})
              </button>
            </div>
          </div>

          {/* Scrollable Card Hand / Standings */}
          <div className="atlas-scroll flex-1 overflow-y-auto px-4 py-3">
            {sidebarTab === 'hand' ? (
              currentPlayer.isBot ? (
                <div className="rounded-xl border border-[#243647] bg-[#13212f] p-4 text-xs leading-relaxed text-[#9eb1c0]">
                  Die Zielkarten von <strong className="text-[#f2ede2]">{currentPlayer.name}</strong>{' '}
                  bleiben geheim. Bereits besuchte Ziele:{' '}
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
                  {/* Home / Finish Card */}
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
                      onFocusMap={(cid) => setFocusedCityId(cid)}
                    />
                  </div>

                  {/* Remaining secret target cities */}
                  {currentPlayer.targetCityIds.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[#9eb1c0]">
                        {gameState.turnStep === 'ACTION_TAUSCH'
                          ? 'Wähle eine Karte zum Tauschen'
                          : 'Offene Pflichtreiseziele'}
                      </div>
                      {currentPlayer.targetCityIds.map((cid) => (
                        <CityCard
                          key={cid}
                          compact
                          city={CITY_BY_ID[cid]}
                          distance={distanceFromCurrent[cid]}
                          isSwapSelectable={gameState.turnStep === 'ACTION_TAUSCH'}
                          onFocusMap={(id) => setFocusedCityId(id)}
                          onSelectSwap={handleSwapCityCard}
                        />
                      ))}
                    </div>
                  )}

                  {/* Already visited cities */}
                  {currentPlayer.visitedCityIds.length > 0 && (
                    <div className="pt-2 space-y-1.5">
                      <div className="text-[11px] font-medium text-[#6fcf97]">
                        Bereits besucht ({currentPlayer.visitedCityIds.length})
                      </div>
                      {currentPlayer.visitedCityIds.map((cid) => (
                        <CityCard
                          key={`vis_${cid}`}
                          compact
                          city={CITY_BY_ID[cid]}
                          isVisited
                          onFocusMap={(id) => {
                            setDiscoveredEvent(null);
                            setInspectedCity(CITY_BY_ID[id]);
                          }}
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
                        isTurn
                          ? 'border-[#e0a82e]/65 bg-[#1b2b39]'
                          : 'border-[#223547] bg-[#132230]'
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
                            {p.visitedCityIds.length}/{p.visitedCityIds.length + p.targetCityIds.length}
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
      </div>

      {/* Logbook Drawer */}
      {showLogDrawer && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-[2px]"
          onClick={() => setShowLogDrawer(false)}
        >
          <div
            className="flex h-full w-full max-w-sm flex-col border-l border-[#2d4256] bg-[#101e2b] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#223445] px-5 py-4">
              <h3
                className="text-lg font-semibold text-[#faf6ed]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Reiseprotokoll
              </h3>
              <button
                type="button"
                onClick={() => setShowLogDrawer(false)}
                aria-label="Schließen"
                className="rounded-lg p-1.5 text-[#9eb1c0] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="atlas-scroll flex-1 overflow-y-auto px-5 py-3 space-y-2.5">
              {gameState.logs.map((entry) => (
                <div
                  key={entry.id}
                  className="border-b border-[#1c2c3b] pb-2.5 text-xs leading-relaxed"
                >
                  <div className="flex items-center justify-between gap-2 text-[#9eb1c0]">
                    <span className="flex items-center gap-1.5 font-semibold text-[#f2ede2]">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ backgroundColor: entry.playerColor }}
                      />
                      {entry.playerName}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums">Runde {entry.turn}</span>
                  </div>
                  <p className="mt-0.5 text-[#c8d5e0]">{entry.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {/* City Postcard / Discovery Modal */}
      {inspectedCity && (
        <CityInspectModal
          city={inspectedCity}
          event={discoveredEvent}
          onClose={() => {
            const shouldHandoff = pendingHandoffRef.current;
            pendingHandoffRef.current = false;
            setInspectedCity(null);
            setDiscoveredEvent(null);
            if (shouldHandoff) {
              setPhase('HANDOFF');
            }
          }}
        />
      )}

      {/* Pass-and-Play Privacy Curtain */}
      {phase === 'HANDOFF' && (
        <HandoffOverlay
          nextPlayer={currentPlayer}
          onReveal={() => {
            soundEngine.cardFlip();
            setPhase('PLAYING');
          }}
        />
      )}

      {/* Game Over Victory Modal */}
      {phase === 'GAME_OVER' && (
        <GameOverModal
          standings={standings}
          rounds={gameState.roundNumber}
          onPlayAgain={handlePlayAgain}
          onBackToMenu={handleBackToMenu}
        />
      )}
    </div>
  );
}

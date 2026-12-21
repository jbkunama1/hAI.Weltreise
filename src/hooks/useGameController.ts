import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionCardType,
  CITY_BY_ID,
  City,
  DiscoveredCityEvent,
  GameAction,
  GameConfig,
  GameEvent,
  GamePhase,
  GameState,
  MoveOption,
  Rng,
  TurnStep,
  applyAction,
  calculateScoreBreakdown,
  chooseBotAction,
  computeDistanceMap,
  computeFlightOptions,
  computeReachableMoves,
  createInitialState,
  defaultRng,
} from '../../shared/engine';
import {
  CityTriviaItem,
  TriviaAnswerOption,
  pickLocalCityTrivia,
} from '../../shared/triviaData';
import { I18N, translateErrorToast } from '../i18n';
import { soundEngine, useSoundMute } from '../utils/audio';
import { TutorialStepId, createProbeSession } from '../utils/probeGame';
import {
  clearGameFromStorage,
  loadGameFromStorage,
  saveGameToStorage,
} from '../utils/storage';

export interface LocalTriviaState {
  question: CityTriviaItem;
  playerId: string;
  playerName: string;
  selectedOption: TriviaAnswerOption | null;
  isCorrect: boolean;
}

export function useGameController() {
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<GameState | null>(() => loadGameFromStorage());
  const [rolling, setRolling] = useState(false);
  const [muted, toggleMute] = useSoundMute();
  const [showRules, setShowRules] = useState(false);
  const [showLogDrawer, setShowLogDrawer] = useState(false);
  const [inspectedCity, setInspectedCity] = useState<City | null>(null);
  const [discoveredEvent, setDiscoveredEvent] = useState<DiscoveredCityEvent | null>(null);
  const [activeTrivia, setActiveTrivia] = useState<LocalTriviaState | null>(null);
  const [focusedCityId, setFocusedCityId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'hand' | 'standings'>('hand');
  const [localTargetHints, setLocalTargetHints] = useState(true);

  const [isProbeMode, setIsProbeMode] = useState(false);
  const [tutorialStep, setTutorialStep] = useState<TutorialStepId>('DONE');

  const botTimerRef = useRef<number | null>(null);
  const rollTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const pendingHandoffRef = useRef(false);
  const activeRngRef = useRef<Rng>(defaultRng);
  const askedTriviaKeysRef = useRef<Set<string>>(new Set());

  const clearTimers = useCallback(() => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (rollTimerRef.current !== null) {
      window.clearTimeout(rollTimerRef.current);
      rollTimerRef.current = null;
    }
  }, []);

  const showTransientBanner = useCallback((msg: string) => {
    setStatusBanner(msg);
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setStatusBanner(null), 3400);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    };
  }, [clearTimers]);

  // Persist active game state cleanly in localStorage (niemals im Probespiel)
  useEffect(() => {
    if (!isProbeMode && gameState && phase !== 'TITLE_MENU') {
      saveGameToStorage(gameState);
      setSavedSnapshot(gameState);
    }
  }, [gameState, isProbeMode, phase]);

  // Mute state is globally synced & persisted via useSoundMute() in audio.ts

  const currentPlayer = gameState ? gameState.players[gameState.currentPlayerIndex] : null;
  const isHumanTurn = Boolean(currentPlayer && !currentPlayer.isBot && phase === 'PLAYING');

  const advanceTutorial = useCallback(() => {
    setTutorialStep((prev) => {
      if (prev === 1) return 2;
      if (prev === 2) return 3;
      if (prev === 3) return 4;
      if (prev === 4) return 5;
      if (prev === 5) return 6;
      if (prev === 6) return 'SUMMARY';
      return 'DONE';
    });
  }, []);

  const skipTutorial = useCallback(() => {
    setTutorialStep('DONE');
  }, []);

  const finishTutorialSummary = useCallback(() => {
    setTutorialStep('DONE');
  }, []);

  // Reagiere auf Events der reinen Engine (Sound, Modale, Banner, Handoff, Game Over, Probespiel-Tutorial)
  const processEngineEvents = useCallback(
    (prevState: GameState, nextState: GameState, events: GameEvent[]) => {
      const actingPlayer = prevState.players[prevState.currentPlayerIndex];
      const nextPlayer = nextState.players[nextState.currentPlayerIndex];
      const humanCount = nextState.players.filter((p) => !p.isBot).length;

      let visitedCityId: string | null = null;
      let returnedHome = false;
      let gameOver = false;
      let turnEnded = false;
      let remainingTargets = 0;
      let humanRolledWithMoves = false;
      let humanMoved = false;
      let humanUsedSpecial = false;

      for (const ev of events) {
        switch (ev.type) {
          case 'ACTION_REJECTED':
            soundEngine.errorToast();
            showTransientBanner(translateErrorToast(ev.reason));
            break;
          case 'ROLLED':
            if (actingPlayer.isBot) {
              soundEngine.diceRoll();
            }
            if (!ev.hasMoves) {
              showTransientBanner(`${actingPlayer.name} kann mit einer ${ev.value} nicht ziehen.`);
            } else if (!actingPlayer.isBot) {
              humanRolledWithMoves = true;
            }
            break;
          case 'MOVED':
            if (!actingPlayer.isBot) {
              humanMoved = true;
              if (ev.viaFlight) humanUsedSpecial = true;
            }
            if (ev.viaFlight) {
              soundEngine.flightTakeoff();
            } else if (ev.steps > 0) {
              soundEngine.pawnStep();
            }
            break;
          case 'ACTION_PLAYED':
            if (ev.card === 'zielwechsel') {
              soundEngine.cardDraw();
            } else {
              soundEngine.actionCard();
            }
            if (!actingPlayer.isBot) {
              humanUsedSpecial = true;
            }
            if (ev.card === 'einladung' && ev.targetPlayerId) {
              const target = prevState.players.find((p) => p.id === ev.targetPlayerId);
              if (target) {
                showTransientBanner(
                  `${target.name} wurde nach ${CITY_BY_ID[actingPlayer.currentCityId].name} eingeladen!`
                );
              }
            } else if (ev.card === 'zielwechsel' && ev.newCityId && !actingPlayer.isBot) {
              showTransientBanner(`Neues Reiseziel gezogen: ${CITY_BY_ID[ev.newCityId].name}!`);
            } else if (ev.card === 'blitzbesuch' && ev.targetPlayerId) {
              const target = prevState.players.find((p) => p.id === ev.targetPlayerId);
              if (target && !actingPlayer.isBot) {
                showTransientBanner(`Blitzbesuch bei ${target.name} ausgeführt!`);
              }
            }
            break;
          case 'CITY_VISITED':
            soundEngine.cityDiscovered();
            visitedCityId = ev.cityId;
            remainingTargets = ev.remainingTargets;
            break;
          case 'HOME_RETURNED':
            returnedHome = true;
            break;
          case 'TURN_ENDED':
            turnEnded = true;
            break;
          case 'GAME_OVER':
            gameOver = true;
            soundEngine.victory();
            break;
        }
      }

      if (isProbeMode) {
        setTutorialStep((prev) => {
          if (prev === 1 && humanRolledWithMoves) return 3;
          if (prev === 2 && humanRolledWithMoves) return 3;
          if (prev === 3 && (humanMoved || visitedCityId)) return 4;
          if (prev === 4 && !nextPlayer.isBot && turnEnded) return 5;
          if (prev === 5 && humanUsedSpecial) return 6;
          return prev;
        });
      }

      if (!actingPlayer.isBot && (visitedCityId || returnedHome)) {
        if (returnedHome && !gameOver) {
          soundEngine.homeReturned();
        }
        const displayCityId = visitedCityId ?? actingPlayer.homeCityId;
        setDiscoveredEvent({
          playerId: actingPlayer.id,
          playerName: actingPlayer.name,
          playerColor: actingPlayer.colorHex,
          city: CITY_BY_ID[displayCityId],
          isHomeReturn: returnedHome,
          remainingTargets,
        });
        if (visitedCityId && !returnedHome) {
          const trivia = pickLocalCityTrivia(
            visitedCityId,
            askedTriviaKeysRef.current,
            activeRngRef.current
          );
          if (trivia) {
            askedTriviaKeysRef.current.add(`${trivia.city_id}::${trivia.frage}`);
            setActiveTrivia({
              question: trivia,
              playerId: actingPlayer.id,
              playerName: actingPlayer.name,
              selectedOption: null,
              isCorrect: false,
            });
          } else {
            setActiveTrivia(null);
          }
        } else {
          setActiveTrivia(null);
        }
        setInspectedCity(CITY_BY_ID[displayCityId]);
      } else if (visitedCityId) {
        showTransientBanner(`${actingPlayer.name} erreicht ${CITY_BY_ID[visitedCityId].name}!`);
      }

      if (gameOver) {
        setTutorialStep('DONE');
        setPhase('GAME_OVER');
        return;
      }

      const shouldCurtain =
        turnEnded && nextState.config.passAndPlayCurtain && humanCount >= 2 && !nextPlayer.isBot;

      if (shouldCurtain) {
        if (!actingPlayer.isBot && visitedCityId) {
          pendingHandoffRef.current = true;
        } else {
          setPhase('HANDOFF');
        }
      }
    },
    [isProbeMode, showTransientBanner]
  );

  // Zentrale Dispatch-Funktion auf die reine Engine
  const dispatchAction = useCallback(
    (action: GameAction) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const { state: next, events } = applyAction(prev, action, activeRngRef.current);
        window.setTimeout(() => {
          processEngineEvents(prev, next, events);
        }, 0);
        return next;
      });
    },
    [processEngineEvents]
  );

  const reachableMoves = useMemo<MoveOption[]>(() => {
    if (!gameState || !currentPlayer) return [];
    if (gameState.turnStep === 'MOVING' && gameState.diceValue !== null) {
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

  const distanceFromCurrent = useMemo(() => {
    if (!currentPlayer) return {};
    return computeDistanceMap(currentPlayer.currentCityId, false);
  }, [currentPlayer]);

  const standings = useMemo(() => {
    if (!gameState) return [];
    return calculateScoreBreakdown(gameState.players, gameState.finisherId);
  }, [gameState]);

  const handleStartGame = useCallback(
    (config: GameConfig) => {
      clearTimers();
      pendingHandoffRef.current = false;
      activeRngRef.current = defaultRng;
      askedTriviaKeysRef.current.clear();
      setIsProbeMode(false);
      setTutorialStep('DONE');
      const fresh = createInitialState(config, defaultRng);
      setGameState(fresh);
      setRolling(false);
      setLocalTargetHints(config.showTargetHints);
      setDiscoveredEvent(null);
      setActiveTrivia(null);
      setInspectedCity(null);
      setFocusedCityId(null);
      setSidebarTab('hand');
      setPhase('PLAYING');
      soundEngine.cardDraw();
    },
    [clearTimers]
  );

  const handleStartProbe = useCallback(() => {
    clearTimers();
    pendingHandoffRef.current = false;
    const { initialState, rng, firstTargetCityId } = createProbeSession();
    activeRngRef.current = rng;
    askedTriviaKeysRef.current.clear();
    setIsProbeMode(true);
    setTutorialStep(1);
    setGameState(initialState);
    setRolling(false);
    setLocalTargetHints(true);
    setDiscoveredEvent(null);
    setActiveTrivia(null);
    setInspectedCity(null);
    setFocusedCityId(firstTargetCityId);
    setSidebarTab('hand');
    setPhase('PLAYING');
    soundEngine.cardDraw();
  }, [clearTimers]);

  const handleResumeGame = useCallback(() => {
    clearTimers();
    const loaded = loadGameFromStorage();
    if (!loaded) return;
    activeRngRef.current = defaultRng;
    askedTriviaKeysRef.current.clear();
    setIsProbeMode(false);
    setTutorialStep('DONE');
    setGameState(loaded);
    setRolling(false);
    setActiveTrivia(null);
    setLocalTargetHints(loaded.config.showTargetHints);
    setPhase(loaded.winnerId ? 'GAME_OVER' : 'PLAYING');
    soundEngine.cardFlip();
  }, [clearTimers]);

  const handleRollDice = useCallback(() => {
    if (!gameState || !currentPlayer || gameState.turnStep !== 'CHOOSE_ACTION' || rolling) return;

    setRolling(true);
    soundEngine.diceRoll();

    if (rollTimerRef.current !== null) {
      window.clearTimeout(rollTimerRef.current);
    }
    rollTimerRef.current = window.setTimeout(() => {
      rollTimerRef.current = null;
      setRolling(false);
      dispatchAction({ type: 'ROLL' });
    }, 380);
  }, [currentPlayer, dispatchAction, gameState, rolling]);

  const handleSelectDestination = useCallback(
    (move: MoveOption) => {
      if (!gameState || !isHumanTurn) return;
      if (gameState.turnStep === 'FLIGHT_SELECT') {
        dispatchAction({ type: 'FLY', cityId: move.cityId });
      } else if (gameState.turnStep === 'MOVING') {
        dispatchAction({ type: 'MOVE', path: move.path });
      }
    },
    [dispatchAction, gameState, isHumanTurn]
  );

  const handleSelfCityTap = useCallback(() => {
    showTransientBanner(I18N.errors.backtracking);
  }, [showTransientBanner]);

  const handleToggleFlight = useCallback(() => {
    if (!gameState || !currentPlayer || currentPlayer.isBot) return;
    if (gameState.turnStep === 'FLIGHT_SELECT') {
      setGameState((prev) => (prev ? { ...prev, turnStep: 'CHOOSE_ACTION' } : prev));
      return;
    }
    if (gameState.turnStep !== 'CHOOSE_ACTION') return;
    if (currentPlayer.flightTickets <= 0) {
      showTransientBanner(I18N.errors.noTickets);
      return;
    }
    if (computeFlightOptions(currentPlayer.currentCityId).length === 0) {
      showTransientBanner(I18N.errors.noAirport);
      return;
    }
    soundEngine.cardFlip();
    setGameState((prev) => (prev ? { ...prev, turnStep: 'FLIGHT_SELECT' } : prev));
  }, [currentPlayer, gameState, showTransientBanner]);

  const handlePlayActionCard = useCallback(
    (card: ActionCardType) => {
      if (!gameState || !currentPlayer || currentPlayer.isBot) return;
      const selectableSteps: TurnStep[] = [
        'CHOOSE_ACTION',
        'ACTION_BLITZBESUCH',
        'ACTION_EINLADUNG',
        'ACTION_ZIELWECHSEL',
      ];
      if (!selectableSteps.includes(gameState.turnStep)) return;

      const stepByCard: Record<ActionCardType, TurnStep> = {
        blitzbesuch: 'ACTION_BLITZBESUCH',
        einladung: 'ACTION_EINLADUNG',
        zielwechsel: 'ACTION_ZIELWECHSEL',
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

  const handleSelectPlayerTarget = useCallback(
    (targetPlayerId: string) => {
      if (!gameState || !isHumanTurn) return;
      if (gameState.turnStep === 'ACTION_BLITZBESUCH') {
        dispatchAction({ type: 'PLAY_BLITZBESUCH', targetPlayerId });
      } else if (gameState.turnStep === 'ACTION_EINLADUNG') {
        dispatchAction({ type: 'PLAY_EINLADUNG', targetPlayerId });
      }
    },
    [dispatchAction, gameState, isHumanTurn]
  );

  const handleSwapCityCard = useCallback(
    (cityId: string) => {
      if (!gameState || !isHumanTurn || gameState.turnStep !== 'ACTION_ZIELWECHSEL') return;
      dispatchAction({ type: 'PLAY_ZIELWECHSEL', cityId });
    },
    [dispatchAction, gameState, isHumanTurn]
  );

  const handleCancelSubMode = useCallback(() => {
    setGameState((prev) => (prev ? { ...prev, turnStep: 'CHOOSE_ACTION' } : prev));
  }, []);

  const handleInspectCity = useCallback((city: City) => {
    soundEngine.cardFlip();
    setDiscoveredEvent(null);
    setActiveTrivia(null);
    setInspectedCity(city);
  }, []);

  const handleAnswerLocalTrivia = useCallback(
    (option: TriviaAnswerOption) => {
      if (!activeTrivia || activeTrivia.selectedOption !== null) return;
      const isCorrect = option === activeTrivia.question.richtig;
      setActiveTrivia({
        ...activeTrivia,
        selectedOption: option,
        isCorrect,
      });

      const cityName = CITY_BY_ID[activeTrivia.question.city_id]?.name ?? activeTrivia.question.city_id;
      if (isCorrect) {
        soundEngine.quizCorrect();
      } else {
        soundEngine.quizWrong();
      }
      setGameState((prev) => {
        if (!prev) return prev;
        const player = prev.players.find((p) => p.id === activeTrivia.playerId);
        if (!player) return prev;
        const seq = prev.eventSeq + 1;
        return {
          ...prev,
          players: prev.players.map((p) =>
            p.id === activeTrivia.playerId && isCorrect
              ? { ...p, quizBonus: (p.quizBonus ?? 0) + 1 }
              : p
          ),
          logs: [
            {
              id: `log_${seq}`,
              turn: prev.roundNumber,
              playerName: player.name,
              playerColor: player.colorHex,
              kind: 'system' as const,
              text: isCorrect
                ? `beantwortet die Stadt-Trivia zu ${cityName} richtig (+1 Bonuspunkt)!`
                : `liegt bei der Stadt-Trivia zu ${cityName} daneben (kein Abzug).`,
            },
            ...prev.logs,
          ].slice(0, 60),
          eventSeq: seq,
        };
      });
    },
    [activeTrivia]
  );

  const handleCloseInspectModal = useCallback(() => {
    const shouldHandoff = pendingHandoffRef.current;
    pendingHandoffRef.current = false;
    setInspectedCity(null);
    setDiscoveredEvent(null);
    setActiveTrivia(null);
    if (isProbeMode) {
      setTutorialStep((prev) => (prev === 4 ? 5 : prev));
    }
    if (shouldHandoff) {
      setPhase('HANDOFF');
    }
  }, [isProbeMode]);

  const handleRevealHandoff = useCallback(() => {
    soundEngine.cardFlip();
    setPhase('PLAYING');
  }, []);

  const handleBackToMenu = useCallback(() => {
    clearTimers();
    pendingHandoffRef.current = false;
    setRolling(false);
    setIsProbeMode(false);
    setTutorialStep('DONE');
    setPhase('TITLE_MENU');
    setDiscoveredEvent(null);
    setActiveTrivia(null);
    setInspectedCity(null);
  }, [clearTimers]);

  const handlePlayAgain = useCallback(() => {
    if (isProbeMode) {
      handleStartProbe();
      return;
    }
    if (!gameState) return;
    clearGameFromStorage();
    handleStartGame(gameState.config);
  }, [gameState, handleStartGame, handleStartProbe, isProbeMode]);

  // Automatischer KI-Zug-Scheduler über reine chooseBotAction-Funktion
  useEffect(() => {
    if (phase !== 'PLAYING' || !gameState || !currentPlayer || !currentPlayer.isBot || rolling) {
      return;
    }
    if (gameState.winnerId !== null) return;

    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }

    const delayMs = gameState.turnStep === 'MOVING' ? 720 : 620;
    botTimerRef.current = window.setTimeout(() => {
      botTimerRef.current = null;
      const botAction = chooseBotAction(gameState, currentPlayer.id, activeRngRef.current);
      if (botAction.type === 'ROLL') {
        handleRollDice();
      } else {
        dispatchAction(botAction);
      }
    }, delayMs);

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [currentPlayer, dispatchAction, gameState, handleRollDice, phase, rolling]);

  // Tastenkürzel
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
            gameState.turnStep === 'ACTION_BLITZBESUCH' ||
            gameState.turnStep === 'ACTION_EINLADUNG' ||
            gameState.turnStep === 'ACTION_ZIELWECHSEL')
        ) {
          handleCancelSubMode();
        }
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (
        (e.key === ' ' || e.key === 'Enter') &&
        phase === 'PLAYING' &&
        isHumanTurn &&
        gameState?.turnStep === 'CHOOSE_ACTION' &&
        !inspectedCity &&
        !showRules
      ) {
        e.preventDefault();
        handleRollDice();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameState,
    handleCancelSubMode,
    handleRollDice,
    inspectedCity,
    isHumanTurn,
    phase,
    showRules,
    toggleMute,
  ]);

  return {
    phase,
    gameState,
    savedSnapshot,
    currentPlayer,
    isHumanTurn,
    isProbeMode,
    tutorialStep,
    rolling,
    muted,
    showRules,
    setShowRules,
    showLogDrawer,
    setShowLogDrawer,
    inspectedCity,
    discoveredEvent,
    activeTrivia,
    focusedCityId,
    setFocusedCityId,
    statusBanner,
    sidebarTab,
    setSidebarTab,
    localTargetHints,
    setLocalTargetHints,
    reachableMoves,
    distanceFromCurrent,
    standings,
    toggleMute,
    handleStartGame,
    handleStartProbe,
    handleResumeGame,
    handleRollDice,
    handleSelectDestination,
    handleSelfCityTap,
    handleToggleFlight,
    handlePlayActionCard,
    handleSelectPlayerTarget,
    handleSwapCityCard,
    handleCancelSubMode,
    handleInspectCity,
    handleAnswerLocalTrivia,
    handleCloseInspectModal,
    handleRevealHandoff,
    handleBackToMenu,
    handlePlayAgain,
    advanceTutorial,
    skipTutorial,
    finishTutorialSummary,
  };
}

import { INITIAL_FLIGHT_TICKET_POOL, MAX_LOGS } from './constants';
import {
  computeFlightOptions,
  computeReachableMoves,
  findVisitedAlongPath,
  validateMovePath,
} from './pathfinding';
import { defaultRng, randomInt, shuffleWithRng } from './rng';
import { calculateScoreBreakdown } from './scoring';
import {
  ActionCardType,
  ApplyActionResult,
  GameAction,
  GameConfig,
  GameEvent,
  GameState,
  LogEntry,
  Player,
  PrivateGameState,
  PublicGameState,
  PublicPlayerState,
  Region,
  Rng,
} from './types';
import { CITY_BY_ID, PLAYER_COLORS, REGION_CITY_IDS } from './worldData';

const REGIONS: Region[] = ['red', 'green', 'orange'];

const REGION_LABEL: Record<Region, string> = {
  red: 'Rot',
  green: 'Grün',
  orange: 'Orange',
};

export function createActionDeck(rng: Rng = defaultRng): ActionCardType[] {
  return shuffleWithRng(
    [
      'blitzbesuch',
      'blitzbesuch',
      'blitzbesuch',
      'blitzbesuch',
      'blitzbesuch',
      'blitzbesuch',
      'einladung',
      'einladung',
      'einladung',
      'einladung',
      'einladung',
      'einladung',
      'zielwechsel',
      'zielwechsel',
      'zielwechsel',
      'zielwechsel',
      'zielwechsel',
      'zielwechsel',
    ],
    rng
  );
}

function appendLog(
  state: GameState,
  entry: Omit<LogEntry, 'id' | 'turn'>,
  seqRef: { value: number }
): LogEntry[] {
  seqRef.value += 1;
  const newEntry: LogEntry = {
    ...entry,
    id: `log_${seqRef.value}`,
    turn: state.roundNumber,
  };
  return [newEntry, ...state.logs].slice(0, MAX_LOGS);
}

function advanceTurn(state: GameState): { nextState: GameState; event: GameEvent } {
  const prevPlayer = state.players[state.currentPlayerIndex];
  const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
  const nextRound = nextIndex === 0 ? state.roundNumber + 1 : state.roundNumber;
  const nextPlayer = state.players[nextIndex];

  return {
    nextState: {
      ...state,
      currentPlayerIndex: nextIndex,
      roundNumber: nextRound,
      turnStep: 'CHOOSE_ACTION',
      diceValue: null,
    },
    event: {
      type: 'TURN_ENDED',
      previousPlayerId: prevPlayer.id,
      nextPlayerId: nextPlayer.id,
      roundNumber: nextRound,
    },
  };
}

function finalizeIfHomeReturned(
  workingState: GameState,
  activePlayer: Player,
  events: GameEvent[]
): GameState {
  events.push({
    type: 'HOME_RETURNED',
    playerId: activePlayer.id,
    cityId: activePlayer.homeCityId,
  });

  const standings = calculateScoreBreakdown(workingState.players, activePlayer.id);
  const winnerId = standings[0].player.id;

  events.push({
    type: 'GAME_OVER',
    winnerId,
    finisherId: activePlayer.id,
    standings,
  });

  const seqRef = { value: workingState.eventSeq };
  const logs = appendLog(
    workingState,
    {
      playerName: activePlayer.name,
      playerColor: activePlayer.colorHex,
      kind: 'win',
      text: `kehrt als Erster zum Heimatort ${CITY_BY_ID[activePlayer.homeCityId].name} zurück!`,
    },
    seqRef
  );

  return {
    ...workingState,
    winnerId,
    finisherId: activePlayer.id,
    turnStep: 'CHOOSE_ACTION',
    diceValue: null,
    logs,
    eventSeq: seqRef.value,
  };
}

/**
 * Erzeugt einen neuen, deterministischen Anfangszustand für eine Partie.
 */
export function createInitialState(config: GameConfig, rng: Rng = defaultRng): GameState {
  const deckByRegion: Record<Region, string[]> = {
    red: shuffleWithRng(REGION_CITY_IDS.red, rng),
    green: shuffleWithRng(REGION_CITY_IDS.green, rng),
    orange: shuffleWithRng(REGION_CITY_IDS.orange, rng),
  };

  let actionDeck = createActionDeck(rng);
  const drawAction = (): ActionCardType => {
    if (actionDeck.length === 0) actionDeck = createActionDeck(rng);
    return actionDeck.pop()!;
  };

  const players: Player[] = config.players.map((pCfg, idx) => {
    const color =
      PLAYER_COLORS.find((c) => c.id === pCfg.colorId) ??
      PLAYER_COLORS[idx % PLAYER_COLORS.length];
    const drawn: string[] = [];

    for (const region of REGIONS) {
      for (let i = 0; i < config.cardsPerRegion; i++) {
        const card = deckByRegion[region].pop();
        if (card) drawn.push(card);
      }
    }

    // Startregion rotierend wählen, damit die Heimatorte weltweit verteilt liegen
    const homeRegion = REGIONS[idx % 3];
    const homeCityIdx = drawn.findIndex((cid) => CITY_BY_ID[cid].region === homeRegion);
    const homeCityId = drawn.splice(homeCityIdx >= 0 ? homeCityIdx : 0, 1)[0];

    const actionCards: ActionCardType[] = [];
    for (let a = 0; a < config.startingActions; a++) {
      actionCards.push(drawAction());
    }

    return {
      id: `player_${idx + 1}`,
      name: pCfg.name.trim() || `Reisender ${idx + 1}`,
      colorId: color.id,
      colorHex: color.hex,
      colorGlyph: color.glyph,
      isBot: pCfg.isBot,
      botDifficulty: pCfg.botDifficulty,
      currentCityId: homeCityId,
      homeCityId,
      targetCityIds: drawn,
      visitedCityIds: [],
      flightTickets: config.startingTickets,
      actionCards,
      allTargetsCompleted: false,
      returnedHome: false,
      turnsTaken: 0,
      flightsUsed: 0,
      actionsUsed: 0,
      quizBonus: 0,
    };
  });

  const logs: LogEntry[] = [
    {
      id: 'log_1',
      turn: 1,
      playerName: 'Spielstart',
      playerColor: '#e0a82e',
      text: `Neue Partie gestartet: ${players.length} Reisende, je ${config.cardsPerRegion * 3 - 1} Pflichtziele + Rückkehr zum Startort.`,
      kind: 'system',
    },
  ];

  return {
    version: 1,
    config,
    players,
    currentPlayerIndex: 0,
    roundNumber: 1,
    turnStep: 'CHOOSE_ACTION',
    diceValue: null,
    deckByRegion,
    winnerId: null,
    finisherId: null,
    logs,
    actionDeck,
    flightTicketPool: INITIAL_FLIGHT_TICKET_POOL,
    eventSeq: 1,
  };
}

/**
 * Liefert alle aktuell legalen Aktionen für `playerId`.
 * Ist `playerId` nicht am Zug oder die Partie bereits beendet, wird ein leeres Array geliefert.
 */
export function getLegalActions(state: GameState, playerId: string): GameAction[] {
  if (state.winnerId !== null) return [];
  const active = state.players[state.currentPlayerIndex];
  if (!active || active.id !== playerId) return [];

  const actions: GameAction[] = [];

  if (state.turnStep === 'CHOOSE_ACTION') {
    actions.push({ type: 'ROLL' });

    if (active.flightTickets > 0) {
      const flightOpts = computeFlightOptions(active.currentCityId);
      for (const opt of flightOpts) {
        actions.push({ type: 'FLY', cityId: opt.cityId });
      }
    }

    const opponents = state.players.filter((p) => p.id !== active.id);
    if (active.actionCards.includes('blitzbesuch')) {
      for (const opp of opponents) {
        actions.push({ type: 'PLAY_BLITZBESUCH', targetPlayerId: opp.id });
      }
    }
    if (active.actionCards.includes('einladung')) {
      for (const opp of opponents) {
        actions.push({ type: 'PLAY_EINLADUNG', targetPlayerId: opp.id });
      }
    }
    if (active.actionCards.includes('zielwechsel')) {
      for (const tid of active.targetCityIds) {
        const region = CITY_BY_ID[tid].region;
        if (state.deckByRegion[region].length > 0) {
          actions.push({ type: 'PLAY_ZIELWECHSEL', cityId: tid });
        }
      }
    }
    return actions;
  }

  if (state.turnStep === 'MOVING' && state.diceValue !== null) {
    const occupied = new Set(
      state.players.filter((p) => p.id !== active.id).map((p) => p.currentCityId)
    );
    const moveOpts = computeReachableMoves(
      active.currentCityId,
      state.diceValue,
      active.targetCityIds,
      active.allTargetsCompleted,
      active.homeCityId,
      occupied
    );
    if (moveOpts.length === 0) {
      actions.push({ type: 'END_TURN' });
    } else {
      for (const opt of moveOpts) {
        actions.push({ type: 'MOVE', path: opt.path });
      }
    }
    return actions;
  }

  if (state.turnStep === 'FLIGHT_SELECT' && active.flightTickets > 0) {
    for (const opt of computeFlightOptions(active.currentCityId)) {
      actions.push({ type: 'FLY', cityId: opt.cityId });
    }
    return actions;
  }

  if (state.turnStep === 'ACTION_BLITZBESUCH' && active.actionCards.includes('blitzbesuch')) {
    for (const opp of state.players.filter((p) => p.id !== active.id)) {
      actions.push({ type: 'PLAY_BLITZBESUCH', targetPlayerId: opp.id });
    }
    return actions;
  }

  if (state.turnStep === 'ACTION_EINLADUNG' && active.actionCards.includes('einladung')) {
    for (const opp of state.players.filter((p) => p.id !== active.id)) {
      actions.push({ type: 'PLAY_EINLADUNG', targetPlayerId: opp.id });
    }
    return actions;
  }

  if (state.turnStep === 'ACTION_ZIELWECHSEL' && active.actionCards.includes('zielwechsel')) {
    for (const tid of active.targetCityIds) {
      if (state.deckByRegion[CITY_BY_ID[tid].region].length > 0) {
        actions.push({ type: 'PLAY_ZIELWECHSEL', cityId: tid });
      }
    }
    return actions;
  }

  return actions;
}

/**
 * Reine Zustandsübergangsfunktion für die gesamte Spiel-Engine.
 * Verändert `state` niemals direkt (immutable), nutzt ausschließlich das übergebene `rng`.
 */
export function applyAction(
  state: GameState,
  action: GameAction,
  rng: Rng = defaultRng
): ApplyActionResult {
  if (state.winnerId !== null) {
    return {
      state,
      events: [{ type: 'ACTION_REJECTED', reason: 'Die Partie ist bereits beendet.' }],
    };
  }

  const active = state.players[state.currentPlayerIndex];
  if (!active) {
    return {
      state,
      events: [{ type: 'ACTION_REJECTED', reason: 'Kein aktiver Spieler gefunden.' }],
    };
  }

  const events: GameEvent[] = [];
  const seqRef = { value: state.eventSeq };

  switch (action.type) {
    case 'ROLL': {
      if (state.turnStep !== 'CHOOSE_ACTION') {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Würfeln ist in dieser Zugphase nicht erlaubt.' }],
        };
      }

      const rolled = randomInt(rng, 1, 6);
      const occupied = new Set(
        state.players.filter((p) => p.id !== active.id).map((p) => p.currentCityId)
      );
      const opts = computeReachableMoves(
        active.currentCityId,
        rolled,
        active.targetCityIds,
        active.allTargetsCompleted,
        active.homeCityId,
        occupied
      );

      events.push({
        type: 'ROLLED',
        playerId: active.id,
        value: rolled,
        hasMoves: opts.length > 0,
      });

      const logs = appendLog(
        state,
        {
          playerName: active.name,
          playerColor: active.colorHex,
          kind: 'roll',
          text: `würfelt eine ${rolled}.`,
        },
        seqRef
      );

      if (opts.length === 0) {
        const updatedPlayers = state.players.map((p, idx) =>
          idx === state.currentPlayerIndex ? { ...p, turnsTaken: p.turnsTaken + 1 } : p
        );
        const { nextState, event } = advanceTurn({
          ...state,
          players: updatedPlayers,
          logs,
          eventSeq: seqRef.value,
        });
        events.push(event);
        return { state: nextState, events };
      }

      return {
        state: {
          ...state,
          diceValue: rolled,
          turnStep: 'MOVING',
          logs,
          eventSeq: seqRef.value,
        },
        events,
      };
    }

    case 'MOVE': {
      if (state.turnStep !== 'MOVING' || state.diceValue === null) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Bewegen ist erst nach dem Würfeln möglich.' }],
        };
      }

      const occupied = new Set(
        state.players.filter((p) => p.id !== active.id).map((p) => p.currentCityId)
      );
      const error = validateMovePath(
        action.path,
        active.currentCityId,
        state.diceValue,
        active.targetCityIds,
        active.allTargetsCompleted,
        active.homeCityId,
        occupied
      );
      if (error) {
        return { state, events: [{ type: 'ACTION_REJECTED', reason: error }] };
      }

      const destCityId = action.path[action.path.length - 1];
      const steps = action.path.length - 1;
      const { visitedNow, reachedHome } = findVisitedAlongPath(
        action.path,
        active.targetCityIds,
        active.homeCityId
      );

      const newTargets = active.targetCityIds.filter((id) => !visitedNow.includes(id));
      const newVisited = [...active.visitedCityIds, ...visitedNow];
      const allDone = newTargets.length === 0;
      const returnedHome = reachedHome || (allDone && destCityId === active.homeCityId);

      const updatedActive: Player = {
        ...active,
        currentCityId: destCityId,
        targetCityIds: newTargets,
        visitedCityIds: newVisited,
        allTargetsCompleted: allDone,
        returnedHome,
        turnsTaken: active.turnsTaken + 1,
      };

      const updatedPlayers = state.players.map((p, idx) =>
        idx === state.currentPlayerIndex ? updatedActive : p
      );

      events.push({
        type: 'MOVED',
        playerId: active.id,
        fromCityId: active.currentCityId,
        toCityId: destCityId,
        path: [...action.path],
        steps,
        viaFlight: false,
      });

      let logs = appendLog(
        state,
        {
          playerName: active.name,
          playerColor: active.colorHex,
          kind: 'move',
          text: `zieht nach ${CITY_BY_ID[destCityId].name} (${steps} ${steps === 1 ? 'Schritt' : 'Schritte'}).`,
        },
        seqRef
      );

      if (visitedNow.length > 0) {
        for (const cid of visitedNow) {
          events.push({
            type: 'CITY_VISITED',
            playerId: active.id,
            cityId: cid,
            remainingTargets: newTargets.length,
          });
        }
        const names = visitedNow.map((id) => CITY_BY_ID[id].name).join(', ');
        logs = appendLog(
          { ...state, logs },
          {
            playerName: active.name,
            playerColor: active.colorHex,
            kind: 'visit',
            text: `erreicht Pflichtziel: ${names}!`,
          },
          seqRef
        );
      }

      const workingState: GameState = {
        ...state,
        players: updatedPlayers,
        logs,
        eventSeq: seqRef.value,
      };

      if (returnedHome) {
        return {
          state: finalizeIfHomeReturned(workingState, updatedActive, events),
          events,
        };
      }

      const { nextState, event } = advanceTurn(workingState);
      events.push(event);
      return { state: nextState, events };
    }

    case 'FLY': {
      if (state.turnStep !== 'CHOOSE_ACTION' && state.turnStep !== 'FLIGHT_SELECT') {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Fliegen ist in dieser Zugphase nicht erlaubt.' }],
        };
      }
      if (active.flightTickets <= 0) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Keine Flugtickets mehr verfügbar.' }],
        };
      }
      const flightOpts = computeFlightOptions(active.currentCityId);
      const chosen = flightOpts.find((o) => o.cityId === action.cityId);
      if (!chosen) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Kein Direktflug zu dieser Stadt verfügbar.' }],
        };
      }

      const { visitedNow, reachedHome } = findVisitedAlongPath(
        chosen.path,
        active.targetCityIds,
        active.homeCityId
      );

      const newTargets = active.targetCityIds.filter((id) => !visitedNow.includes(id));
      const newVisited = [...active.visitedCityIds, ...visitedNow];
      const allDone = newTargets.length === 0;
      const returnedHome = reachedHome || (allDone && chosen.cityId === active.homeCityId);

      const updatedActive: Player = {
        ...active,
        currentCityId: chosen.cityId,
        targetCityIds: newTargets,
        visitedCityIds: newVisited,
        flightTickets: Math.max(0, active.flightTickets - 1),
        flightsUsed: active.flightsUsed + 1,
        allTargetsCompleted: allDone,
        returnedHome,
        turnsTaken: active.turnsTaken + 1,
      };

      const updatedPlayers = state.players.map((p, idx) =>
        idx === state.currentPlayerIndex ? updatedActive : p
      );

      events.push({
        type: 'MOVED',
        playerId: active.id,
        fromCityId: active.currentCityId,
        toCityId: chosen.cityId,
        path: [...chosen.path],
        steps: 1,
        viaFlight: true,
      });

      let logs = appendLog(
        state,
        {
          playerName: active.name,
          playerColor: active.colorHex,
          kind: 'flight',
          text: `fliegt mit Flugticket nach ${CITY_BY_ID[chosen.cityId].name}.`,
        },
        seqRef
      );

      if (visitedNow.length > 0) {
        for (const cid of visitedNow) {
          events.push({
            type: 'CITY_VISITED',
            playerId: active.id,
            cityId: cid,
            remainingTargets: newTargets.length,
          });
        }
        const names = visitedNow.map((id) => CITY_BY_ID[id].name).join(', ');
        logs = appendLog(
          { ...state, logs },
          {
            playerName: active.name,
            playerColor: active.colorHex,
            kind: 'visit',
            text: `erreicht Pflichtziel: ${names}!`,
          },
          seqRef
        );
      }

      const workingState: GameState = {
        ...state,
        players: updatedPlayers,
        logs,
        eventSeq: seqRef.value,
      };

      if (returnedHome) {
        return {
          state: finalizeIfHomeReturned(workingState, updatedActive, events),
          events,
        };
      }

      const { nextState, event } = advanceTurn(workingState);
      events.push(event);
      return { state: nextState, events };
    }

    case 'PLAY_BLITZBESUCH': {
      if (state.turnStep !== 'CHOOSE_ACTION' && state.turnStep !== 'ACTION_BLITZBESUCH') {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Blitzbesuch ist in dieser Zugphase nicht erlaubt.' }],
        };
      }
      const cardIdx = active.actionCards.indexOf('blitzbesuch');
      if (cardIdx === -1) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Keine Blitzbesuch-Karte auf der Hand.' }],
        };
      }
      const target = state.players.find((p) => p.id === action.targetPlayerId);
      if (!target || target.id === active.id) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Ungültiger Zielspieler.' }],
        };
      }

      const destCityId = target.currentCityId;
      const newHand = active.actionCards.filter((_, i) => i !== cardIdx);
      const { visitedNow, reachedHome } = findVisitedAlongPath(
        [active.currentCityId, destCityId],
        active.targetCityIds,
        active.homeCityId
      );
      const newTargets = active.targetCityIds.filter((id) => !visitedNow.includes(id));
      const newVisited = [...active.visitedCityIds, ...visitedNow];
      const allDone = newTargets.length === 0;
      const returnedHome = reachedHome || (allDone && destCityId === active.homeCityId);

      const updatedActive: Player = {
        ...active,
        currentCityId: destCityId,
        targetCityIds: newTargets,
        visitedCityIds: newVisited,
        allTargetsCompleted: allDone,
        returnedHome,
        actionCards: newHand,
        actionsUsed: active.actionsUsed + 1,
        turnsTaken: active.turnsTaken + 1,
      };

      const updatedPlayers = state.players.map((p, idx) =>
        idx === state.currentPlayerIndex ? updatedActive : p
      );

      events.push({
        type: 'ACTION_PLAYED',
        playerId: active.id,
        card: 'blitzbesuch',
        targetPlayerId: target.id,
      });
      events.push({
        type: 'MOVED',
        playerId: active.id,
        fromCityId: active.currentCityId,
        toCityId: destCityId,
        path: [active.currentCityId, destCityId],
        steps: 0,
        viaFlight: false,
      });

      let logs = appendLog(
        state,
        {
          playerName: active.name,
          playerColor: active.colorHex,
          kind: 'action',
          text: `spielt „Blitzbesuch“ und springt zu ${target.name} nach ${CITY_BY_ID[destCityId].name}.`,
        },
        seqRef
      );

      if (visitedNow.length > 0) {
        for (const cid of visitedNow) {
          events.push({
            type: 'CITY_VISITED',
            playerId: active.id,
            cityId: cid,
            remainingTargets: newTargets.length,
          });
        }
        const names = visitedNow.map((id) => CITY_BY_ID[id].name).join(', ');
        logs = appendLog(
          { ...state, logs },
          {
            playerName: active.name,
            playerColor: active.colorHex,
            kind: 'visit',
            text: `erreicht Pflichtziel: ${names}!`,
          },
          seqRef
        );
      }

      const workingState: GameState = {
        ...state,
        players: updatedPlayers,
        logs,
        eventSeq: seqRef.value,
      };

      if (returnedHome) {
        return {
          state: finalizeIfHomeReturned(workingState, updatedActive, events),
          events,
        };
      }

      // Aktionskarte beendet den Zug
      const { nextState, event } = advanceTurn(workingState);
      events.push(event);
      return { state: nextState, events };
    }

    case 'PLAY_EINLADUNG': {
      if (state.turnStep !== 'CHOOSE_ACTION' && state.turnStep !== 'ACTION_EINLADUNG') {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Einladung ist in dieser Zugphase nicht erlaubt.' }],
        };
      }
      const cardIdx = active.actionCards.indexOf('einladung');
      if (cardIdx === -1) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Keine Einladung-Karte auf der Hand.' }],
        };
      }
      const target = state.players.find((p) => p.id === action.targetPlayerId);
      if (!target || target.id === active.id) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Ungültiger Zielspieler.' }],
        };
      }

      const newHand = active.actionCards.filter((_, i) => i !== cardIdx);
      const updatedActive: Player = {
        ...active,
        actionCards: newHand,
        actionsUsed: active.actionsUsed + 1,
        turnsTaken: active.turnsTaken + 1,
      };
      const updatedTarget: Player = {
        ...target,
        currentCityId: active.currentCityId,
      };

      const updatedPlayers = state.players.map((p) => {
        if (p.id === active.id) return updatedActive;
        if (p.id === target.id) return updatedTarget;
        return p;
      });

      events.push({
        type: 'ACTION_PLAYED',
        playerId: active.id,
        card: 'einladung',
        targetPlayerId: target.id,
      });

      const logs = appendLog(
        state,
        {
          playerName: active.name,
          playerColor: active.colorHex,
          kind: 'action',
          text: `spielt „Einladung“ und holt ${target.name} nach ${CITY_BY_ID[active.currentCityId].name}.`,
        },
        seqRef
      );

      // Aktionskarte beendet den Zug
      const { nextState, event } = advanceTurn({
        ...state,
        players: updatedPlayers,
        logs,
        eventSeq: seqRef.value,
      });
      events.push(event);
      return { state: nextState, events };
    }

    case 'PLAY_ZIELWECHSEL': {
      if (state.turnStep !== 'CHOOSE_ACTION' && state.turnStep !== 'ACTION_ZIELWECHSEL') {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Zielwechsel ist in dieser Zugphase nicht erlaubt.' }],
        };
      }
      const cardIdx = active.actionCards.indexOf('zielwechsel');
      if (cardIdx === -1) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Keine Zielwechsel-Karte auf der Hand.' }],
        };
      }
      if (!active.targetCityIds.includes(action.cityId)) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Stadt befindet sich nicht auf deiner Hand.' }],
        };
      }

      const oldCity = CITY_BY_ID[action.cityId];
      const pool = [...state.deckByRegion[oldCity.region]];
      const replacementId = pool.pop();
      if (!replacementId) {
        return {
          state,
          events: [{ type: 'ACTION_REJECTED', reason: 'Keine weiteren Karten in dieser Region im Stapel.' }],
        };
      }

      pool.unshift(action.cityId);

      const updatedTargets = active.targetCityIds.map((id) =>
        id === action.cityId ? replacementId : id
      );
      const updatedActive: Player = {
        ...active,
        targetCityIds: updatedTargets,
        actionCards: active.actionCards.filter((_, i) => i !== cardIdx),
        actionsUsed: active.actionsUsed + 1,
        turnsTaken: active.turnsTaken + 1,
      };

      const updatedPlayers = state.players.map((p, idx) =>
        idx === state.currentPlayerIndex ? updatedActive : p
      );

      events.push({
        type: 'ACTION_PLAYED',
        playerId: active.id,
        card: 'zielwechsel',
        oldCityId: action.cityId,
        newCityId: replacementId,
      });

      const logs = appendLog(
        state,
        {
          playerName: active.name,
          playerColor: active.colorHex,
          kind: 'action',
          text: `spielt „Zielwechsel“ und tauscht ein Ziel der Region ${REGION_LABEL[oldCity.region]}.`,
        },
        seqRef
      );

      // Aktionskarte beendet den Zug
      const { nextState, event } = advanceTurn({
        ...state,
        players: updatedPlayers,
        deckByRegion: {
          ...state.deckByRegion,
          [oldCity.region]: pool,
        },
        logs,
        eventSeq: seqRef.value,
      });
      events.push(event);
      return { state: nextState, events };
    }

    case 'END_TURN': {
      const updatedPlayers = state.players.map((p, idx) =>
        idx === state.currentPlayerIndex ? { ...p, turnsTaken: p.turnsTaken + 1 } : p
      );
      const { nextState, event } = advanceTurn({
        ...state,
        players: updatedPlayers,
        eventSeq: seqRef.value,
      });
      events.push(event);
      return { state: nextState, events };
    }
  }
}

/**
 * Öffentliche Spielsicht ohne geheime Zielkarten oder konkrete Aktionskarten der Spieler.
 * Geeignet für Beamer/Host-Ansicht oder Broadcast an alle Clients.
 */
export function getPublicState(state: GameState): PublicGameState {
  const players: PublicPlayerState[] = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    colorId: p.colorId,
    colorHex: p.colorHex,
    colorGlyph: p.colorGlyph,
    isBot: p.isBot,
    botDifficulty: p.botDifficulty,
    currentCityId: p.currentCityId,
    homeCityId: p.homeCityId,
    targetCount: p.targetCityIds.length,
    visitedCityIds: [...p.visitedCityIds],
    flightTickets: p.flightTickets,
    actionCardCount: p.actionCards.length,
    allTargetsCompleted: p.allTargetsCompleted,
    returnedHome: p.returnedHome,
    turnsTaken: p.turnsTaken,
    flightsUsed: p.flightsUsed,
    actionsUsed: p.actionsUsed,
    quizBonus: p.quizBonus ?? 0,
  }));

  return {
    version: state.version,
    config: state.config,
    players,
    currentPlayerIndex: state.currentPlayerIndex,
    roundNumber: state.roundNumber,
    turnStep: state.turnStep,
    diceValue: state.diceValue,
    winnerId: state.winnerId,
    finisherId: state.finisherId,
    logs: [...state.logs],
    flightTicketPool: state.flightTicketPool,
  };
}

/**
 * Persönliche Spielsicht für genau einen Spieler (inkl. eigener geheimer Ziel- und Aktionskarten).
 * Gegnerische `targetCityIds` und `actionCards` bleiben verborgen.
 */
export function getPrivateState(state: GameState, playerId: string): PrivateGameState {
  const pub = getPublicState(state);
  const viewer = state.players.find((p) => p.id === playerId);
  return {
    ...pub,
    viewerPlayerId: playerId,
    targetCityIds: viewer ? [...viewer.targetCityIds] : [],
    actionCards: viewer ? [...viewer.actionCards] : [],
  };
}

import { describe, expect, it } from 'vitest';
import {
  GAME_NAME,
  GameConfig,
  GameState,
  Rng,
  applyAction,
  calculateScoreBreakdown,
  computeReachableMoves,
  createInitialState,
  createSeededRng,
  getLegalActions,
  getPrivateState,
  getPublicState,
} from '../index';

function fixedRng(values: number[]): Rng {
  let i = 0;
  return {
    next: () => {
      const v = values[i % values.length];
      i += 1;
      return v;
    },
  };
}

function makeBaseConfig(overrides?: Partial<GameConfig>): GameConfig {
  return {
    players: [
      { name: 'Alice', colorId: 'cobalt', isBot: false, botDifficulty: 'mittel' },
      { name: 'Bob', colorId: 'crimson', isBot: false, botDifficulty: 'mittel' },
    ],
    cardsPerRegion: 2,
    startingTickets: 3,
    startingActions: 3,
    passAndPlayCurtain: false,
    showTargetHints: true,
    ...overrides,
  };
}

function makeControlledState(patch?: Partial<GameState>): GameState {
  const base = createInitialState(makeBaseConfig(), createSeededRng(42));
  const p1 = {
    ...base.players[0],
    currentCityId: 'london',
    homeCityId: 'london',
    targetCityIds: ['paris', 'rom'],
    visitedCityIds: [],
    flightTickets: 2,
    actionCards: ['blitzbesuch', 'einladung', 'zielwechsel'] as const,
    allTargetsCompleted: false,
    returnedHome: false,
  };
  const p2 = {
    ...base.players[1],
    currentCityId: 'kairo',
    homeCityId: 'kairo',
    targetCityIds: ['dubai', 'delhi'],
    visitedCityIds: [],
    flightTickets: 1,
    actionCards: [] as const,
    allTargetsCompleted: false,
    returnedHome: false,
  };

  return {
    ...base,
    players: [
      { ...p1, actionCards: [...p1.actionCards] },
      { ...p2, actionCards: [...p2.actionCards] },
    ],
    currentPlayerIndex: 0,
    turnStep: 'CHOOSE_ACTION',
    diceValue: null,
    winnerId: null,
    finisherId: null,
    ...patch,
  };
}

describe('Globetrotter Engine', () => {
  it('verwendet die zentrale Konstante GAME_NAME', () => {
    expect(GAME_NAME).toBe('Globetrotter');
  });

  it('Bewegung: verlangt exakte Augenzahl auf Nicht-Zielstädten und verbietet Zurückgehen', () => {
    // Von London mit 2 Schritten: kein sofortiges Zurückgehen auf London und kein 1-Schritt-Stopp auf Paris (falls kein Ziel)
    const moves = computeReachableMoves('london', 2, ['tokio'], false, 'london', new Set());
    expect(moves.every((m) => m.steps === 2)).toBe(true);
    expect(moves.find((m) => m.cityId === 'london')).toBeUndefined();
    expect(moves.some((m) => m.cityId === 'paris' && m.steps === 1)).toBe(false);
    expect(moves.some((m) => m.path.join('>') === 'london>paris')).toBe(false);

    // Test über applyAction: zu kurzer Pfad auf Nicht-Ziel wird abgelehnt
    const state = makeControlledState({
      turnStep: 'MOVING',
      diceValue: 2,
      players: [
        { ...makeControlledState().players[0], targetCityIds: ['tokio'] },
        makeControlledState().players[1],
      ],
    });

    const tooShort = applyAction(state, { type: 'MOVE', path: ['london', 'paris'] });
    expect(tooShort.events[0].type).toBe('ACTION_REJECTED');

    // Backtracking london -> paris -> london wird abgelehnt
    const backtrack = applyAction(state, { type: 'MOVE', path: ['london', 'paris', 'london'] });
    expect(backtrack.events[0].type).toBe('ACTION_REJECTED');

    // Besetztes Nicht-Ziel als Endfeld wird abgelehnt
    const occupiedState = makeControlledState({
      turnStep: 'MOVING',
      diceValue: 2,
      players: [
        { ...makeControlledState().players[0], targetCityIds: ['tokio'] },
        { ...makeControlledState().players[1], currentCityId: 'zurich' },
      ],
    });
    const blocked = applyAction(occupiedState, {
      type: 'MOVE',
      path: ['london', 'paris', 'zurich'],
    });
    expect(blocked.events[0].type).toBe('ACTION_REJECTED');
  });

  it('Zielerkennung beim Durchqueren und vorzeitiges Stoppen auf Zielstadt', () => {
    const state = makeControlledState({
      turnStep: 'MOVING',
      diceValue: 3,
      players: [
        { ...makeControlledState().players[0], targetCityIds: ['paris', 'berlin', 'tokio'] },
        makeControlledState().players[1],
      ],
    });

    // london -> paris -> berlin -> rom durchquert paris und berlin (beide Pflichtziele!)
    const result = applyAction(state, {
      type: 'MOVE',
      path: ['london', 'paris', 'berlin', 'rom'],
    });

    expect(result.events.filter((e) => e.type === 'CITY_VISITED')).toHaveLength(2);
    expect(result.state.players[0].visitedCityIds).toEqual(['paris', 'berlin']);
    expect(result.state.players[0].targetCityIds).toEqual(['tokio']);
    expect(result.state.players[0].currentCityId).toBe('rom');
    expect(result.state.currentPlayerIndex).toBe(1);

    // Vorzeitiges Stoppen auf eigenem Ziel (1 Schritt bei Würfel 3) ist legal
    const earlyStop = applyAction(state, {
      type: 'MOVE',
      path: ['london', 'paris'],
    });
    expect(earlyStop.events.some((e) => e.type === 'ACTION_REJECTED')).toBe(false);
    expect(earlyStop.state.players[0].visitedCityIds).toEqual(['paris']);
    expect(earlyStop.state.players[0].currentCityId).toBe('paris');
  });

  it('Flug (FLY): zieht 1 Ticket ab, wechselt Zug und lehnt ungültige Flüge ab', () => {
    const state = makeControlledState();
    const fly = applyAction(state, { type: 'FLY', cityId: 'newyork' });

    expect(fly.events.some((e) => e.type === 'MOVED' && e.viaFlight)).toBe(true);
    expect(fly.state.players[0].currentCityId).toBe('newyork');
    expect(fly.state.players[0].flightTickets).toBe(1);
    expect(fly.state.players[0].flightsUsed).toBe(1);
    expect(fly.state.currentPlayerIndex).toBe(1);

    // Nicht direkt verbundener Flughafen wird abgelehnt
    const badDest = applyAction(state, { type: 'FLY', cityId: 'sydney' });
    expect(badDest.events[0].type).toBe('ACTION_REJECTED');

    // Ohne Flugticket wird abgelehnt
    const noTicketState = makeControlledState({
      players: [
        { ...makeControlledState().players[0], flightTickets: 0 },
        makeControlledState().players[1],
      ],
    });
    const noTicket = applyAction(noTicketState, { type: 'FLY', cityId: 'newyork' });
    expect(noTicket.events[0].type).toBe('ACTION_REJECTED');
  });

  it('Aktionskarte Blitzbesuch: springt zum Mitspieler, wertet Ziel & beendet den Zug', () => {
    const state = makeControlledState({
      players: [
        { ...makeControlledState().players[0], targetCityIds: ['kairo', 'tokio'] },
        { ...makeControlledState().players[1], currentCityId: 'kairo' },
      ],
    });

    const result = applyAction(state, { type: 'PLAY_BLITZBESUCH', targetPlayerId: 'player_2' });
    expect(result.events.some((e) => e.type === 'ACTION_PLAYED' && e.card === 'blitzbesuch')).toBe(true);
    expect(result.events.some((e) => e.type === 'CITY_VISITED' && e.cityId === 'kairo')).toBe(true);
    expect(result.state.players[0].currentCityId).toBe('kairo');
    expect(result.state.players[0].actionCards.includes('blitzbesuch')).toBe(false);
    expect(result.state.players[0].visitedCityIds).toEqual(['kairo']);
    // Zug muss beendet sein (nächster Spieler dran!)
    expect(result.state.currentPlayerIndex).toBe(1);
  });

  it('Aktionskarte Einladung: holt Mitspieler in eigene Stadt & beendet den Zug', () => {
    const state = makeControlledState();
    const result = applyAction(state, { type: 'PLAY_EINLADUNG', targetPlayerId: 'player_2' });

    expect(result.events.some((e) => e.type === 'ACTION_PLAYED' && e.card === 'einladung')).toBe(true);
    expect(result.state.players[1].currentCityId).toBe('london');
    expect(result.state.players[0].actionCards.includes('einladung')).toBe(false);
    expect(result.state.currentPlayerIndex).toBe(1);
  });

  it('Aktionskarte Zielwechsel: tauscht Zielkarte derselben Region & beendet den Zug', () => {
    const state = makeControlledState();
    const beforeDeckLen = state.deckByRegion.red.length;
    const result = applyAction(state, { type: 'PLAY_ZIELWECHSEL', cityId: 'paris' });

    expect(result.events.some((e) => e.type === 'ACTION_PLAYED' && e.card === 'zielwechsel')).toBe(true);
    expect(result.state.players[0].targetCityIds.includes('paris')).toBe(false);
    expect(result.state.players[0].targetCityIds).toHaveLength(2);
    expect(result.state.deckByRegion.red.length).toBe(beforeDeckLen);
    expect(result.state.deckByRegion.red[0]).toBe('paris');
    expect(result.state.players[0].actionCards.includes('zielwechsel')).toBe(false);
    expect(result.state.currentPlayerIndex).toBe(1);
  });

  it('Wertung inkl. Gleichstand und tie-breaker', () => {
    const base = makeControlledState();

    // Exakter Gleichstand: beide 2 Ziele (+4), 0 Rückkehr, 1 offene (-1), 2 Tickets (+2) => 5
    const tiedPlayers = [
      {
        ...base.players[0],
        visitedCityIds: ['paris', 'rom'],
        targetCityIds: ['tokio'],
        flightTickets: 2,
        returnedHome: false,
      },
      {
        ...base.players[1],
        visitedCityIds: ['dubai', 'delhi'],
        targetCityIds: ['bangkok'],
        flightTickets: 2,
        returnedHome: false,
      },
    ];
    const tieRows = calculateScoreBreakdown(tiedPlayers, null);
    expect(tieRows[0].totalScore).toBe(5);
    expect(tieRows[1].totalScore).toBe(5);
    expect(tieRows[0].rank).toBe(1);
    expect(tieRows[1].rank).toBe(1);

    // Gleichstand bei Punkten, aber Spieler 2 ist nach Hause zurückgekehrt -> gewinnt Tiebreaker
    const breakPlayers = [
      {
        ...base.players[0],
        visitedCityIds: ['paris', 'rom'],
        targetCityIds: [],
        flightTickets: 0,
        returnedHome: false,
      },
      {
        ...base.players[1],
        visitedCityIds: ['dubai'],
        targetCityIds: [],
        flightTickets: 0,
        returnedHome: true,
      },
    ];
    // p1: 4, p2: 2 + 2 = 4 -> p2 hat returnedHome=true => Rang 1
    const breakRows = calculateScoreBreakdown(breakPlayers, null);
    expect(breakRows[0].player.id).toBe('player_2');
    expect(breakRows[0].rank).toBe(1);
    expect(breakRows[1].rank).toBe(2);
  });

  it('Spielende: winnerId entspricht dem Punktsieger, finisherId dem ersten Heimkehrer', () => {
    // Player 1 beendet zuerst mit nur 1 besuchtem Ziel & 0 Tickets => 2 + 4 = 6 Punkte
    // Player 2 hat 5 besuchte Ziele & 3 Tickets & 0 offene => 10 + 3 = 13 Punkte
    const base = makeControlledState();
    const state: GameState = {
      ...base,
      turnStep: 'MOVING',
      diceValue: 1,
      players: [
        {
          ...base.players[0],
          currentCityId: 'paris',
          homeCityId: 'london',
          targetCityIds: [],
          visitedCityIds: ['paris'],
          flightTickets: 0,
          allTargetsCompleted: true,
          returnedHome: false,
        },
        {
          ...base.players[1],
          currentCityId: 'dubai',
          targetCityIds: [],
          visitedCityIds: ['kairo', 'mumbai', 'delhi', 'bangkok', 'singapur'],
          flightTickets: 3,
          allTargetsCompleted: true,
          returnedHome: false,
        },
      ],
    };

    const result = applyAction(state, { type: 'MOVE', path: ['paris', 'london'] });
    expect(result.state.finisherId).toBe('player_1');
    expect(result.state.winnerId).toBe('player_2');

    const gameOverEvent = result.events.find((e) => e.type === 'GAME_OVER');
    expect(gameOverEvent).toBeDefined();
    if (gameOverEvent && gameOverEvent.type === 'GAME_OVER') {
      expect(gameOverEvent.finisherId).toBe('player_1');
      expect(gameOverEvent.winnerId).toBe('player_2');
    }

    // Weitere Aktionen nach Spielende werden abgelehnt
    const afterEnd = applyAction(result.state, { type: 'ROLL' });
    expect(afterEnd.events[0].type).toBe('ACTION_REJECTED');
  });

  it('getPublicState und getPrivateState verstecken gegnerische Geheimkarten', () => {
    const state = makeControlledState();
    const pub = getPublicState(state);

    expect('deckByRegion' in pub).toBe(false);
    expect('actionDeck' in pub).toBe(false);
    for (const p of pub.players) {
      expect('targetCityIds' in p).toBe(false);
      expect('actionCards' in p).toBe(false);
      expect(typeof p.targetCount).toBe('number');
      expect(typeof p.actionCardCount).toBe('number');
    }

    const privP1 = getPrivateState(state, 'player_1');
    expect(privP1.targetCityIds).toEqual(['paris', 'rom']);
    expect(privP1.actionCards).toEqual(['blitzbesuch', 'einladung', 'zielwechsel']);
    expect('targetCityIds' in privP1.players[1]).toBe(false);
  });

  it('getLegalActions und deterministischer ROLL mit festem RNG', () => {
    const state = makeControlledState();
    expect(getLegalActions(state, 'player_2')).toEqual([]);
    const p1Actions = getLegalActions(state, 'player_1');
    expect(p1Actions.some((a) => a.type === 'ROLL')).toBe(true);
    expect(p1Actions.some((a) => a.type === 'FLY')).toBe(true);
    expect(p1Actions.some((a) => a.type === 'PLAY_BLITZBESUCH')).toBe(true);
    expect(p1Actions.some((a) => a.type === 'PLAY_EINLADUNG')).toBe(true);
    expect(p1Actions.some((a) => a.type === 'PLAY_ZIELWECHSEL')).toBe(true);

    const rolled = applyAction(state, { type: 'ROLL' }, fixedRng([0.5]));
    expect(rolled.state.diceValue).toBe(4);
    expect(rolled.state.turnStep).toBe('MOVING');
  });
});

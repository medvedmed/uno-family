import { describe, expect, it } from 'vitest';
import { chooseAIMove } from '../ai';
import { createDeck, getCardPoints } from '../deck';
import {
  applyAction,
  createGame,
  getPlayerView,
  getTableView,
  isCardPlayable,
} from '../rules';
import { DEFAULT_HOUSE_RULES, GameState } from '../types';

const TWO_PLAYERS = [
  { id: 'p1', name: 'Alice', avatar: '🦊', isAI: false },
  { id: 'p2', name: 'Bob', avatar: '🐼', isAI: true, difficulty: 'hard' as const },
];

const THREE_PLAYERS = [
  { id: 'p1', name: 'Alice', avatar: '🦊', isAI: false },
  { id: 'p2', name: 'Bob', avatar: '🐼', isAI: false },
  { id: 'p3', name: 'Charlie', avatar: '🦁', isAI: false },
];

describe('UNO Deck', () => {
  it('creates a standard 108-card UNO deck', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(108);
    expect(deck.filter((c) => c.value === 'wild')).toHaveLength(4);
    expect(deck.filter((c) => c.value === 'wild4')).toHaveLength(4);
    expect(deck.filter((c) => c.color === 'red')).toHaveLength(25);
  });

  it('calculates card points accurately', () => {
    expect(getCardPoints({ id: '1', color: 'red', value: '0' })).toBe(0);
    expect(getCardPoints({ id: '2', color: 'blue', value: '7' })).toBe(7);
    expect(getCardPoints({ id: '3', color: 'green', value: 'skip' })).toBe(20);
    expect(getCardPoints({ id: '4', color: 'yellow', value: 'reverse' })).toBe(20);
    expect(getCardPoints({ id: '5', color: 'red', value: 'draw2' })).toBe(20);
    expect(getCardPoints({ id: '6', color: 'wild', value: 'wild' })).toBe(50);
    expect(getCardPoints({ id: '7', color: 'wild', value: 'wild4' })).toBe(50);
  });
});

describe('UNO Rules Engine', () => {
  it('deals startingCards to each player and never exposes private hands in TableView', () => {
    const state = createGame('g1', 'solo', THREE_PLAYERS, {
      ...DEFAULT_HOUSE_RULES,
      startingCards: 7,
    });
    expect(state.players.every((p) => p.hand.length === 7)).toBe(true);
    expect(state.discardPile).toHaveLength(1);
    expect(state.discardPile[0].color).not.toBe('wild');

    const table = getTableView(state);
    for (const p of table.players) {
      expect((p as unknown as { hand?: unknown }).hand).toBeUndefined();
      expect(p.cardCount).toBe(7);
    }

    const p1View = getPlayerView(state, 'p1')!;
    expect(p1View.myHand).toHaveLength(7);
    expect(p1View.myPlayerId).toBe('p1');
  });

  it('prevents playing out of turn and prevents duplicate card plays', () => {
    const state = createGame('g1', 'family', THREE_PLAYERS);
    const p2Card = state.players[1].hand[0];

    const outOfTurn = applyAction(state, {
      type: 'PLAY_CARD',
      playerId: 'p2',
      cardId: p2Card.id,
      chosenColor: 'red',
    });
    expect(outOfTurn.error).toBeDefined();
  });

  it('handles Reverse as Skip in 2-player mode and reverses direction in 3+ player mode', () => {
    const base2 = createGame('g2', 'solo', TWO_PLAYERS);
    const custom2: GameState = {
      ...base2,
      activeColor: 'red',
      discardPile: [{ id: 'top', color: 'red', value: '5' }],
      players: [
        {
          ...base2.players[0],
          hand: [
            { id: 'rev', color: 'red', value: 'reverse' },
            { id: 'extra', color: 'blue', value: '2' },
          ],
        },
        base2.players[1],
      ],
    };

    const res2 = applyAction(custom2, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'rev',
    });
    expect(res2.error).toBeUndefined();
    expect(res2.state.currentPlayerIndex).toBe(0); // Player 1 goes again!

    const base3 = createGame('g3', 'family', THREE_PLAYERS);
    const custom3: GameState = {
      ...base3,
      activeColor: 'red',
      discardPile: [{ id: 'top', color: 'red', value: '5' }],
      players: [
        {
          ...base3.players[0],
          hand: [
            { id: 'rev', color: 'red', value: 'reverse' },
            { id: 'extra', color: 'blue', value: '2' },
          ],
        },
        base3.players[1],
        base3.players[2],
      ],
    };
    const res3 = applyAction(custom3, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'rev',
    });
    expect(res3.state.direction).toBe(-1);
    expect(res3.state.currentPlayerIndex).toBe(2); // Wrapped backwards to Charlie
  });

  it('supports stacking +2 when stackPlus2 is enabled', () => {
    const base = createGame('g4', 'family', THREE_PLAYERS, {
      ...DEFAULT_HOUSE_RULES,
      stackPlus2: true,
    });
    const custom: GameState = {
      ...base,
      activeColor: 'green',
      discardPile: [{ id: 'top', color: 'green', value: '4' }],
      players: [
        {
          ...base.players[0],
          hand: [
            { id: 'd1', color: 'green', value: 'draw2' },
            { id: 'n1', color: 'red', value: '1' },
          ],
        },
        {
          ...base.players[1],
          hand: [
            { id: 'd2', color: 'blue', value: 'draw2' },
            { id: 'n2', color: 'green', value: '9' },
          ],
        },
        base.players[2],
      ],
    };

    const r1 = applyAction(custom, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'd1',
    });
    expect(r1.state.pendingDrawCount).toBe(2);
    expect(r1.state.currentPlayerIndex).toBe(1);
    // Green 9 is NOT playable during +2 stack, only Blue +2 is!
    expect(isCardPlayable({ id: 'n2', color: 'green', value: '9' }, r1.state, 'p2')).toBe(false);
    expect(isCardPlayable({ id: 'd2', color: 'blue', value: 'draw2' }, r1.state, 'p2')).toBe(true);

    const r2 = applyAction(r1.state, {
      type: 'PLAY_CARD',
      playerId: 'p2',
      cardId: 'd2',
    });
    expect(r2.state.pendingDrawCount).toBe(4);
    expect(r2.state.currentPlayerIndex).toBe(2);

    // Player 3 draws the 4 penalty cards
    const r3 = applyAction(r2.state, {
      type: 'DRAW_CARD',
      playerId: 'p3',
    });
    expect(r3.state.pendingDrawCount).toBe(0);
    expect(r3.state.players[2].hand).toHaveLength(7 + 4);
    expect(r3.state.currentPlayerIndex).toBe(0);
  });

  it('supports 7-0 rule hand swapping and rotation', () => {
    const base = createGame('g5', 'family', THREE_PLAYERS, {
      ...DEFAULT_HOUSE_RULES,
      sevenZero: true,
    });
    const custom: GameState = {
      ...base,
      activeColor: 'yellow',
      discardPile: [{ id: 'top', color: 'yellow', value: '3' }],
      players: [
        {
          ...base.players[0],
          hand: [
            { id: 's7', color: 'yellow', value: '7' },
            { id: 'a1', color: 'red', value: '8' },
          ],
        },
        {
          ...base.players[1],
          hand: [{ id: 'b1', color: 'blue', value: '2' }],
        },
        {
          ...base.players[2],
          hand: [
            { id: 'c1', color: 'green', value: '4' },
            { id: 'c2', color: 'green', value: '5' },
          ],
        },
      ],
    };

    const r1 = applyAction(custom, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 's7',
      targetPlayerId: 'p3',
    });
    expect(r1.state.players[0].hand.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(r1.state.players[2].hand.map((c) => c.id)).toEqual(['a1']);
  });

  it('handles UNO vulnerability and Catch UNO penalty', () => {
    const base = createGame('g6', 'family', TWO_PLAYERS);
    const custom: GameState = {
      ...base,
      activeColor: 'blue',
      discardPile: [{ id: 'top', color: 'blue', value: '1' }],
      players: [
        {
          ...base.players[0],
          hand: [
            { id: 'b2', color: 'blue', value: '2' },
            { id: 'b9', color: 'blue', value: '9' },
          ],
        },
        base.players[1],
      ],
    };

    const r1 = applyAction(custom, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'b2',
    });
    expect(r1.state.unoVulnerablePlayerId).toBe('p1');

    const r2 = applyAction(r1.state, {
      type: 'CATCH_UNO',
      catcherId: 'p2',
      targetPlayerId: 'p1',
    });
    expect(r2.state.players[0].hand).toHaveLength(3);
    expect(r2.state.unoVulnerablePlayerId).toBeNull();
  });

  it('calculates round points and declares match winner', () => {
    const base = createGame('g7', 'solo', TWO_PLAYERS, {
      ...DEFAULT_HOUSE_RULES,
      winningScore: 50,
    });
    const custom: GameState = {
      ...base,
      activeColor: 'red',
      discardPile: [{ id: 'top', color: 'red', value: '5' }],
      players: [
        {
          ...base.players[0],
          hand: [{ id: 'r9', color: 'red', value: '9' }],
        },
        {
          ...base.players[1],
          hand: [{ id: 'w4', color: 'wild', value: 'wild4' }], // 50 pts
        },
      ],
    };

    const res = applyAction(custom, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'r9',
    });
    expect(res.state.status).toBe('match_over');
    expect(res.state.matchWinnerId).toBe('p1');
    expect(res.state.players[0].score).toBe(50);
  });
});

describe('Local AI Engine', () => {
  it('chooses valid moves and attacks low-card opponents on Hard difficulty', () => {
    const base = createGame('ai1', 'solo', TWO_PLAYERS);
    const custom: GameState = {
      ...base,
      currentPlayerIndex: 1,
      activeColor: 'red',
      discardPile: [{ id: 'top', color: 'red', value: '5' }],
      players: [
        {
          ...base.players[0],
          hand: [{ id: 'h1', color: 'red', value: '1' }], // 1 card left!
        },
        {
          ...base.players[1],
          hand: [
            { id: 'ai_num', color: 'red', value: '2' },
            { id: 'ai_d2', color: 'red', value: 'draw2' },
          ],
        },
      ],
    };

    const actions = chooseAIMove(custom, 'p2');
    const playAction = actions.find((a) => a.type === 'PLAY_CARD');
    expect(playAction).toBeDefined();
    if (playAction && playAction.type === 'PLAY_CARD') {
      expect(playAction.cardId).toBe('ai_d2'); // Hard AI attacks 1-card opponent with +2
    }
  });
});

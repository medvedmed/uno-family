import { describe, expect, it } from 'vitest';
import { chooseDominoAIMove } from '../ai';
import {
  applyDominoAction,
  createDominoGame,
  createDominoSet,
  getPlayableTileIds,
} from '../rules';
import { DominoState } from '../types';

const FOUR_PLAYERS = [
  { id: 'd1', name: 'Amine', avatar: '🦊', isAI: false },
  { id: 'd2', name: 'Karim', avatar: '🦁', isAI: true },
  { id: 'd3', name: 'Yasmine', avatar: '🐼', isAI: true },
  { id: 'd4', name: 'Sofiane', avatar: '🐸', isAI: true },
];

describe('Domino Algérien Engine', () => {
  it('creates a 28-tile double-six set and deals 7 tiles each in 2v2', () => {
    const set = createDominoSet();
    expect(set).toHaveLength(28);

    const game = createDominoGame('dom1', FOUR_PLAYERS);
    expect(game.players.every((p) => p.hand.length === 7)).toBe(true);
    expect(game.boneyard).toHaveLength(0);

    // Starter must hold [6|6]
    const starter = game.players[game.currentPlayerIndex];
    expect(starter.hand.some((t) => t.left === 6 && t.right === 6)).toBe(true);
    const playable = getPlayableTileIds(game, starter.id);
    expect(playable).toEqual(['d_6_6']);
  });

  it('places tiles on left/right ends and handles Fermé lowest-pip scoring', () => {
    const base = createDominoGame('dom2', FOUR_PLAYERS);
    const custom: DominoState = {
      ...base,
      currentPlayerIndex: 0,
      roundNumber: 2,
      chain: [{ tile: { id: 'd_3_3', left: 3, right: 3 }, a: 3, b: 3, isDouble: true }],
      leftEnd: 3,
      rightEnd: 3,
      consecutivePasses: 3,
      players: [
        { ...base.players[0], team: 'A', hand: [{ id: 'd_0_1', left: 0, right: 1 }] }, // 1 pip
        { ...base.players[1], team: 'B', hand: [{ id: 'd_5_6', left: 5, right: 6 }] }, // 11 pips
        { ...base.players[2], team: 'A', hand: [{ id: 'd_0_2', left: 0, right: 2 }] }, // 2 pips
        { ...base.players[3], team: 'B', hand: [{ id: 'd_4_5', left: 4, right: 5 }] }, // 9 pips
      ],
    };

    const res = applyDominoAction(custom, { type: 'PASS_TURN', playerId: 'd1' });
    expect(res.error).toBeUndefined();
    expect(res.state.status).toBe('round_over');
    expect(res.state.winningTeam).toBe('A'); // Team A has 3 pips vs Team B 20 pips
    expect(res.state.teamScores.A).toBe(20);
  });

  it('AI selects valid heavy-pip domino move', () => {
    const base = createDominoGame('dom3', FOUR_PLAYERS);
    const starter = base.players[base.currentPlayerIndex];
    const move = chooseDominoAIMove(base, starter.id);
    expect(move.type).toBe('PLAY_TILE');
    if (move.type === 'PLAY_TILE') {
      expect(move.tileId).toBe('d_6_6');
    }
  });
});

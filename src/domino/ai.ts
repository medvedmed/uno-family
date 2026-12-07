import { getPlayableSides, getTilePips } from './rules';
import { DominoAction, DominoState } from './types';

export function chooseDominoAIMove(
  state: DominoState,
  aiPlayerId: string
): DominoAction {
  const current = state.players[state.currentPlayerIndex];
  if (!current || current.id !== aiPlayerId) {
    return { type: 'PASS_TURN', playerId: aiPlayerId };
  }

  const candidates: {
    tileId: string;
    side: 'left' | 'right';
    score: number;
  }[] = [];

  for (const tile of current.hand) {
    const sides = getPlayableSides(tile, state);
    for (const side of sides) {
      let score = getTilePips(tile) * 2; // Shed heavy pips early
      if (tile.left === tile.right) score += 8; // Shed doubles so we don't get stuck

      // Prefer keeping numbers we have multiples of
      const targetVal =
        side === 'left'
          ? tile.right === state.leftEnd
            ? tile.left
            : tile.right
          : tile.left === state.rightEnd
            ? tile.right
            : tile.left;
      const matchingInHand = current.hand.filter(
        (t) => t.id !== tile.id && (t.left === targetVal || t.right === targetVal)
      ).length;
      score += matchingInHand * 4;

      candidates.push({ tileId: tile.id, side, score });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    return {
      type: 'PLAY_TILE',
      playerId: aiPlayerId,
      tileId: best.tileId,
      side: best.side,
    };
  }

  if (state.boneyard.length > 0) {
    return { type: 'DRAW_TILE', playerId: aiPlayerId };
  }

  return { type: 'PASS_TURN', playerId: aiPlayerId };
}

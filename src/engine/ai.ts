import { getCardPoints } from './deck';
import { getNextPlayerIndex, getPlayableCardIds } from './rules';
import {
  ActiveColor,
  AIDifficulty,
  Card,
  GameAction,
  GameState,
  Player,
} from './types';

const COLORS: ActiveColor[] = ['red', 'blue', 'green', 'yellow'];

export function chooseBestWildColor(
  hand: Card[],
  difficulty: AIDifficulty,
  rng: () => number = Math.random
): ActiveColor {
  if (difficulty === 'easy') {
    return COLORS[Math.floor(rng() * COLORS.length)];
  }

  const counts: Record<ActiveColor, number> = {
    red: 0,
    blue: 0,
    green: 0,
    yellow: 0,
  };

  for (const card of hand) {
    if (card.color !== 'wild') {
      const weight = difficulty === 'hard' ? 1 + getCardPoints(card) / 30 : 1;
      counts[card.color] += weight;
    }
  }

  let bestColor: ActiveColor = COLORS[Math.floor(rng() * COLORS.length)];
  let bestScore = -1;
  for (const color of COLORS) {
    if (counts[color] > bestScore) {
      bestScore = counts[color];
      bestColor = color;
    }
  }
  return bestColor;
}

function chooseSevenTarget(state: GameState, aiPlayer: Player): string {
  const others = state.players.filter((p) => p.id !== aiPlayer.id);
  // Pick the opponent with the fewest cards
  others.sort((a, b) => a.hand.length - b.hand.length);
  return others[0]?.id ?? aiPlayer.id;
}

export function chooseAIMove(
  state: GameState,
  aiPlayerId: string,
  rng: () => number = Math.random
): GameAction[] {
  const aiIndex = state.players.findIndex((p) => p.id === aiPlayerId);
  if (aiIndex === -1) return [];

  const aiPlayer = state.players[aiIndex];
  const difficulty: AIDifficulty = aiPlayer.difficulty ?? 'normal';
  const actions: GameAction[] = [];

  // Hard & Normal AI can catch another player who forgot to say UNO
  if (
    state.unoVulnerablePlayerId &&
    state.unoVulnerablePlayerId !== aiPlayerId &&
    (difficulty === 'hard' || (difficulty === 'normal' && rng() < 0.6))
  ) {
    actions.push({
      type: 'CATCH_UNO',
      catcherId: aiPlayerId,
      targetPlayerId: state.unoVulnerablePlayerId,
    });
  }

  // Only make turn moves if it's AI's turn
  if (state.currentPlayerIndex !== aiIndex) {
    return actions;
  }

  const playableIds = getPlayableCardIds(state, aiPlayerId);

  if (playableIds.length === 0) {
    if (state.hasDrawnThisTurn) {
      actions.push({ type: 'PASS_TURN', playerId: aiPlayerId });
    } else {
      actions.push({ type: 'DRAW_CARD', playerId: aiPlayerId });
    }
    return actions;
  }

  const playableCards = aiPlayer.hand.filter((c) => playableIds.includes(c.id));
  let chosenCard: Card;

  if (difficulty === 'easy') {
    chosenCard = playableCards[Math.floor(rng() * playableCards.length)];
  } else if (difficulty === 'normal') {
    // Prefer non-wild cards first, shed higher point cards
    const nonWilds = playableCards.filter((c) => c.color !== 'wild');
    const pool = nonWilds.length > 0 ? nonWilds : playableCards;
    pool.sort((a, b) => getCardPoints(b) - getCardPoints(a));
    chosenCard = pool[0];
  } else {
    // Hard difficulty: strategic opponent-aware scoring
    const nextIdx = getNextPlayerIndex(
      aiIndex,
      state.direction,
      state.players.length,
      1
    );
    const nextPlayer = state.players[nextIdx];
    const minOpponentCards = Math.min(
      ...state.players
        .filter((p) => p.id !== aiPlayerId)
        .map((p) => p.hand.length)
    );
    const nextPlayerIsThreat = nextPlayer.hand.length <= 2;

    const scored = playableCards.map((card) => {
      let score = getCardPoints(card);

      // Save Wild and Wild+4 when non-wild options exist unless threat is imminent
      if (card.value === 'wild') {
        score -= 45;
      } else if (card.value === 'wild4') {
        score -= nextPlayerIsThreat ? -25 : 60;
      }

      // Attack if next player is close to winning
      if (nextPlayerIsThreat) {
        if (card.value === 'draw2') score += 55;
        if (card.value === 'skip') score += 50;
        if (card.value === 'reverse' && state.players.length === 2) score += 50;
        if (card.value === 'wild4') score += 65;
      }

      // With 7-0 rule, playing 7 when AI has many cards and someone has few is huge
      if (state.rules.sevenZero && card.value === '7') {
        const diff = aiPlayer.hand.length - minOpponentCards;
        if (diff >= 2) score += 70;
        else if (diff <= -2) score -= 50; // Don't give away a small hand!
      }

      // Prefer playing colors we have many of so we maintain control
      if (card.color !== 'wild') {
        const sameColorCount = aiPlayer.hand.filter(
          (c) => c.color === card.color
        ).length;
        score += sameColorCount * 6;
      }

      return { card, score };
    });

    scored.sort((a, b) => b.score - a.score);
    chosenCard = scored[0].card;
  }

  // Call UNO before playing down to 1 card
  if (aiPlayer.hand.length === 2 && !aiPlayer.calledUno) {
    const shouldCallUno =
      difficulty === 'hard' ||
      difficulty === 'normal' ||
      (difficulty === 'easy' && rng() > 0.35);
    if (shouldCallUno) {
      actions.push({ type: 'CALL_UNO', playerId: aiPlayerId });
    }
  }

  const remainingHand = aiPlayer.hand.filter((c) => c.id !== chosenCard.id);
  const chosenColor =
    chosenCard.color === 'wild'
      ? chooseBestWildColor(remainingHand, difficulty, rng)
      : undefined;

  const targetPlayerId =
    state.rules.sevenZero && chosenCard.value === '7'
      ? chooseSevenTarget(state, aiPlayer)
      : undefined;

  actions.push({
    type: 'PLAY_CARD',
    playerId: aiPlayerId,
    cardId: chosenCard.id,
    chosenColor,
    targetPlayerId,
  });

  return actions;
}

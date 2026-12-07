import { calculateHandPoints, createDeck, drawFromPiles, shuffleDeck } from './deck';
import {
  ActiveColor,
  AIDifficulty,
  Card,
  DEFAULT_HOUSE_RULES,
  GameAction,
  GameEvent,
  GameMode,
  GameState,
  HouseRules,
  Player,
  PlayerView,
  PublicPlayer,
  TableView,
} from './types';

export interface PlayerSetup {
  id: string;
  name: string;
  avatar: string;
  isAI: boolean;
  difficulty?: AIDifficulty;
  connected?: boolean;
}

export interface ActionResult {
  state: GameState;
  events: GameEvent[];
  error?: string;
}

const VALID_COLORS: ActiveColor[] = ['red', 'blue', 'green', 'yellow'];

export function getNextPlayerIndex(
  currentIndex: number,
  direction: 1 | -1,
  playerCount: number,
  steps: number = 1
): number {
  return (((currentIndex + direction * steps) % playerCount) + playerCount) % playerCount;
}

export function createGame(
  id: string,
  mode: GameMode,
  playerSetups: PlayerSetup[],
  rules: HouseRules = DEFAULT_HOUSE_RULES,
  rng: () => number = Math.random
): GameState {
  if (playerSetups.length < 2 || playerSetups.length > 6) {
    throw new Error('UNO Family requires between 2 and 6 players.');
  }

  const deck = shuffleDeck(createDeck(), rng);
  const players: Player[] = playerSetups.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    isAI: p.isAI,
    difficulty: p.difficulty,
    hand: [],
    score: 0,
    calledUno: false,
    connected: p.connected ?? true,
  }));

  const cardsPerPlayer = Math.max(2, Math.min(12, rules.startingCards));
  for (let i = 0; i < cardsPerPlayer; i++) {
    for (const player of players) {
      const card = deck.pop();
      if (card) player.hand.push(card);
    }
  }

  // Pick a non-wild starting card for the discard pile
  let startCardIndex = deck.length - 1;
  while (startCardIndex >= 0 && deck[startCardIndex].color === 'wild') {
    startCardIndex--;
  }
  if (startCardIndex < 0) startCardIndex = deck.length - 1;

  const [startCard] = deck.splice(startCardIndex, 1);
  const activeColor: ActiveColor =
    startCard.color === 'wild' ? 'red' : startCard.color;

  return {
    id,
    mode,
    status: 'playing',
    rules: { ...rules },
    players,
    currentPlayerIndex: 0,
    direction: 1,
    drawPile: deck,
    discardPile: [startCard],
    activeColor,
    pendingDrawCount: 0,
    pendingDrawType: null,
    hasDrawnThisTurn: false,
    roundNumber: 1,
    roundWinnerId: null,
    matchWinnerId: null,
    lastActionText: `Round 1 started! ${players[0].name}'s turn.`,
    turnNumber: 1,
    unoVulnerablePlayerId: null,
    createdAt: Date.now(),
  };
}

export function getTopCard(state: GameState): Card {
  return state.discardPile[state.discardPile.length - 1];
}

export function isCardPlayable(
  card: Card,
  state: GameState,
  playerId: string
): boolean {
  if (state.status !== 'playing') return false;

  const currentPlayer = state.players[state.currentPlayerIndex];
  const isCurrentTurn = currentPlayer.id === playerId;
  const topCard = getTopCard(state);

  // If there is a pending draw penalty (+2 or +4 stack)
  if (state.pendingDrawCount > 0) {
    if (!isCurrentTurn) return false;
    if (state.pendingDrawType === 'draw2') {
      if (state.rules.stackPlus2 && card.value === 'draw2') return true;
      if (state.rules.stackPlus4 && card.value === 'wild4') return true;
      return false;
    }
    if (state.pendingDrawType === 'wild4') {
      if (state.rules.stackPlus4 && card.value === 'wild4') return true;
      return false;
    }
    return false;
  }

  // Out-of-turn Jump-In check
  if (!isCurrentTurn) {
    if (!state.rules.jumpIn || state.hasDrawnThisTurn) return false;
    // Exact same color and value (non-wild)
    return (
      card.color !== 'wild' &&
      card.color === topCard.color &&
      card.value === topCard.value
    );
  }

  // Normal turn playability
  if (card.color === 'wild') {
    return true;
  }
  if (card.color === state.activeColor) {
    return true;
  }
  if (card.value === topCard.value) {
    return true;
  }

  return false;
}

export function getPlayableCardIds(state: GameState, playerId: string): string[] {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return [];
  return player.hand
    .filter((card) => isCardPlayable(card, state, playerId))
    .map((card) => card.id);
}

export function applyAction(
  state: GameState,
  action: GameAction,
  rng: () => number = Math.random
): ActionResult {
  if (action.type === 'NEXT_ROUND') {
    return handleNextRound(state, rng);
  }

  if (state.status !== 'playing') {
    return { state, events: [], error: 'Game is not currently active.' };
  }

  switch (action.type) {
    case 'PLAY_CARD':
      return handlePlayCard(state, action, rng);
    case 'DRAW_CARD':
      return handleDrawCard(state, action.playerId, rng);
    case 'PASS_TURN':
      return handlePassTurn(state, action.playerId);
    case 'CALL_UNO':
      return handleCallUno(state, action.playerId);
    case 'CATCH_UNO':
      return handleCatchUno(state, action.catcherId, action.targetPlayerId, rng);
    default:
      return { state, events: [], error: 'Unknown action type.' };
  }
}

function handlePlayCard(
  state: GameState,
  action: Extract<GameAction, { type: 'PLAY_CARD' }>,
  _rng: () => number
): ActionResult {
  const playerIndex = state.players.findIndex((p) => p.id === action.playerId);
  if (playerIndex === -1) {
    return { state, events: [], error: 'Player not found.' };
  }

  const player = state.players[playerIndex];
  const cardIndex = player.hand.findIndex((c) => c.id === action.cardId);
  if (cardIndex === -1) {
    return { state, events: [], error: 'Card not found in player hand.' };
  }

  const card = player.hand[cardIndex];
  if (!isCardPlayable(card, state, player.id)) {
    return { state, events: [], error: 'This card cannot be played right now.' };
  }

  if (card.color === 'wild') {
    if (!action.chosenColor || !VALID_COLORS.includes(action.chosenColor)) {
      return { state, events: [], error: 'A valid color must be chosen for a Wild card.' };
    }
  }

  const isJumpIn = playerIndex !== state.currentPlayerIndex;
  const events: GameEvent[] = [];

  // Clone state for immutable update
  let nextPlayers = state.players.map((p, idx) =>
    idx === playerIndex
      ? {
          ...p,
          hand: p.hand.filter((c) => c.id !== card.id),
        }
      : { ...p, hand: [...p.hand] }
  );

  const nextDiscard = [...state.discardPile, card];
  const nextActiveColor: ActiveColor =
    card.color === 'wild' ? action.chosenColor! : card.color;

  const updatedPlayer = nextPlayers[playerIndex];
  let nextDirection = state.direction;
  let nextPendingDrawCount = state.pendingDrawCount;
  let nextPendingDrawType = state.pendingDrawType;
  let stepsToAdvance = 1;
  let actionText = `${updatedPlayer.name} played ${formatCardName(card, nextActiveColor)}`;

  if (isJumpIn) {
    events.push({
      type: 'JUMP_IN',
      playerId: updatedPlayer.id,
      card,
      message: `${updatedPlayer.name} jumped in!`,
    });
    actionText = `${updatedPlayer.name} JUMPED IN with ${formatCardName(card, nextActiveColor)}!`;
  }

  events.push({
    type: 'CARD_PLAYED',
    playerId: updatedPlayer.id,
    card,
    message: actionText,
  });

  // Check if player just emptied their hand (round win!)
  if (updatedPlayer.hand.length === 0) {
    const roundPoints = nextPlayers.reduce((sum, p, idx) => {
      if (idx === playerIndex) return sum;
      return sum + calculateHandPoints(p.hand);
    }, 0);

    nextPlayers = nextPlayers.map((p, idx) =>
      idx === playerIndex ? { ...p, score: p.score + roundPoints } : p
    );

    const winnerScore = nextPlayers[playerIndex].score;
    const isMatchWin =
      state.rules.winningScore === 0 || winnerScore >= state.rules.winningScore;

    events.push({
      type: isMatchWin ? 'MATCH_WON' : 'ROUND_WON',
      playerId: updatedPlayer.id,
      count: roundPoints,
      message: isMatchWin
        ? `${updatedPlayer.name} wins the match with ${winnerScore} points!`
        : `${updatedPlayer.name} wins Round ${state.roundNumber} (+${roundPoints} pts)!`,
    });

    return {
      state: {
        ...state,
        status: isMatchWin ? 'match_over' : 'round_over',
        players: nextPlayers,
        currentPlayerIndex: playerIndex,
        discardPile: nextDiscard,
        activeColor: nextActiveColor,
        pendingDrawCount: 0,
        pendingDrawType: null,
        hasDrawnThisTurn: false,
        roundWinnerId: updatedPlayer.id,
        matchWinnerId: isMatchWin ? updatedPlayer.id : null,
        lastActionText: isMatchWin
          ? `${updatedPlayer.name} wins the match!`
          : `${updatedPlayer.name} wins Round ${state.roundNumber} (+${roundPoints} pts)!`,
        turnNumber: state.turnNumber + 1,
        unoVulnerablePlayerId: null,
      },
      events,
    };
  }

  // Handle UNO vulnerability if player now has 1 card
  let nextUnoVulnerable: string | null = null;
  if (updatedPlayer.hand.length === 1) {
    if (!updatedPlayer.calledUno) {
      nextUnoVulnerable = updatedPlayer.id;
    }
  } else {
    // Reset calledUno if they have > 1 cards
    nextPlayers[playerIndex].calledUno = false;
  }

  // Apply special card effects
  if (card.value === 'skip') {
    stepsToAdvance = 2;
    const skippedIdx = getNextPlayerIndex(playerIndex, nextDirection, nextPlayers.length, 1);
    events.push({
      type: 'TURN_SKIPPED',
      playerId: nextPlayers[skippedIdx].id,
      message: `${nextPlayers[skippedIdx].name} was skipped!`,
    });
    actionText += ` — ${nextPlayers[skippedIdx].name} skipped!`;
  } else if (card.value === 'reverse') {
    if (nextPlayers.length === 2) {
      // Official 2-player rule: Reverse acts like Skip
      stepsToAdvance = 2;
      events.push({
        type: 'DIRECTION_REVERSED',
        playerId: updatedPlayer.id,
        message: 'Reverse! Play again!',
      });
      actionText += ' — Play again!';
    } else {
      nextDirection = (nextDirection * -1) as 1 | -1;
      events.push({
        type: 'DIRECTION_REVERSED',
        playerId: updatedPlayer.id,
        message: 'Direction reversed!',
      });
      actionText += ' — Direction reversed!';
    }
  } else if (card.value === 'draw2') {
    nextPendingDrawCount += 2;
    nextPendingDrawType = 'draw2';
    events.push({
      type: 'DRAW_PENALTY',
      playerId: updatedPlayer.id,
      count: nextPendingDrawCount,
      message: `+${nextPendingDrawCount} stacked!`,
    });
  } else if (card.value === 'wild4') {
    nextPendingDrawCount += 4;
    nextPendingDrawType = 'wild4';
    events.push({
      type: 'DRAW_PENALTY',
      playerId: updatedPlayer.id,
      count: nextPendingDrawCount,
      message: `+${nextPendingDrawCount} Wild Draw Four!`,
    });
  } else if (state.rules.sevenZero && card.value === '7') {
    const otherPlayers = nextPlayers.filter((_, idx) => idx !== playerIndex);
    let targetIdx = nextPlayers.findIndex((p) => p.id === action.targetPlayerId);
    if (targetIdx === -1 || targetIdx === playerIndex) {
      // Default to next player or the only other player in 2-player mode
      targetIdx =
        otherPlayers.length === 1
          ? nextPlayers.findIndex((p) => p.id === otherPlayers[0].id)
          : getNextPlayerIndex(playerIndex, nextDirection, nextPlayers.length, 1);
    }
    const myHand = nextPlayers[playerIndex].hand;
    nextPlayers[playerIndex].hand = nextPlayers[targetIdx].hand;
    nextPlayers[targetIdx].hand = myHand;
    nextPlayers[playerIndex].calledUno = nextPlayers[playerIndex].hand.length === 1;
    nextPlayers[targetIdx].calledUno = nextPlayers[targetIdx].hand.length === 1;
    nextUnoVulnerable = null;

    events.push({
      type: 'HANDS_SWAPPED',
      playerId: updatedPlayer.id,
      targetPlayerId: nextPlayers[targetIdx].id,
      message: `${updatedPlayer.name} swapped hands with ${nextPlayers[targetIdx].name}!`,
    });
    actionText = `${updatedPlayer.name} played 7 & swapped hands with ${nextPlayers[targetIdx].name}!`;
  } else if (state.rules.sevenZero && card.value === '0') {
    const handsCopy = nextPlayers.map((p) => p.hand);
    const count = nextPlayers.length;
    for (let i = 0; i < count; i++) {
      const sourceIdx = (((i - nextDirection) % count) + count) % count;
      nextPlayers[i].hand = handsCopy[sourceIdx];
      nextPlayers[i].calledUno = nextPlayers[i].hand.length === 1;
    }
    nextUnoVulnerable = null;
    events.push({
      type: 'HANDS_ROTATED',
      playerId: updatedPlayer.id,
      message: 'All hands rotated!',
    });
    actionText = `${updatedPlayer.name} played 0 — All hands rotated!`;
  }

  const nextPlayerIndex = getNextPlayerIndex(
    playerIndex,
    nextDirection,
    nextPlayers.length,
    stepsToAdvance
  );

  return {
    state: {
      ...state,
      players: nextPlayers,
      currentPlayerIndex: nextPlayerIndex,
      direction: nextDirection,
      discardPile: nextDiscard,
      activeColor: nextActiveColor,
      pendingDrawCount: nextPendingDrawCount,
      pendingDrawType: nextPendingDrawType,
      hasDrawnThisTurn: false,
      lastActionText: actionText,
      turnNumber: state.turnNumber + 1,
      unoVulnerablePlayerId: nextUnoVulnerable,
    },
    events,
  };
}

function handleDrawCard(
  state: GameState,
  playerId: string,
  rng: () => number
): ActionResult {
  const currentPlayer = state.players[state.currentPlayerIndex];
  if (currentPlayer.id !== playerId) {
    return { state, events: [], error: 'It is not your turn.' };
  }

  const events: GameEvent[] = [];

  // Case 1: Paying a pending +2/+4 draw penalty
  if (state.pendingDrawCount > 0) {
    const { drawn, drawPile, discardPile } = drawFromPiles(
      state.drawPile,
      state.discardPile,
      state.pendingDrawCount,
      rng
    );

    const nextPlayers = state.players.map((p, idx) =>
      idx === state.currentPlayerIndex
        ? { ...p, hand: [...p.hand, ...drawn], calledUno: false }
        : p
    );

    const nextIndex = getNextPlayerIndex(
      state.currentPlayerIndex,
      state.direction,
      nextPlayers.length,
      1
    );

    events.push({
      type: 'CARD_DRAWN',
      playerId,
      count: drawn.length,
      message: `${currentPlayer.name} drew ${drawn.length} penalty cards.`,
    });

    return {
      state: {
        ...state,
        players: nextPlayers,
        currentPlayerIndex: nextIndex,
        drawPile,
        discardPile,
        pendingDrawCount: 0,
        pendingDrawType: null,
        hasDrawnThisTurn: false,
        lastActionText: `${currentPlayer.name} drew ${drawn.length} cards.`,
        turnNumber: state.turnNumber + 1,
        unoVulnerablePlayerId: null,
      },
      events,
    };
  }

  if (state.hasDrawnThisTurn) {
    return { state, events: [], error: 'You already drew a card this turn.' };
  }

  // Case 2: Draw-until-playable rule
  if (state.rules.drawUntilPlayable) {
    let workingDraw = [...state.drawPile];
    let workingDiscard = [...state.discardPile];
    const drawnCards: Card[] = [];
    let foundPlayable = false;

    for (let safety = 0; safety < 108; safety++) {
      const res = drawFromPiles(workingDraw, workingDiscard, 1, rng);
      workingDraw = res.drawPile;
      workingDiscard = res.discardPile;
      if (res.drawn.length === 0) break;

      const card = res.drawn[0];
      drawnCards.push(card);
      if (isCardPlayable(card, state, playerId)) {
        foundPlayable = true;
        break;
      }
    }

    const nextPlayers = state.players.map((p, idx) =>
      idx === state.currentPlayerIndex
        ? { ...p, hand: [...p.hand, ...drawnCards], calledUno: false }
        : p
    );

    events.push({
      type: 'CARD_DRAWN',
      playerId,
      count: drawnCards.length,
      message: `${currentPlayer.name} drew ${drawnCards.length} card${drawnCards.length === 1 ? '' : 's'}.`,
    });

    if (foundPlayable) {
      return {
        state: {
          ...state,
          players: nextPlayers,
          drawPile: workingDraw,
          discardPile: workingDiscard,
          hasDrawnThisTurn: true,
          lastActionText: `${currentPlayer.name} drew ${drawnCards.length} card${drawnCards.length === 1 ? '' : 's'} and found a playable card!`,
          unoVulnerablePlayerId: null,
        },
        events,
      };
    }

    // No playable card found even after exhausting piles
    const nextIndex = getNextPlayerIndex(
      state.currentPlayerIndex,
      state.direction,
      nextPlayers.length,
      1
    );

    return {
      state: {
        ...state,
        players: nextPlayers,
        currentPlayerIndex: nextIndex,
        drawPile: workingDraw,
        discardPile: workingDiscard,
        hasDrawnThisTurn: false,
        lastActionText: `${currentPlayer.name} drew ${drawnCards.length} cards and passed.`,
        turnNumber: state.turnNumber + 1,
        unoVulnerablePlayerId: null,
      },
      events,
    };
  }

  // Case 3: Standard single card draw
  const { drawn, drawPile, discardPile } = drawFromPiles(
    state.drawPile,
    state.discardPile,
    1,
    rng
  );

  if (drawn.length === 0) {
    // Deck completely empty, pass turn
    const nextIndex = getNextPlayerIndex(
      state.currentPlayerIndex,
      state.direction,
      state.players.length,
      1
    );
    return {
      state: {
        ...state,
        currentPlayerIndex: nextIndex,
        hasDrawnThisTurn: false,
        lastActionText: `${currentPlayer.name} passed (deck empty).`,
        turnNumber: state.turnNumber + 1,
        unoVulnerablePlayerId: null,
      },
      events,
    };
  }

  const drawnCard = drawn[0];
  const nextPlayers = state.players.map((p, idx) =>
    idx === state.currentPlayerIndex
      ? { ...p, hand: [...p.hand, drawnCard], calledUno: false }
      : p
  );

  events.push({
    type: 'CARD_DRAWN',
    playerId,
    count: 1,
    message: `${currentPlayer.name} drew a card.`,
  });

  const canPlayDrawn = isCardPlayable(drawnCard, state, playerId);

  if (canPlayDrawn) {
    return {
      state: {
        ...state,
        players: nextPlayers,
        drawPile,
        discardPile,
        hasDrawnThisTurn: true,
        lastActionText: `${currentPlayer.name} drew a card.`,
        unoVulnerablePlayerId: null,
      },
      events,
    };
  }

  // Drawn card is not playable -> advance turn automatically
  const nextIndex = getNextPlayerIndex(
    state.currentPlayerIndex,
    state.direction,
    nextPlayers.length,
    1
  );

  return {
    state: {
      ...state,
      players: nextPlayers,
      currentPlayerIndex: nextIndex,
      drawPile,
      discardPile,
      hasDrawnThisTurn: false,
      lastActionText: `${currentPlayer.name} drew a card and passed.`,
      turnNumber: state.turnNumber + 1,
      unoVulnerablePlayerId: null,
    },
    events,
  };
}

function handlePassTurn(state: GameState, playerId: string): ActionResult {
  const currentPlayer = state.players[state.currentPlayerIndex];
  if (currentPlayer.id !== playerId) {
    return { state, events: [], error: 'It is not your turn.' };
  }
  if (!state.hasDrawnThisTurn) {
    return { state, events: [], error: 'You must draw a card before passing.' };
  }

  const nextIndex = getNextPlayerIndex(
    state.currentPlayerIndex,
    state.direction,
    state.players.length,
    1
  );

  return {
    state: {
      ...state,
      currentPlayerIndex: nextIndex,
      hasDrawnThisTurn: false,
      lastActionText: `${currentPlayer.name} passed.`,
      turnNumber: state.turnNumber + 1,
    },
    events: [],
  };
}

function handleCallUno(state: GameState, playerId: string): ActionResult {
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return { state, events: [], error: 'Player not found.' };

  const player = state.players[idx];
  if (player.hand.length > 2) {
    return { state, events: [], error: 'You can only call UNO with 1 or 2 cards left.' };
  }

  const nextPlayers = state.players.map((p, i) =>
    i === idx ? { ...p, calledUno: true } : p
  );

  const nextVulnerable =
    state.unoVulnerablePlayerId === playerId ? null : state.unoVulnerablePlayerId;

  return {
    state: {
      ...state,
      players: nextPlayers,
      unoVulnerablePlayerId: nextVulnerable,
      lastActionText: `${player.name} shouted UNO!`,
    },
    events: [
      {
        type: 'UNO_CALLED',
        playerId,
        message: `${player.name} shouted UNO!`,
      },
    ],
  };
}

function handleCatchUno(
  state: GameState,
  catcherId: string,
  targetPlayerId: string,
  rng: () => number
): ActionResult {
  if (state.unoVulnerablePlayerId !== targetPlayerId) {
    return { state, events: [], error: 'That player cannot be caught for UNO right now.' };
  }
  if (catcherId === targetPlayerId) {
    return { state, events: [], error: 'You cannot catch yourself.' };
  }

  const targetIdx = state.players.findIndex((p) => p.id === targetPlayerId);
  const catcher = state.players.find((p) => p.id === catcherId);
  if (targetIdx === -1 || !catcher) {
    return { state, events: [], error: 'Player not found.' };
  }

  const { drawn, drawPile, discardPile } = drawFromPiles(
    state.drawPile,
    state.discardPile,
    2,
    rng
  );

  const nextPlayers = state.players.map((p, i) =>
    i === targetIdx
      ? { ...p, hand: [...p.hand, ...drawn], calledUno: false }
      : p
  );

  return {
    state: {
      ...state,
      players: nextPlayers,
      drawPile,
      discardPile,
      unoVulnerablePlayerId: null,
      lastActionText: `${catcher.name} caught ${nextPlayers[targetIdx].name} not saying UNO! (+2 cards)`,
    },
    events: [
      {
        type: 'UNO_CAUGHT',
        playerId: catcherId,
        targetPlayerId,
        count: drawn.length,
        message: `${catcher.name} caught ${nextPlayers[targetIdx].name}! +2 cards!`,
      },
    ],
  };
}

function handleNextRound(state: GameState, rng: () => number): ActionResult {
  if (state.status !== 'round_over') {
    return { state, events: [], error: 'Round is not over yet.' };
  }

  const deck = shuffleDeck(createDeck(), rng);
  const cardsPerPlayer = Math.max(2, Math.min(12, state.rules.startingCards));

  const nextPlayers = state.players.map((p) => {
    const hand: Card[] = [];
    for (let i = 0; i < cardsPerPlayer; i++) {
      const card = deck.pop();
      if (card) hand.push(card);
    }
    return {
      ...p,
      hand,
      calledUno: false,
    };
  });

  let startCardIndex = deck.length - 1;
  while (startCardIndex >= 0 && deck[startCardIndex].color === 'wild') {
    startCardIndex--;
  }
  if (startCardIndex < 0) startCardIndex = deck.length - 1;
  const [startCard] = deck.splice(startCardIndex, 1);
  const activeColor: ActiveColor =
    startCard.color === 'wild' ? 'red' : startCard.color;

  const nextRound = state.roundNumber + 1;
  const startingPlayer = nextRound % nextPlayers.length;

  return {
    state: {
      ...state,
      status: 'playing',
      players: nextPlayers,
      currentPlayerIndex: startingPlayer,
      direction: 1,
      drawPile: deck,
      discardPile: [startCard],
      activeColor,
      pendingDrawCount: 0,
      pendingDrawType: null,
      hasDrawnThisTurn: false,
      roundNumber: nextRound,
      roundWinnerId: null,
      lastActionText: `Round ${nextRound} started! ${nextPlayers[startingPlayer].name}'s turn.`,
      turnNumber: state.turnNumber + 1,
      unoVulnerablePlayerId: null,
    },
    events: [],
  };
}

export function getTableView(state: GameState): TableView {
  const publicPlayers: PublicPlayer[] = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    isAI: p.isAI,
    difficulty: p.difficulty,
    cardCount: p.hand.length,
    score: p.score,
    calledUno: p.calledUno,
    connected: p.connected,
  }));

  return {
    id: state.id,
    mode: state.mode,
    status: state.status,
    rules: state.rules,
    players: publicPlayers,
    currentPlayerIndex: state.currentPlayerIndex,
    direction: state.direction,
    topCard: getTopCard(state),
    recentDiscards: state.discardPile.slice(-4),
    discardCount: state.discardPile.length,
    drawCount: state.drawPile.length,
    activeColor: state.activeColor,
    pendingDrawCount: state.pendingDrawCount,
    pendingDrawType: state.pendingDrawType,
    hasDrawnThisTurn: state.hasDrawnThisTurn,
    roundNumber: state.roundNumber,
    roundWinnerId: state.roundWinnerId,
    matchWinnerId: state.matchWinnerId,
    lastActionText: state.lastActionText,
    turnNumber: state.turnNumber,
    unoVulnerablePlayerId: state.unoVulnerablePlayerId,
  };
}

export function getPlayerView(state: GameState, playerId: string): PlayerView | null {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;

  const isCurrentTurn = state.players[state.currentPlayerIndex]?.id === playerId;
  const playableCardIds = getPlayableCardIds(state, playerId);

  return {
    table: getTableView(state),
    myPlayerId: playerId,
    myHand: [...player.hand],
    playableCardIds,
    canDraw: state.status === 'playing' && isCurrentTurn && !state.hasDrawnThisTurn,
    canPass: state.status === 'playing' && isCurrentTurn && state.hasDrawnThisTurn,
    canCallUno:
      state.status === 'playing' &&
      player.hand.length <= 2 &&
      !player.calledUno,
  };
}

export function formatCardName(card: Card, activeColor?: ActiveColor): string {
  const valMap: Record<string, string> = {
    skip: 'Skip',
    reverse: 'Reverse',
    draw2: '+2',
    wild: 'Wild',
    wild4: 'Wild +4',
  };
  const label = valMap[card.value] ?? card.value;
  if (card.color === 'wild') {
    return activeColor ? `${label} (${activeColor.toUpperCase()})` : label;
  }
  return `${card.color.charAt(0).toUpperCase() + card.color.slice(1)} ${label}`;
}

import { shuffleDeck } from '../engine/deck';
import { AIDifficulty } from '../engine/types';
import {
  DEFAULT_DOMINO_RULES,
  DominoAction,
  DominoPlayer,
  DominoRules,
  DominoState,
  DominoTableView,
  DominoTile,
} from './types';

export interface DominoPlayerSetup {
  id: string;
  name: string;
  avatar: string;
  isAI: boolean;
  difficulty?: AIDifficulty;
  connected?: boolean;
}

export function createDominoSet(): DominoTile[] {
  const tiles: DominoTile[] = [];
  for (let i = 0; i <= 6; i++) {
    for (let j = i; j <= 6; j++) {
      tiles.push({ id: `d_${i}_${j}`, left: i, right: j });
    }
  }
  return tiles;
}

export function getTilePips(tile: DominoTile): number {
  return tile.left + tile.right;
}

export function getHandPips(hand: DominoTile[]): number {
  return hand.reduce((sum, t) => sum + getTilePips(t), 0);
}

export function getPlayableSides(
  tile: DominoTile,
  state: DominoState
): ('left' | 'right')[] {
  if (state.chain.length === 0) {
    // Round 1 opening rule: [6|6] must start if held in 2v2
    if (state.roundNumber === 1) {
      const holderHasDoubleSix = state.players[state.currentPlayerIndex].hand.some(
        (t) => t.left === 6 && t.right === 6
      );
      if (holderHasDoubleSix && !(tile.left === 6 && tile.right === 6)) {
        return [];
      }
    }
    return ['left'];
  }

  const sides: ('left' | 'right')[] = [];
  if (tile.left === state.leftEnd || tile.right === state.leftEnd) {
    sides.push('left');
  }
  if (
    state.rightEnd !== state.leftEnd &&
    (tile.left === state.rightEnd || tile.right === state.rightEnd)
  ) {
    sides.push('right');
  } else if (
    state.rightEnd === state.leftEnd &&
    (tile.left === state.rightEnd || tile.right === state.rightEnd)
  ) {
    // Both ends have same number; still allow placing on right
    sides.push('right');
  }
  return sides;
}

export function getPlayableTileIds(state: DominoState, playerId: string): string[] {
  const current = state.players[state.currentPlayerIndex];
  if (!current || current.id !== playerId || state.status !== 'playing') return [];
  return current.hand
    .filter((t) => getPlayableSides(t, state).length > 0)
    .map((t) => t.id);
}

function findStartingPlayer(players: DominoPlayer[]): number {
  // Whoever holds [6|6] starts Round 1
  const sixSixIdx = players.findIndex((p) =>
    p.hand.some((t) => t.left === 6 && t.right === 6)
  );
  if (sixSixIdx !== -1) return sixSixIdx;

  // Fallback for 2-3 players when [6|6] is in boneyard: highest double
  for (let d = 5; d >= 0; d--) {
    const idx = players.findIndex((p) =>
      p.hand.some((t) => t.left === d && t.right === d)
    );
    if (idx !== -1) return idx;
  }
  return 0;
}

export function createDominoGame(
  id: string,
  setups: DominoPlayerSetup[],
  rules: DominoRules = DEFAULT_DOMINO_RULES,
  rng: () => number = Math.random
): DominoState {
  const deck = shuffleDeck(createDominoSet(), rng);
  const players: DominoPlayer[] = setups.map((s, idx) => ({
    id: s.id,
    name: s.name,
    avatar: s.avatar,
    isAI: s.isAI,
    difficulty: s.difficulty,
    team:
      rules.mode === 'teams_2v2'
        ? idx % 2 === 0
          ? 'A'
          : 'B'
        : idx === 0
          ? 'A'
          : idx === 1
            ? 'B'
            : 'C',
    hand: [],
    score: 0,
    connected: s.connected ?? true,
  }));

  for (let i = 0; i < 7; i++) {
    for (const p of players) {
      const tile = deck.pop();
      if (tile) p.hand.push(tile);
    }
  }

  const starterIdx = findStartingPlayer(players);
  const hasDoubleSix = players[starterIdx].hand.some(
    (t) => t.left === 6 && t.right === 6
  );

  return {
    id,
    status: 'playing',
    rules: { ...rules },
    players,
    currentPlayerIndex: starterIdx,
    chain: [],
    leftEnd: null,
    rightEnd: null,
    boneyard: deck,
    consecutivePasses: 0,
    roundNumber: 1,
    roundWinnerId: null,
    winningTeam: null,
    matchWinnerTeam: null,
    lastWinnerPlayerId: null,
    lastActionText: hasDoubleSix
      ? `${players[starterIdx].name} starts with [6|6]!`
      : `${players[starterIdx].name} starts Round 1!`,
    turnNumber: 1,
    teamScores: { A: 0, B: 0, C: 0 },
  };
}

export function applyDominoAction(
  state: DominoState,
  action: DominoAction,
  rng: () => number = Math.random
): { state: DominoState; error?: string } {
  if (action.type === 'NEXT_ROUND') {
    if (state.status !== 'round_over') {
      return { state, error: 'Round is not over.' };
    }
    const deck = shuffleDeck(createDominoSet(), rng);
    const nextPlayers = state.players.map((p) => {
      const hand: DominoTile[] = [];
      for (let i = 0; i < 7; i++) {
        const t = deck.pop();
        if (t) hand.push(t);
      }
      return { ...p, hand };
    });

    let starterIdx = state.lastWinnerPlayerId
      ? Math.max(
          0,
          nextPlayers.findIndex((p) => p.id === state.lastWinnerPlayerId)
        )
      : 0;

    // Algerian rule: among the winning team's partners, highest double ([6|6], [5|5], ...) has priority to start
    const winTeam = state.winningTeam ?? nextPlayers[starterIdx].team;
    const teamCandidates = nextPlayers
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => p.team === winTeam);

    let openedWithDouble: number | null = null;
    for (let d = 6; d >= 0; d--) {
      const holder = teamCandidates.find(({ p }) =>
        p.hand.some((t) => t.left === d && t.right === d)
      );
      if (holder) {
        starterIdx = holder.idx;
        openedWithDouble = d;
        break;
      }
    }

    return {
      state: {
        ...state,
        status: 'playing',
        players: nextPlayers,
        currentPlayerIndex: starterIdx,
        chain: [],
        leftEnd: null,
        rightEnd: null,
        boneyard: deck,
        consecutivePasses: 0,
        roundNumber: state.roundNumber + 1,
        roundWinnerId: null,
        winningTeam: null,
        lastActionText:
          openedWithDouble !== null
            ? `Round ${state.roundNumber + 1}: ${nextPlayers[starterIdx].name} leads (has [${openedWithDouble}|${openedWithDouble}])!`
            : `Round ${state.roundNumber + 1}: ${nextPlayers[starterIdx].name} leads!`,
        turnNumber: state.turnNumber + 1,
      },
    };
  }

  if (state.status !== 'playing') {
    return { state, error: 'Game is not active.' };
  }

  const current = state.players[state.currentPlayerIndex];

  if (action.type === 'PLAY_TILE') {
    if (current.id !== action.playerId) {
      return { state, error: 'Not your turn.' };
    }
    const tile = current.hand.find((t) => t.id === action.tileId);
    if (!tile) return { state, error: 'Tile not in hand.' };

    const validSides = getPlayableSides(tile, state);
    if (!validSides.includes(action.side)) {
      return { state, error: 'Tile cannot be placed on that side.' };
    }

    let nextChain = [...state.chain];
    let nextLeft = state.leftEnd;
    let nextRight = state.rightEnd;

    if (nextChain.length === 0) {
      nextChain = [{ tile, a: tile.left, b: tile.right, isDouble: tile.left === tile.right }];
      nextLeft = tile.left;
      nextRight = tile.right;
    } else if (action.side === 'left') {
      // Connect tile's right side (`b`) to `leftEnd`
      const a = tile.right === state.leftEnd ? tile.left : tile.right;
      const b = tile.right === state.leftEnd ? tile.right : tile.left;
      nextChain.unshift({ tile, a, b, isDouble: tile.left === tile.right });
      nextLeft = a;
    } else {
      // Connect tile's left side (`a`) to `rightEnd`
      const a = tile.left === state.rightEnd ? tile.left : tile.right;
      const b = tile.left === state.rightEnd ? tile.right : tile.left;
      nextChain.push({ tile, a, b, isDouble: tile.left === tile.right });
      nextRight = b;
    }

    const nextPlayers = state.players.map((p, idx) =>
      idx === state.currentPlayerIndex
        ? { ...p, hand: p.hand.filter((t) => t.id !== tile.id) }
        : p
    );

    const updatedPlayer = nextPlayers[state.currentPlayerIndex];

    // Check for Domino (empty hand!)
    if (updatedPlayer.hand.length === 0) {
      const winnerTeam = updatedPlayer.team;
      const points = nextPlayers
        .filter((p) => p.team !== winnerTeam)
        .reduce((sum, p) => sum + getHandPips(p.hand), 0);

      const nextTeamScores = {
        ...state.teamScores,
        [winnerTeam]: state.teamScores[winnerTeam] + points,
      };
      const finalPlayers = nextPlayers.map((p) =>
        p.team === winnerTeam ? { ...p, score: nextTeamScores[winnerTeam] } : p
      );

      const isMatchWin =
        state.rules.targetScore === 0 ||
        nextTeamScores[winnerTeam] >= state.rules.targetScore;

      return {
        state: {
          ...state,
          status: isMatchWin ? 'match_over' : 'round_over',
          players: finalPlayers,
          chain: nextChain,
          leftEnd: nextLeft,
          rightEnd: nextRight,
          consecutivePasses: 0,
          roundWinnerId: updatedPlayer.id,
          winningTeam: winnerTeam,
          matchWinnerTeam: isMatchWin ? winnerTeam : null,
          lastWinnerPlayerId: updatedPlayer.id,
          teamScores: nextTeamScores,
          lastActionText: `DOMINO! ${updatedPlayer.name} emptied their hand (+${points} pts)!`,
          turnNumber: state.turnNumber + 1,
        },
      };
    }

    const nextIdx = (state.currentPlayerIndex + 1) % nextPlayers.length;
    return {
      state: {
        ...state,
        players: nextPlayers,
        currentPlayerIndex: nextIdx,
        chain: nextChain,
        leftEnd: nextLeft,
        rightEnd: nextRight,
        consecutivePasses: 0,
        lastActionText: `${updatedPlayer.name} played [${tile.left}|${tile.right}]`,
        turnNumber: state.turnNumber + 1,
      },
    };
  }

  if (action.type === 'DRAW_TILE') {
    if (current.id !== action.playerId) return { state, error: 'Not your turn.' };
    if (state.boneyard.length === 0) {
      return { state, error: 'Boneyard is empty.' };
    }
    const nextBoneyard = [...state.boneyard];
    const drawn = nextBoneyard.pop()!;
    const nextPlayers = state.players.map((p, idx) =>
      idx === state.currentPlayerIndex
        ? { ...p, hand: [...p.hand, drawn] }
        : p
    );

    return {
      state: {
        ...state,
        players: nextPlayers,
        boneyard: nextBoneyard,
        lastActionText: `${current.name} drew a tile.`,
      },
    };
  }

  if (action.type === 'PASS_TURN') {
    if (current.id !== action.playerId) return { state, error: 'Not your turn.' };
    if (getPlayableTileIds(state, current.id).length > 0) {
      return { state, error: 'You have a playable tile!' };
    }
    if (state.boneyard.length > 0) {
      return { state, error: 'Draw from the boneyard first.' };
    }

    const nextPasses = state.consecutivePasses + 1;

    // Check for Fermé (all players passed consecutively!)
    if (nextPasses >= state.players.length) {
      const teamPips: Record<'A' | 'B' | 'C', number> = { A: 0, B: 0, C: 0 };
      const activeTeams = Array.from(new Set(state.players.map((p) => p.team)));
      for (const p of state.players) {
        teamPips[p.team] += getHandPips(p.hand);
      }

      activeTeams.sort((a, b) => teamPips[a] - teamPips[b]);
      const lowestTeam = activeTeams[0];
      const isTie = activeTeams.length > 1 && teamPips[activeTeams[0]] === teamPips[activeTeams[1]];

      if (isTie) {
        return {
          state: {
            ...state,
            status: 'round_over',
            consecutivePasses: nextPasses,
            winningTeam: null,
            roundWinnerId: null,
            lastActionText: `FERMÉ! Tied at ${teamPips[lowestTeam]} pips (0 pts).`,
            turnNumber: state.turnNumber + 1,
          },
        };
      }

      const points = state.players
        .filter((p) => p.team !== lowestTeam)
        .reduce((sum, p) => sum + getHandPips(p.hand), 0);

      const nextTeamScores = {
        ...state.teamScores,
        [lowestTeam]: state.teamScores[lowestTeam] + points,
      };
      const finalPlayers = state.players.map((p) =>
        p.team === lowestTeam ? { ...p, score: nextTeamScores[lowestTeam] } : p
      );
      const winnerRep = finalPlayers.find((p) => p.team === lowestTeam)!;
      const isMatchWin =
        state.rules.targetScore === 0 ||
        nextTeamScores[lowestTeam] >= state.rules.targetScore;

      return {
        state: {
          ...state,
          status: isMatchWin ? 'match_over' : 'round_over',
          players: finalPlayers,
          consecutivePasses: nextPasses,
          roundWinnerId: winnerRep.id,
          winningTeam: lowestTeam,
          matchWinnerTeam: isMatchWin ? lowestTeam : null,
          lastWinnerPlayerId: winnerRep.id,
          teamScores: nextTeamScores,
          lastActionText: `FERMÉ! Team ${lowestTeam} had fewest pips (+${points} pts)!`,
          turnNumber: state.turnNumber + 1,
        },
      };
    }

    const nextIdx = (state.currentPlayerIndex + 1) % state.players.length;
    return {
      state: {
        ...state,
        currentPlayerIndex: nextIdx,
        consecutivePasses: nextPasses,
        lastActionText: `${current.name} passed (Ma3andich!).`,
        turnNumber: state.turnNumber + 1,
      },
    };
  }

  return { state, error: 'Unknown action.' };
}

export function getDominoTableView(state: DominoState): DominoTableView {
  return {
    id: state.id,
    status: state.status,
    rules: state.rules,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isAI: p.isAI,
      team: p.team,
      tileCount: p.hand.length,
      score: p.score,
      connected: p.connected,
    })),
    currentPlayerIndex: state.currentPlayerIndex,
    chain: state.chain,
    leftEnd: state.leftEnd,
    rightEnd: state.rightEnd,
    boneyardCount: state.boneyard.length,
    roundNumber: state.roundNumber,
    roundWinnerId: state.roundWinnerId,
    winningTeam: state.winningTeam,
    matchWinnerTeam: state.matchWinnerTeam,
    lastActionText: state.lastActionText,
    turnNumber: state.turnNumber,
    teamScores: state.teamScores,
  };
}

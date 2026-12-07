import { AIDifficulty } from '../engine/types';

export interface DominoTile {
  id: string;
  left: number; // 0..6
  right: number; // 0..6
}

export interface PlacedDomino {
  tile: DominoTile;
  /** Orientation as rendered left-to-right on the chain */
  a: number;
  b: number;
  isDouble: boolean;
}

export type DominoMode = 'teams_2v2' | 'solo_1v1' | 'ffa_3p';

export interface DominoRules {
  mode: DominoMode;
  targetScore: number; // 100 default, or 0 for single round
}

export const DEFAULT_DOMINO_RULES: DominoRules = {
  mode: 'teams_2v2',
  targetScore: 100,
};

export interface DominoPlayer {
  id: string;
  name: string;
  avatar: string;
  isAI: boolean;
  difficulty?: AIDifficulty;
  team: 'A' | 'B' | 'C'; // In 2v2: seats 0,2 = A; seats 1,3 = B
  hand: DominoTile[];
  score: number;
  connected: boolean;
}

export interface DominoPublicPlayer {
  id: string;
  name: string;
  avatar: string;
  isAI: boolean;
  team: 'A' | 'B' | 'C';
  tileCount: number;
  score: number;
  connected: boolean;
}

export type DominoStatus = 'playing' | 'round_over' | 'match_over';

export interface DominoState {
  id: string;
  status: DominoStatus;
  rules: DominoRules;
  players: DominoPlayer[];
  currentPlayerIndex: number;
  chain: PlacedDomino[];
  leftEnd: number | null;
  rightEnd: number | null;
  boneyard: DominoTile[];
  consecutivePasses: number;
  roundNumber: number;
  roundWinnerId: string | null;
  winningTeam: 'A' | 'B' | 'C' | null;
  matchWinnerTeam: 'A' | 'B' | 'C' | null;
  lastWinnerPlayerId: string | null;
  lastActionText: string;
  turnNumber: number;
  teamScores: { A: number; B: number; C: number };
}

export type DominoAction =
  | {
      type: 'PLAY_TILE';
      playerId: string;
      tileId: string;
      side: 'left' | 'right';
    }
  | { type: 'DRAW_TILE'; playerId: string }
  | { type: 'PASS_TURN'; playerId: string }
  | { type: 'NEXT_ROUND' };

export interface DominoTableView {
  id: string;
  status: DominoStatus;
  rules: DominoRules;
  players: DominoPublicPlayer[];
  currentPlayerIndex: number;
  chain: PlacedDomino[];
  leftEnd: number | null;
  rightEnd: number | null;
  boneyardCount: number;
  roundNumber: number;
  roundWinnerId: string | null;
  winningTeam: 'A' | 'B' | 'C' | null;
  matchWinnerTeam: 'A' | 'B' | 'C' | null;
  lastActionText: string;
  turnNumber: number;
  teamScores: { A: number; B: number; C: number };
}

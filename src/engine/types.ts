export type ActiveColor = 'red' | 'blue' | 'green' | 'yellow';
export type CardColor = ActiveColor | 'wild';

export type NumberValue = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type ActionValue = 'skip' | 'reverse' | 'draw2';
export type WildValue = 'wild' | 'wild4';
export type CardValue = NumberValue | ActionValue | WildValue;

export interface Card {
  id: string;
  color: CardColor;
  value: CardValue;
}

export type AIDifficulty = 'easy' | 'normal' | 'hard';

export interface HouseRules {
  stackPlus2: boolean;
  stackPlus4: boolean;
  sevenZero: boolean;
  jumpIn: boolean;
  drawUntilPlayable: boolean;
  startingCards: number;
  winningScore: number; // 0 = single round
}

export const DEFAULT_HOUSE_RULES: HouseRules = {
  stackPlus2: true,
  stackPlus4: false,
  sevenZero: false,
  jumpIn: false,
  drawUntilPlayable: false,
  startingCards: 7,
  winningScore: 0,
};

export interface Player {
  id: string;
  name: string;
  avatar: string;
  isAI: boolean;
  difficulty?: AIDifficulty;
  hand: Card[];
  score: number;
  calledUno: boolean;
  connected: boolean;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: string;
  isAI: boolean;
  difficulty?: AIDifficulty;
  cardCount: number;
  score: number;
  calledUno: boolean;
  connected: boolean;
}

export type GameMode = 'solo' | 'family';
export type GameStatus = 'playing' | 'round_over' | 'match_over';

export interface GameState {
  id: string;
  mode: GameMode;
  status: GameStatus;
  rules: HouseRules;
  players: Player[];
  currentPlayerIndex: number;
  direction: 1 | -1;
  drawPile: Card[];
  discardPile: Card[];
  activeColor: ActiveColor;
  pendingDrawCount: number;
  pendingDrawType: 'draw2' | 'wild4' | null;
  hasDrawnThisTurn: boolean;
  roundNumber: number;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  lastActionText: string;
  turnNumber: number;
  unoVulnerablePlayerId: string | null;
  createdAt: number;
}

export type GameAction =
  | {
      type: 'PLAY_CARD';
      playerId: string;
      cardId: string;
      chosenColor?: ActiveColor;
      targetPlayerId?: string;
    }
  | {
      type: 'DRAW_CARD';
      playerId: string;
    }
  | {
      type: 'PASS_TURN';
      playerId: string;
    }
  | {
      type: 'CALL_UNO';
      playerId: string;
    }
  | {
      type: 'CATCH_UNO';
      catcherId: string;
      targetPlayerId: string;
    }
  | {
      type: 'NEXT_ROUND';
    };

export type GameEventType =
  | 'CARD_PLAYED'
  | 'CARD_DRAWN'
  | 'TURN_SKIPPED'
  | 'DIRECTION_REVERSED'
  | 'DRAW_PENALTY'
  | 'UNO_CALLED'
  | 'UNO_CAUGHT'
  | 'HANDS_SWAPPED'
  | 'HANDS_ROTATED'
  | 'JUMP_IN'
  | 'ROUND_WON'
  | 'MATCH_WON';

export interface GameEvent {
  type: GameEventType;
  playerId?: string;
  targetPlayerId?: string;
  card?: Card;
  count?: number;
  message: string;
}

export interface TableView {
  id: string;
  mode: GameMode;
  status: GameStatus;
  rules: HouseRules;
  players: PublicPlayer[];
  currentPlayerIndex: number;
  direction: 1 | -1;
  topCard: Card;
  recentDiscards: Card[];
  discardCount: number;
  drawCount: number;
  activeColor: ActiveColor;
  pendingDrawCount: number;
  pendingDrawType: 'draw2' | 'wild4' | null;
  hasDrawnThisTurn: boolean;
  roundNumber: number;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  lastActionText: string;
  turnNumber: number;
  unoVulnerablePlayerId: string | null;
}

export interface PlayerView {
  table: TableView;
  myPlayerId: string;
  myHand: Card[];
  playableCardIds: string[];
  canDraw: boolean;
  canPass: boolean;
  canCallUno: boolean;
}

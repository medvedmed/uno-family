import { ActiveColor, Card, CardValue } from './types';

const COLORS: ActiveColor[] = ['red', 'blue', 'green', 'yellow'];
const NON_ZERO_NUMBERS: CardValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const ACTION_VALUES: CardValue[] = ['skip', 'reverse', 'draw2'];

export function createDeck(): Card[] {
  const deck: Card[] = [];
  let seq = 1;

  for (const color of COLORS) {
    deck.push({ id: `c_${seq++}`, color, value: '0' });

    for (const val of NON_ZERO_NUMBERS) {
      deck.push({ id: `c_${seq++}`, color, value: val });
      deck.push({ id: `c_${seq++}`, color, value: val });
    }

    for (const val of ACTION_VALUES) {
      deck.push({ id: `c_${seq++}`, color, value: val });
      deck.push({ id: `c_${seq++}`, color, value: val });
    }
  }

  for (let i = 0; i < 4; i++) {
    deck.push({ id: `c_${seq++}`, color: 'wild', value: 'wild' });
    deck.push({ id: `c_${seq++}`, color: 'wild', value: 'wild4' });
  }

  return deck;
}

export function shuffleDeck<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function drawFromPiles(
  drawPile: Card[],
  discardPile: Card[],
  count: number,
  rng: () => number = Math.random
): { drawn: Card[]; drawPile: Card[]; discardPile: Card[] } {
  let currentDraw = [...drawPile];
  let currentDiscard = [...discardPile];
  const drawn: Card[] = [];

  for (let i = 0; i < count; i++) {
    if (currentDraw.length === 0) {
      if (currentDiscard.length <= 1) {
        break; // No more cards available in either pile
      }
      const topCard = currentDiscard[currentDiscard.length - 1];
      const recyclable = currentDiscard.slice(0, -1);
      currentDraw = shuffleDeck(recyclable, rng);
      currentDiscard = [topCard];
    }
    const card = currentDraw.pop();
    if (card) {
      drawn.push(card);
    }
  }

  return {
    drawn,
    drawPile: currentDraw,
    discardPile: currentDiscard,
  };
}

export function getCardPoints(card: Card): number {
  if (card.value === 'wild' || card.value === 'wild4') return 50;
  if (card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2') return 20;
  return parseInt(card.value, 10) || 0;
}

export function calculateHandPoints(hand: Card[]): number {
  return hand.reduce((sum, card) => sum + getCardPoints(card), 0);
}

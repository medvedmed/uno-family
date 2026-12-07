import React, { useEffect, useRef, useState } from 'react';
import { Hand, Megaphone, Smile } from 'lucide-react';
import { chooseAIMove } from '../engine/ai';
import { applyAction, getPlayerView, getTableView } from '../engine/rules';
import { Card, GameAction, GameEvent, GameState } from '../engine/types';
import { soundFX } from '../utils/sound';
import { SwapTargetModal, WildColorModal } from './GameModals';
import { PlayerReaction, TabletopView } from './TabletopView';
import { UnoCard } from './UnoCard';

interface SoloGameViewProps {
  initialState: GameState;
  humanPlayerId: string;
  isDark: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onStateChange: (state: GameState) => void;
  onMatchFinished: (state: GameState) => void;
  onExit: () => void;
  onRestart: () => void;
}

const HUMAN_EMOJIS = ['😂', '😈', '😭', '🔥', '👏', '😱'];

const QUIPS = {
  attack: ['Sorry not sorry 😈', 'Take that! 🔥', 'Oopsie 😜', 'Special delivery 📦'],
  victim: ['Why me?! 😭', 'Noooo! 💀', 'Brutal 😂', 'Wait till next turn 😤'],
  reverse: ['Right back at ya 🔄', 'Plot twist! 😎', 'Not so fast! ✋'],
  uno: ['UNO baby! 🎉', 'Watch out! 👀', 'Almost done! ⚡'],
  win: ['GG everyone! 🏆', 'Too easy 😎', 'Rematch?! 🔥'],
};

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function playEventSounds(events: GameEvent[]) {
  for (const ev of events) {
    if (ev.type === 'MATCH_WON' || ev.type === 'ROUND_WON') {
      soundFX.playWin();
    } else if (ev.type === 'UNO_CALLED') {
      soundFX.playUno();
    } else if (ev.type === 'DRAW_PENALTY' || ev.type === 'UNO_CAUGHT') {
      soundFX.playPenalty();
    } else if (ev.type === 'TURN_SKIPPED' || ev.type === 'DIRECTION_REVERSED') {
      soundFX.playSpecial();
    } else if (ev.type === 'CARD_PLAYED') {
      soundFX.playCard();
    } else if (ev.type === 'CARD_DRAWN') {
      soundFX.playDraw();
    }
  }
}

export const SoloGameView: React.FC<SoloGameViewProps> = ({
  initialState,
  humanPlayerId,
  isDark,
  soundEnabled,
  onToggleSound,
  onStateChange,
  onMatchFinished,
  onExit,
  onRestart,
}) => {
  const [gameState, setGameState] = useState<GameState>(initialState);
  const [pendingWildCard, setPendingWildCard] = useState<Card | null>(null);
  const [pendingSevenCard, setPendingSevenCard] = useState<Card | null>(null);
  const [reactions, setReactions] = useState<Record<string, PlayerReaction>>({});
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const recordedMatchRef = useRef(false);

  const triggerReaction = (playerId: string, text: string) => {
    const id = Date.now() + Math.random();
    setReactions((prev) => ({ ...prev, [playerId]: { playerId, text, id } }));
    window.setTimeout(() => {
      setReactions((prev) => {
        if (prev[playerId]?.id !== id) return prev;
        const copy = { ...prev };
        delete copy[playerId];
        return copy;
      });
    }, 2600);
  };

  const triggerEventReactions = (events: GameEvent[], stateAfter: GameState) => {
    for (const ev of events) {
      if (ev.type === 'DRAW_PENALTY' && ev.playerId && ev.playerId !== humanPlayerId) {
        triggerReaction(ev.playerId, pick(QUIPS.attack));
      } else if (ev.type === 'TURN_SKIPPED' && ev.playerId && ev.playerId !== humanPlayerId) {
        triggerReaction(ev.playerId, pick(QUIPS.victim));
      } else if (ev.type === 'DIRECTION_REVERSED' && ev.playerId && ev.playerId !== humanPlayerId) {
        triggerReaction(ev.playerId, pick(QUIPS.reverse));
      } else if (ev.type === 'UNO_CALLED' && ev.playerId && ev.playerId !== humanPlayerId) {
        triggerReaction(ev.playerId, pick(QUIPS.uno));
      } else if (ev.type === 'CARD_DRAWN' && (ev.count ?? 0) >= 2 && ev.playerId && ev.playerId !== humanPlayerId) {
        triggerReaction(ev.playerId, pick(QUIPS.victim));
      } else if ((ev.type === 'ROUND_WON' || ev.type === 'MATCH_WON') && ev.playerId) {
        const other = stateAfter.players.find((p) => p.id !== humanPlayerId);
        if (other) triggerReaction(other.id, pick(QUIPS.win));
      }
    }
  };

  const dispatchAction = (action: GameAction) => {
    setGameState((prev) => {
      const res = applyAction(prev, action);
      if (res.error) {
        soundFX.playError();
        return prev;
      }
      playEventSounds(res.events);
      triggerEventReactions(res.events, res.state);
      onStateChange(res.state);
      if (res.state.status === 'match_over' && !recordedMatchRef.current) {
        recordedMatchRef.current = true;
        onMatchFinished(res.state);
      }
      return res.state;
    });
  };

  useEffect(() => {
    if (gameState.status !== 'playing') return;
    const current = gameState.players[gameState.currentPlayerIndex];
    if (!current || !current.isAI) return;

    const timer = window.setTimeout(() => {
      const aiActions = chooseAIMove(gameState, current.id);
      setGameState((prev) => {
        let next = prev;
        const allEvents: GameEvent[] = [];
        for (const act of aiActions) {
          const res = applyAction(next, act);
          if (!res.error) {
            next = res.state;
            allEvents.push(...res.events);
          }
        }
        playEventSounds(allEvents);
        triggerEventReactions(allEvents, next);
        onStateChange(next);
        if (next.status === 'match_over' && !recordedMatchRef.current) {
          recordedMatchRef.current = true;
          onMatchFinished(next);
        }
        return next;
      });
    }, 850);

    return () => clearTimeout(timer);
  }, [gameState, onMatchFinished, onStateChange]);

  const table = getTableView(gameState);
  const playerView = getPlayerView(gameState, humanPlayerId);
  if (!playerView) return null;

  const { myHand, playableCardIds, canDraw, canPass, canCallUno } = playerView;
  const me = table.players.find((p) => p.id === humanPlayerId);
  const isMyTurn =
    table.status === 'playing' &&
    table.players[table.currentPlayerIndex]?.id === humanPlayerId;
  const myReaction = reactions[humanPlayerId];

  const handleCardClick = (card: Card) => {
    if (!playableCardIds.includes(card.id)) return;
    if (card.color === 'wild') {
      setPendingWildCard(card);
      return;
    }
    if (gameState.rules.sevenZero && card.value === '7' && myHand.length > 1) {
      if (gameState.players.length === 2) {
        const other = gameState.players.find((p) => p.id !== humanPlayerId);
        dispatchAction({
          type: 'PLAY_CARD',
          playerId: humanPlayerId,
          cardId: card.id,
          targetPlayerId: other?.id,
        });
      } else {
        setPendingSevenCard(card);
      }
      return;
    }
    dispatchAction({
      type: 'PLAY_CARD',
      playerId: humanPlayerId,
      cardId: card.id,
    });
  };

  return (
    <div
      className={`h-dvh w-screen overflow-hidden touch-none flex flex-col ${
        isDark ? 'felt-dark' : 'felt-light'
      } wood-rim`}
    >
      {/* Spacious Virtual Tabletop */}
      <div className="flex-1 min-h-0">
        <TabletopView
          table={table}
          isDark={isDark}
          soundEnabled={soundEnabled}
          onToggleSound={onToggleSound}
          onExit={onExit}
          excludePlayerId={humanPlayerId}
          compact
          reactions={reactions}
          canDraw={canDraw}
          highlightDraw={canDraw && playableCardIds.length === 0}
          onDrawClick={() =>
            dispatchAction({ type: 'DRAW_CARD', playerId: humanPlayerId })
          }
          onNextRound={() => dispatchAction({ type: 'NEXT_ROUND' })}
          onPlayAgain={() => {
            recordedMatchRef.current = false;
            onRestart();
          }}
          onCatchUno={(targetId) =>
            dispatchAction({
              type: 'CATCH_UNO',
              catcherId: humanPlayerId,
              targetPlayerId: targetId,
            })
          }
        />
      </div>

      {/* Bottom Integrated Player Hand + Emoji Reactions */}
      <div className="shrink-0 px-3 sm:px-6 pt-1.5 pb-3 bg-gradient-to-t from-black/75 via-black/40 to-transparent">
        <div className="max-w-4xl mx-auto">
          {/* Quick Emoji Reaction Picker */}
          {showEmojiBar && (
            <div className="flex items-center gap-1.5 mb-2">
              {HUMAN_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    soundFX.playTap();
                    triggerReaction(humanPlayerId, em);
                    setShowEmojiBar(false);
                  }}
                  className="btn-3d px-2.5 py-1 rounded-full bg-white/95 text-lg shadow-lg cursor-pointer hover:scale-110"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Player Status + Action Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="relative flex items-center gap-1.5">
              {myReaction && (
                <div
                  key={myReaction.id}
                  className="animate-uno-shout absolute -top-9 left-2 px-3 py-1 rounded-2xl bg-white text-slate-900 text-sm font-black shadow-xl"
                >
                  {myReaction.text}
                </div>
              )}

              <div
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-md border transition-all ${
                  isMyTurn
                    ? 'bg-amber-400 text-slate-950 border-white font-black shadow-[0_0_20px_rgba(251,191,36,0.5)]'
                    : 'bg-black/45 text-white border-white/15 font-bold'
                }`}
              >
                <span className="text-lg leading-none">{me?.avatar}</span>
                <span className="text-xs sm:text-sm">
                  {isMyTurn ? 'Your Turn!' : me?.name}
                </span>
                {table.rules.winningScore > 0 && (
                  <span className="text-[11px] opacity-75">• {me?.score ?? 0}p</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowEmojiBar((v) => !v)}
                aria-label="Send reaction emoji"
                className="btn-3d p-2 rounded-full bg-black/45 hover:bg-black/60 text-amber-300 border border-white/15 cursor-pointer"
              >
                <Smile className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {canDraw && (
                <button
                  type="button"
                  onClick={() =>
                    dispatchAction({ type: 'DRAW_CARD', playerId: humanPlayerId })
                  }
                  className={`btn-3d flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-black shadow-lg border-b-4 cursor-pointer ${
                    playableCardIds.length === 0
                      ? 'bg-amber-400 hover:bg-amber-300 border-amber-600 text-slate-950 animate-bounce'
                      : 'bg-blue-600 hover:bg-blue-500 border-blue-800 text-white'
                  }`}
                >
                  <Hand className="w-4 h-4" />
                  <span>
                    {table.pendingDrawCount > 0
                      ? `Draw +${table.pendingDrawCount}`
                      : 'Draw'}
                  </span>
                </button>
              )}

              {canPass && (
                <button
                  type="button"
                  onClick={() =>
                    dispatchAction({ type: 'PASS_TURN', playerId: humanPlayerId })
                  }
                  className="btn-3d px-3.5 py-2 rounded-2xl bg-slate-700 hover:bg-slate-600 border-b-4 border-slate-900 text-white text-xs sm:text-sm font-black shadow-lg cursor-pointer"
                >
                  Pass
                </button>
              )}

              <button
                type="button"
                disabled={!canCallUno}
                onClick={() =>
                  dispatchAction({ type: 'CALL_UNO', playerId: humanPlayerId })
                }
                className={`btn-3d flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-black shadow-lg transition-all ${
                  canCallUno
                    ? 'bg-gradient-to-r from-red-500 to-amber-500 border-b-4 border-red-800 text-white animate-pulse cursor-pointer'
                    : 'bg-black/35 text-white/35 border border-white/10 cursor-not-allowed'
                }`}
              >
                <Megaphone className="w-4 h-4" />
                <span>UNO!</span>
              </button>
            </div>
          </div>

          {/* Fanned, Overlapping Card Hand */}
          <div className="hand-scroll flex items-end justify-start sm:justify-center -space-x-5 sm:-space-x-3 overflow-x-auto pt-5 pb-1 px-4">
            {myHand.map((card, i) => {
              const playable = playableCardIds.includes(card.id);
              const mid = (myHand.length - 1) / 2;
              const tilt = myHand.length <= 12 ? (i - mid) * 1.4 : 0;
              return (
                <UnoCard
                  key={card.id}
                  card={card}
                  size="md"
                  playable={playable}
                  dimmed={!playable}
                  style={{ transform: `rotate(${tilt}deg)` }}
                  onClick={playable ? () => handleCardClick(card) : undefined}
                />
              );
            })}
          </div>
        </div>
      </div>

      <WildColorModal
        open={Boolean(pendingWildCard)}
        onSelect={(color) => {
          if (!pendingWildCard) return;
          dispatchAction({
            type: 'PLAY_CARD',
            playerId: humanPlayerId,
            cardId: pendingWildCard.id,
            chosenColor: color,
          });
          setPendingWildCard(null);
        }}
        onCancel={() => setPendingWildCard(null)}
      />

      <SwapTargetModal
        open={Boolean(pendingSevenCard)}
        players={table.players}
        myPlayerId={humanPlayerId}
        onSelect={(targetId) => {
          if (!pendingSevenCard) return;
          dispatchAction({
            type: 'PLAY_CARD',
            playerId: humanPlayerId,
            cardId: pendingSevenCard.id,
            targetPlayerId: targetId,
          });
          setPendingSevenCard(null);
        }}
        onCancel={() => setPendingSevenCard(null)}
      />
    </div>
  );
};

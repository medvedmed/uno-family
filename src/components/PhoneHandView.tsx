import React, { useState } from 'react';
import { LogOut, Hand, Megaphone, AlertTriangle, Wifi, WifiOff } from 'lucide-react';
import { ActiveColor, Card, GameAction, PlayerView } from '../engine/types';
import { TransportStatus } from '../network/transport';
import { UnoCard } from './UnoCard';
import { SwapTargetModal, WildColorModal } from './GameModals';
import { WinCelebration } from './WinCelebration';

interface PhoneHandViewProps {
  view: PlayerView;
  connectionStatus?: TransportStatus;
  onAction: (action: GameAction) => void;
  onExit: () => void;
  isDark: boolean;
}

const COLOR_PILL: Record<ActiveColor, string> = {
  red: 'bg-rose-500 text-white',
  blue: 'bg-blue-500 text-white',
  green: 'bg-emerald-500 text-white',
  yellow: 'bg-amber-400 text-slate-950',
};

export const PhoneHandView: React.FC<PhoneHandViewProps> = ({
  view,
  connectionStatus = 'connected',
  onAction,
  onExit,
  isDark,
}) => {
  const [pendingWildCard, setPendingWildCard] = useState<Card | null>(null);
  const [pendingSevenCard, setPendingSevenCard] = useState<Card | null>(null);

  const { table, myPlayerId, myHand, playableCardIds, canDraw, canPass, canCallUno } = view;
  const me = table.players.find((p) => p.id === myPlayerId);
  const currentPlayer = table.players[table.currentPlayerIndex];
  const isMyTurn = table.status === 'playing' && currentPlayer?.id === myPlayerId;
  const vulnerablePlayer = table.players.find(
    (p) => p.id === table.unoVulnerablePlayerId && p.id !== myPlayerId
  );

  const handleCardClick = (card: Card) => {
    if (!playableCardIds.includes(card.id)) return;

    if (card.color === 'wild') {
      setPendingWildCard(card);
      return;
    }

    if (table.rules.sevenZero && card.value === '7' && myHand.length > 1) {
      if (table.players.length === 2) {
        const other = table.players.find((p) => p.id !== myPlayerId);
        onAction({
          type: 'PLAY_CARD',
          playerId: myPlayerId,
          cardId: card.id,
          targetPlayerId: other?.id,
        });
      } else {
        setPendingSevenCard(card);
      }
      return;
    }

    onAction({
      type: 'PLAY_CARD',
      playerId: myPlayerId,
      cardId: card.id,
    });
  };

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-between ${
        isDark ? 'felt-dark text-white' : 'felt-light text-white'
      } wood-rim`}
    >
      <WinCelebration active={table.status === 'round_over' || table.status === 'match_over'} />

      {/* Top Header */}
      <header className="flex items-center justify-between px-4 py-3 bg-black/35 backdrop-blur-md border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <span className="text-2xl">{me?.avatar}</span>
          <div>
            <div className="font-black text-sm leading-tight">{me?.name}</div>
            <div className="text-xs text-white/75">{me?.score ?? 0} pts • R{table.roundNumber}</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
              connectionStatus === 'connected'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {connectionStatus === 'connected' ? (
              <Wifi className="w-3.5 h-3.5" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" />
            )}
            <span>{connectionStatus === 'connected' ? 'Synced' : 'Reconnecting'}</span>
          </span>
          <button
            type="button"
            onClick={onExit}
            className="btn-3d p-2 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 cursor-pointer"
            aria-label="Leave game"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Center Status & Active Card Preview */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-4 gap-5">
        <div
          className={`w-full max-w-md rounded-3xl p-4 flex items-center justify-between gap-4 backdrop-blur-md border transition-all ${
            isMyTurn
              ? 'bg-amber-400/20 border-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.35)]'
              : 'bg-black/40 border-white/15'
          }`}
        >
          <div className="flex-1 min-w-0">
            <div
              className={`text-xs uppercase tracking-wider font-black ${
                isMyTurn ? 'text-amber-300' : 'text-white/65'
              }`}
            >
              {isMyTurn ? 'Your Turn!' : `${currentPlayer?.avatar} ${currentPlayer?.name}'s Turn`}
            </div>
            <div className="font-bold text-sm mt-1 truncate text-white">
              {table.lastActionText}
            </div>
            <div className="flex items-center gap-2 mt-2.5">
              <span
                className={`px-3 py-0.5 rounded-full text-xs font-black uppercase shadow ${
                  COLOR_PILL[table.activeColor]
                }`}
              >
                {table.activeColor}
              </span>
              {table.pendingDrawCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-600 text-white text-xs font-black animate-pulse">
                  <AlertTriangle className="w-3 h-3" /> +{table.pendingDrawCount}
                </span>
              )}
            </div>
          </div>

          <UnoCard card={table.topCard} size="sm" />
        </div>

        {/* Tactile 3D Action Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3 w-full max-w-md">
          {canDraw && (
            <button
              type="button"
              onClick={() => onAction({ type: 'DRAW_CARD', playerId: myPlayerId })}
              className={`btn-3d flex-1 min-w-[140px] flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl font-black shadow-lg border-b-4 cursor-pointer ${
                playableCardIds.length === 0
                  ? 'bg-amber-400 hover:bg-amber-300 border-amber-600 text-slate-950 animate-bounce'
                  : 'bg-blue-600 hover:bg-blue-500 border-blue-800 text-white'
              }`}
            >
              <Hand className="w-5 h-5" />
              <span>
                {table.pendingDrawCount > 0
                  ? `Draw +${table.pendingDrawCount}`
                  : 'Draw Card'}
              </span>
            </button>
          )}

          {canPass && (
            <button
              type="button"
              onClick={() => onAction({ type: 'PASS_TURN', playerId: myPlayerId })}
              className="btn-3d flex-1 min-w-[140px] py-3.5 px-5 rounded-2xl bg-slate-700 hover:bg-slate-600 border-b-4 border-slate-900 text-white font-black shadow-lg cursor-pointer"
            >
              Pass Turn
            </button>
          )}

          <button
            type="button"
            disabled={!canCallUno}
            onClick={() => onAction({ type: 'CALL_UNO', playerId: myPlayerId })}
            className={`btn-3d py-3.5 px-6 rounded-2xl font-black shadow-lg transition-all flex items-center gap-2 ${
              canCallUno
                ? 'bg-gradient-to-r from-red-500 to-amber-500 border-b-4 border-red-800 text-white animate-pulse cursor-pointer'
                : 'bg-black/35 text-white/35 border border-white/10 cursor-not-allowed'
            }`}
          >
            <Megaphone className="w-5 h-5" />
            <span>UNO!</span>
          </button>

          {vulnerablePlayer && (
            <button
              type="button"
              onClick={() =>
                onAction({
                  type: 'CATCH_UNO',
                  catcherId: myPlayerId,
                  targetPlayerId: vulnerablePlayer.id,
                })
              }
              className="btn-3d w-full py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 text-slate-950 font-black shadow-lg animate-bounce cursor-pointer"
            >
              Catch {vulnerablePlayer.name} (Forgot UNO)!
            </button>
          )}
        </div>
      </main>

      {/* Fanned Private Player Hand */}
      <section className="w-full px-3 pt-3 pb-6 bg-gradient-to-t from-black/75 via-black/45 to-transparent">
        <div className="flex items-center justify-between px-3 mb-1">
          <span className="text-xs font-black uppercase tracking-wider text-white/75">
            Your Hand ({myHand.length})
          </span>
          {playableCardIds.length > 0 && (
            <span className="text-xs font-black text-emerald-300">
              {playableCardIds.length} playable
            </span>
          )}
        </div>

        <div className="hand-scroll flex items-end justify-start sm:justify-center -space-x-5 sm:-space-x-3 overflow-x-auto pt-6 pb-2 px-4">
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
      </section>

      <WildColorModal
        open={Boolean(pendingWildCard)}
        onSelect={(color) => {
          if (!pendingWildCard) return;
          onAction({
            type: 'PLAY_CARD',
            playerId: myPlayerId,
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
        myPlayerId={myPlayerId}
        onSelect={(targetId) => {
          if (!pendingSevenCard) return;
          onAction({
            type: 'PLAY_CARD',
            playerId: myPlayerId,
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

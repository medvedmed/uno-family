import React from 'react';
import {
  Volume2,
  VolumeX,
  LogOut,
  AlertTriangle,
  Trophy,
  Sparkles,
} from 'lucide-react';
import { ActiveColor, PublicPlayer, TableView } from '../engine/types';
import { UnoCard, UnoCardBack } from './UnoCard';
import { WinCelebration } from './WinCelebration';

export interface PlayerReaction {
  playerId: string;
  text: string;
  id: number;
}

interface TabletopViewProps {
  table: TableView;
  isDark: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onExit: () => void;
  onNextRound?: () => void;
  onPlayAgain?: () => void;
  onCatchUno?: (targetPlayerId: string) => void;
  onDrawClick?: () => void;
  canDraw?: boolean;
  highlightDraw?: boolean;
  excludePlayerId?: string;
  roomCode?: string;
  compact?: boolean;
  reactions?: Record<string, PlayerReaction>;
}

const COLOR_BADGE: Record<ActiveColor, { bg: string; glow: string; label: string }> = {
  red: {
    bg: 'bg-rose-600',
    glow: 'shadow-[0_0_90px_rgba(255,255,255,0.28)]',
    label: 'Red',
  },
  blue: {
    bg: 'bg-sky-500',
    glow: 'shadow-[0_0_90px_rgba(56,189,248,0.55)]',
    label: 'Blue',
  },
  green: {
    bg: 'bg-emerald-500',
    glow: 'shadow-[0_0_90px_rgba(52,211,153,0.55)]',
    label: 'Green',
  },
  yellow: {
    bg: 'bg-amber-400 text-slate-900',
    glow: 'shadow-[0_0_90px_rgba(253,224,71,0.55)]',
    label: 'Yellow',
  },
};

function getCenterCallout(table: TableView): string | null {
  const txt = table.lastActionText;
  if (txt.includes('shouted UNO')) return 'UNO!';
  if (txt.includes('JUMPED IN')) return 'JUMP IN!';
  if (txt.includes('skipped')) return 'SKIP!';
  if (txt.includes('reversed') || txt.includes('Play again')) return 'REVERSE!';
  if (table.pendingDrawCount > 0) return `+${table.pendingDrawCount}!`;
  return null;
}

function getSeatPositionClass(index: number, total: number, hasBottomHuman: boolean): string {
  if (hasBottomHuman) {
    if (total === 1) return 'top-10 left-1/2 -translate-x-1/2';
    if (total === 2) {
      return index === 0
        ? 'top-10 left-1/2 -translate-x-1/2'
        : 'top-[46%] -translate-y-1/2 right-2 sm:right-8';
    }
    if (total === 3) {
      if (index === 0) return 'top-10 left-1/2 -translate-x-1/2';
      if (index === 1) return 'top-[44%] -translate-y-1/2 right-2 sm:right-8';
      return 'bottom-10 left-2 sm:left-8';
    }
    if (total === 4) {
      if (index === 0) return 'top-10 left-[44%] -translate-x-1/2';
      if (index === 1) return 'top-14 right-2 sm:right-8';
      if (index === 2) return 'bottom-10 right-2 sm:right-8';
      return 'bottom-10 left-2 sm:left-8';
    }
    const map5 = [
      'bottom-8 left-2 sm:left-8',
      'top-10 left-[44%] -translate-x-1/2',
      'top-10 right-2 sm:right-8',
      'top-[48%] -translate-y-1/2 right-2 sm:right-8',
      'bottom-8 right-2 sm:right-8',
    ];
    return map5[index % 5];
  }

  if (total === 2) {
    return index === 0 ? 'bottom-8 left-1/2 -translate-x-1/2' : 'top-10 left-1/2 -translate-x-1/2';
  }
  if (total === 3) {
    if (index === 0) return 'bottom-8 left-1/2 -translate-x-1/2';
    if (index === 1) return 'top-10 left-1/2 -translate-x-1/2';
    return 'top-1/2 -translate-y-1/2 right-3 sm:right-10';
  }
  if (total === 4) {
    if (index === 0) return 'bottom-8 left-1/2 -translate-x-1/2';
    if (index === 1) return 'bottom-16 left-2 sm:left-8';
    if (index === 2) return 'top-10 left-1/2 -translate-x-1/2';
    return 'top-1/2 -translate-y-1/2 right-2 sm:right-8';
  }
  if (total === 5) {
    const map = [
      'bottom-8 left-1/2 -translate-x-1/2',
      'bottom-16 left-2 sm:left-8',
      'top-10 left-[46%] -translate-x-1/2',
      'top-14 right-3 sm:right-10',
      'bottom-16 right-2 sm:right-8',
    ];
    return map[index % 5];
  }
  const map6 = [
    'bottom-8 left-1/2 -translate-x-1/2',
    'bottom-16 left-2 sm:left-8',
    'top-10 left-[44%] -translate-x-1/2',
    'top-14 right-3 sm:right-10',
    'top-1/2 -translate-y-1/2 right-2 sm:right-8',
    'bottom-16 right-2 sm:right-8',
  ];
  return map6[index % 6];
}

export const TabletopView: React.FC<TabletopViewProps> = ({
  table,
  isDark,
  soundEnabled,
  onToggleSound,
  onExit,
  onNextRound,
  onPlayAgain,
  onCatchUno,
  onDrawClick,
  canDraw = false,
  highlightDraw = false,
  excludePlayerId,
  roomCode,
  compact = false,
  reactions = {},
}) => {
  const activeColorStyle = COLOR_BADGE[table.activeColor];
  const currentPlayer = table.players[table.currentPlayerIndex];
  const roundWinner = table.players.find((p) => p.id === table.roundWinnerId);
  const matchWinner = table.players.find((p) => p.id === table.matchWinnerId);
  const vulnerablePlayer = table.players.find(
    (p) => p.id === table.unoVulnerablePlayerId
  );

  const visibleSeats: PublicPlayer[] = excludePlayerId
    ? table.players.filter((p) => p.id !== excludePlayerId)
    : table.players;

  const callout = getCenterCallout(table);
  const isGameOver = table.status === 'round_over' || table.status === 'match_over';

  return (
    <div
      className={`relative w-full h-full min-h-0 flex flex-col justify-between overflow-hidden ${
        isDark ? 'felt-dark' : 'felt-light'
      } ${compact ? 'p-2.5 sm:p-4' : 'wood-rim p-3 sm:p-5'}`}
    >
      <WinCelebration active={isGameOver} />

      {/* Top HUD Bar */}
      <div className="relative z-20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onExit}
            className="btn-3d flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/35 hover:bg-black/50 text-white text-xs font-bold backdrop-blur-md border border-white/15 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Menu</span>
          </button>

          {roomCode && (
            <div className="px-3 py-1.5 rounded-full bg-black/35 text-white text-xs font-bold backdrop-blur-md border border-white/15">
              Room <span className="text-amber-300 tracking-wider">{roomCode}</span>
            </div>
          )}

          {table.rules.winningScore > 0 && (
            <div className="px-3 py-1.5 rounded-full bg-black/35 text-white/90 text-xs font-bold backdrop-blur-md border border-white/15">
              R{table.roundNumber} • {table.rules.winningScore}pt
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          aria-label="Toggle sound"
          className="btn-3d p-2 rounded-full bg-black/35 hover:bg-black/50 text-white backdrop-blur-md border border-white/15 cursor-pointer"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>
      </div>

      {/* Top-Left Corner 3D Stacked Draw Deck */}
      <div className="absolute top-12 left-3 sm:top-14 sm:left-7 z-20 flex flex-col items-center gap-1 -rotate-12">
        <div className="relative">
          <div className="absolute top-1.5 left-1.5 opacity-80 pointer-events-none">
            <UnoCardBack size="sm" />
          </div>
          <div className="absolute top-0.5 left-0.5 opacity-90 pointer-events-none">
            <UnoCardBack size="sm" />
          </div>
          <UnoCardBack
            size="sm"
            onClick={canDraw && onDrawClick ? onDrawClick : undefined}
            highlight={canDraw && highlightDraw}
            label={canDraw ? 'DRAW' : 'UNO'}
          />
        </div>
        <span className="px-2 py-0.5 rounded-full bg-black/55 text-white text-[10px] font-black rotate-12">
          {table.drawCount}
        </span>
      </div>

      {/* Opponent Portraits + Fanned Card-Backs */}
      {visibleSeats.map((player, seatIdx) => {
        const idx = table.players.findIndex((p) => p.id === player.id);
        const isTurn = table.status === 'playing' && idx === table.currentPlayerIndex;
        const isUno = player.cardCount === 1 && player.calledUno;
        const isVulnerable = table.unoVulnerablePlayerId === player.id;
        const posClass = getSeatPositionClass(
          seatIdx,
          visibleSeats.length,
          Boolean(excludePlayerId)
        );
        const reaction = reactions[player.id];
        const fanCount = Math.min(6, player.cardCount);

        return (
          <div
            key={player.id}
            className={`absolute z-20 ${posClass} flex flex-col items-center`}
          >
            {reaction && (
              <div
                key={reaction.id}
                className="animate-uno-shout mb-1 px-2.5 py-0.5 rounded-full bg-white text-slate-900 text-[11px] sm:text-xs font-black shadow-xl whitespace-nowrap"
              >
                {reaction.text}
              </div>
            )}

            {/* UNO Ultimate Style Nameplate + Portrait + Count Box */}
            <div className="flex items-center gap-1.5">
              <div
                className={[
                  'w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center text-2xl shadow-lg transition-all duration-300 bg-slate-900/80',
                  isTurn
                    ? 'ring-3 ring-amber-300 shadow-[0_0_24px_rgba(253,224,71,0.85)] scale-110'
                    : 'ring-2 ring-white/50',
                  !player.connected ? 'opacity-60' : '',
                ].join(' ')}
              >
                {player.avatar}
              </div>

              <div className="flex flex-col">
                <div className="px-2 py-0.5 rounded bg-sky-600/90 border border-white/40 text-white text-[10px] sm:text-xs font-black tracking-tight shadow truncate max-w-[78px]">
                  {player.name}
                </div>
                <div className="mt-0.5 flex items-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-white text-slate-900 text-[10px] font-black shadow leading-none">
                    {player.cardCount}
                  </span>
                  {isUno && (
                    <span className="animate-uno-shout px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black shadow leading-none">
                      UNO!
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Real Fanned Card-Backs */}
            <div className="flex items-center justify-center -space-x-6 mt-1 pointer-events-none">
              {Array.from({ length: fanCount }).map((_, i) => {
                const mid = (fanCount - 1) / 2;
                const angle = (i - mid) * 7;
                return (
                  <div key={i} style={{ transform: `rotate(${angle}deg)` }}>
                    <UnoCardBack size="xs" />
                  </div>
                );
              })}
            </div>

            {isVulnerable && onCatchUno && (
              <button
                type="button"
                onClick={() => onCatchUno(player.id)}
                className="mt-1 px-2 py-0.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-black shadow animate-bounce cursor-pointer"
              >
                Catch!
              </button>
            )}
          </div>
        );
      })}

      {/* Center Play Spotlight: Swirling Arrows + Discard Pile */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center">
        <div
          className={`relative flex flex-col items-center justify-center w-56 h-56 sm:w-72 sm:h-72 rounded-full transition-shadow duration-500 ${activeColorStyle.glow}`}
        >
          {/* Curved Swirling Direction Arrows (SVG) */}
          <svg
            viewBox="0 0 200 200"
            className={`absolute inset-0 w-full h-full pointer-events-none opacity-45 ${
              table.direction === 1 ? 'animate-spin-cw' : 'animate-spin-ccw scale-x-[-1]'
            }`}
          >
            <path
              d="M 45 55 A 72 72 0 0 1 155 55"
              fill="none"
              stroke="#fef08a"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <polygon points="164,66 164,38 140,56" fill="#fef08a" />
            <path
              d="M 155 145 A 72 72 0 0 1 45 145"
              fill="none"
              stroke="#fef08a"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <polygon points="36,134 36,162 60,144" fill="#fef08a" />
          </svg>

          {/* Discard Pile */}
          <div className="relative z-10">
            {table.recentDiscards.slice(0, -1).map((c, idx) => (
              <div
                key={c.id}
                className="absolute inset-0 pointer-events-none opacity-85"
                style={{
                  transform: `rotate(${(idx - 1) * 14}deg) translate(${idx * 3}px, ${idx * 2}px)`,
                }}
              >
                <UnoCard card={c} size="lg" />
              </div>
            ))}
            <div
              key={`${table.topCard.id}_${table.turnNumber}`}
              className="animate-card-in relative rotate-3"
            >
              <UnoCard card={table.topCard} size="lg" />
            </div>

            {callout && (
              <div
                key={`burst_${table.turnNumber}_${callout}`}
                className="animate-action-burst pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap px-4 py-1 rounded-full bg-amber-300 text-slate-950 font-black text-sm shadow-xl border-2 border-white z-20"
              >
                {callout}
              </div>
            )}
          </div>

          {/* Active Color + Stack Pill */}
          <div className="relative z-10 mt-3 flex items-center gap-2">
            <div
              className={`px-4 py-1 rounded-full font-black text-xs text-white shadow-lg ring-2 ring-white/80 ${activeColorStyle.bg}`}
            >
              {activeColorStyle.label}
            </div>

            {table.pendingDrawCount > 0 && (
              <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 text-white text-xs font-black shadow animate-pulse ring-2 ring-white/70">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>+{table.pendingDrawCount}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Live Announcement */}
      <div className="relative z-10 flex items-center justify-center gap-2 pb-1">
        <div className="px-4 py-1 rounded-full bg-black/45 backdrop-blur-md text-white text-xs font-bold text-center shadow border border-white/15 truncate max-w-[92%]">
          {table.status === 'playing' && currentPlayer
            ? `${currentPlayer.avatar} ${table.lastActionText}`
            : table.lastActionText}
        </div>
        {vulnerablePlayer && !excludePlayerId && (
          <div className="px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-black animate-pulse shrink-0">
            Catch {vulnerablePlayer.name}!
          </div>
        )}
      </div>

      {/* Round Over / Match Over Overlay */}
      {isGameOver && (
        <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-white/15 rounded-3xl p-6 sm:p-8 max-w-md w-full text-center shadow-2xl">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-400/20 text-amber-300 mb-4">
              {table.status === 'match_over' ? (
                <Trophy className="w-9 h-9" />
              ) : (
                <Sparkles className="w-9 h-9" />
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white mb-1">
              {table.status === 'match_over'
                ? `${matchWinner?.avatar} ${matchWinner?.name} Wins!`
                : `${roundWinner?.avatar} ${roundWinner?.name} Won Round ${table.roundNumber}!`}
            </h2>
            <p className="text-sm text-slate-300 mb-5">{table.lastActionText}</p>

            {table.rules.winningScore > 0 && (
              <div className="space-y-2 mb-6 text-left">
                {[...table.players]
                  .sort((a, b) => b.score - a.score)
                  .map((p, i) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-800/90 text-white"
                    >
                      <span className="flex items-center gap-2.5 font-bold">
                        <span className="text-xs text-slate-400 w-4">#{i + 1}</span>
                        <span className="text-xl">{p.avatar}</span>
                        <span>{p.name}</span>
                      </span>
                      <span className="font-black text-amber-300">{p.score} pts</span>
                    </div>
                  ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              {table.status === 'round_over' && onNextRound && (
                <button
                  type="button"
                  onClick={onNextRound}
                  className="btn-3d flex-1 py-3.5 px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-white font-black text-base shadow-lg cursor-pointer"
                >
                  Start Round {table.roundNumber + 1}
                </button>
              )}
              {table.status === 'match_over' && onPlayAgain && (
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="btn-3d flex-1 py-3.5 px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-white font-black text-base shadow-lg cursor-pointer"
                >
                  Play Again
                </button>
              )}
              <button
                type="button"
                onClick={onExit}
                className="btn-3d flex-1 py-3.5 px-5 rounded-2xl bg-slate-700 hover:bg-slate-600 border-b-4 border-slate-900 text-white font-bold text-base cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

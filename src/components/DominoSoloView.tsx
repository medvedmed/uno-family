import React, { useEffect, useState } from 'react';
import { LogOut, Volume2, VolumeX, Trophy, Sparkles, SkipForward, Layers } from 'lucide-react';
import { chooseDominoAIMove } from '../domino/ai';
import {
  applyDominoAction,
  getDominoTableView,
  getPlayableSides,
  getPlayableTileIds,
} from '../domino/rules';
import { DominoAction, DominoState, DominoTile } from '../domino/types';
import { soundFX } from '../utils/sound';
import { DominoTileView } from './DominoTile';
import { WinCelebration } from './WinCelebration';

interface DominoSoloViewProps {
  initialState: DominoState;
  humanPlayerId: string;
  isDark: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onExit: () => void;
  onRestart: () => void;
}

function getChainScale(tileCount: number): number {
  if (tileCount <= 5) return 1;
  if (tileCount <= 10) return 0.9;
  if (tileCount <= 15) return 0.78;
  if (tileCount <= 20) return 0.68;
  return 0.58;
}

export const DominoSoloView: React.FC<DominoSoloViewProps> = ({
  initialState,
  humanPlayerId,
  soundEnabled,
  onToggleSound,
  onExit,
  onRestart,
}) => {
  const [state, setState] = useState<DominoState>(initialState);
  const [selectedTile, setSelectedTile] = useState<DominoTile | null>(null);

  const dispatch = (action: DominoAction) => {
    setState((prev) => {
      const res = applyDominoAction(prev, action);
      if (res.error) {
        soundFX.playError();
        return prev;
      }
      if (res.state.status === 'round_over' || res.state.status === 'match_over') {
        soundFX.playWin();
      } else if (action.type === 'PLAY_TILE') {
        soundFX.playCard();
      } else if (action.type === 'DRAW_TILE') {
        soundFX.playDraw();
      } else {
        soundFX.playTap();
      }
      return res.state;
    });
    setSelectedTile(null);
  };

  useEffect(() => {
    if (state.status !== 'playing') return;
    const current = state.players[state.currentPlayerIndex];
    if (!current || !current.isAI) return;

    const timer = window.setTimeout(() => {
      const aiMove = chooseDominoAIMove(state, current.id);
      dispatch(aiMove);
    }, 750);

    return () => clearTimeout(timer);
  }, [state]);

  const table = getDominoTableView(state);
  const me = state.players.find((p) => p.id === humanPlayerId)!;
  const current = table.players[table.currentPlayerIndex];
  const isMyTurn = table.status === 'playing' && current?.id === humanPlayerId;
  const playableIds = getPlayableTileIds(state, humanPlayerId);
  const opponents = table.players.filter((p) => p.id !== humanPlayerId);
  const selectedSides = selectedTile ? getPlayableSides(selectedTile, state) : [];
  const isGameOver = table.status === 'round_over' || table.status === 'match_over';

  const handleTileTap = (tile: DominoTile) => {
    if (!isMyTurn || !playableIds.includes(tile.id)) return;
    const sides = getPlayableSides(tile, state);
    if (sides.length === 1) {
      dispatch({
        type: 'PLAY_TILE',
        playerId: humanPlayerId,
        tileId: tile.id,
        side: sides[0],
      });
    } else if (sides.length === 2) {
      setSelectedTile((prev) => (prev?.id === tile.id ? null : tile));
    }
  };

  // Position opponents around the perimeter of the felt table (Left, Top, Right)
  const getPerimeterPos = (idx: number, total: number) => {
    if (total === 1) {
      return 'top-2.5 left-1/2 -translate-x-1/2';
    }
    if (total === 2) {
      return idx === 0
        ? 'top-1/2 -translate-y-1/2 left-2 sm:left-4'
        : 'top-1/2 -translate-y-1/2 right-2 sm:right-4';
    }
    // 2v2: Left opponent, Top Partner, Right opponent
    if (idx === 0) return 'top-1/2 -translate-y-1/2 left-2 sm:left-4';
    if (idx === 1) return 'top-2.5 left-1/2 -translate-x-1/2';
    return 'top-1/2 -translate-y-1/2 right-2 sm:right-4';
  };

  const chainScale = getChainScale(table.chain.length);

  return (
    <div className="h-dvh w-screen overflow-hidden touch-none table-walnut-bg flex flex-col justify-between select-none">
      <WinCelebration active={isGameOver} />

      {/* Minimal Top Bar */}
      <header className="shrink-0 flex items-center justify-between px-3 py-2 z-20">
        <button
          type="button"
          onClick={onExit}
          className="btn-3d flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white/90 text-xs font-bold border border-white/10 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Menu</span>
        </button>

        <div className="px-3.5 py-1 rounded-full bg-black/45 text-white text-xs font-black border border-white/10 shadow">
          {table.rules.mode === 'teams_2v2' ? (
            <span>
              Us <span className="text-amber-300">{table.teamScores.A}</span>
              <span className="mx-1.5 text-white/30">•</span>
              Them <span className="text-rose-300">{table.teamScores.B}</span>
              {table.rules.targetScore > 0 ? ` / ${table.rules.targetScore}` : ''}
            </span>
          ) : (
            <span>
              Round {table.roundNumber}
              {table.rules.targetScore > 0 ? ` • Goal ${table.rules.targetScore}` : ''}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          aria-label="Toggle sound"
          className="btn-3d p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/90 border border-white/10 cursor-pointer"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>
      </header>

      {/* Large Rounded Dark Green Felt Tabletop */}
      <main className="flex-1 min-h-0 relative mx-2 sm:mx-6 my-0.5 rounded-[32px] sm:rounded-[48px] table-felt-emerald border-[5px] border-[#5c3518] flex flex-col items-center justify-center overflow-hidden">
        {/* Opponents Seated Around the Table */}
        {opponents.map((opp, idx) => {
          const isTurn = table.status === 'playing' && current?.id === opp.id;
          const isPartner = table.rules.mode === 'teams_2v2' && opp.team === me.team;

          return (
            <div
              key={opp.id}
              className={`absolute z-20 ${getPerimeterPos(idx, opponents.length)} flex flex-col items-center`}
            >
              <div className="relative">
                <div
                  className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center text-xl sm:text-2xl bg-black/50 backdrop-blur-sm transition-all duration-300 ${
                    isTurn
                      ? 'ring-[3px] ring-amber-300 shadow-[0_0_22px_rgba(253,224,71,0.85)] scale-110'
                      : isPartner
                        ? 'ring-2 ring-emerald-400/80'
                        : 'ring-2 ring-white/25'
                  }`}
                >
                  {opp.avatar}
                </div>
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black flex items-center justify-center ring-2 ring-[#0b4a29] shadow">
                  {opp.tileCount}
                </span>
              </div>
              <span className="mt-1 px-2 py-0.5 rounded-full bg-black/45 text-white/95 text-[10px] font-bold tracking-tight whitespace-nowrap">
                {opp.name}
                {isPartner ? ' 🤝' : ''}
              </span>
            </div>
          );
        })}

        {/* Auto-Scaling Snake Domino Chain (100% visible, zero scroll) */}
        <div className="relative z-10 w-full h-full flex items-center justify-center px-14 sm:px-24 pt-14 pb-8">
          <div
            className="flex flex-col items-center justify-center transition-transform duration-300 origin-center"
            style={{ transform: `scale(${chainScale})` }}
          >
            {table.chain.length === 0 ? (
              <div className="px-5 py-3 rounded-2xl bg-black/25 border border-white/10 text-white/85 text-xs sm:text-sm font-bold text-center">
                {isMyTurn ? 'Tap [6|6] or your opening tile below' : 'Starting round...'}
              </div>
            ) : (
              (() => {
                const HORIZ_COUNT = 4;
                const CHUNK_SIZE = HORIZ_COUNT + 1;
                const chunks: {
                  rowTiles: typeof table.chain;
                  bridgeTile: (typeof table.chain)[number] | null;
                  isReversed: boolean;
                  idx: number;
                }[] = [];

                for (let i = 0; i < table.chain.length; i += CHUNK_SIZE) {
                  const idx = Math.floor(i / CHUNK_SIZE);
                  const slice = table.chain.slice(i, i + CHUNK_SIZE);
                  chunks.push({
                    rowTiles: slice.slice(0, HORIZ_COUNT),
                    bridgeTile: slice[HORIZ_COUNT] ?? null,
                    isReversed: idx % 2 === 1,
                    idx,
                  });
                }

                return chunks.map((chunk) => {
                  const isFirst = chunk.idx === 0;
                  const isLast = chunk.idx === chunks.length - 1;
                  const showLeftTarget =
                    isFirst && selectedTile && selectedSides.includes('left');
                  const showRightTarget =
                    isLast && selectedTile && selectedSides.includes('right');

                  return (
                    <div key={chunk.idx} className="flex flex-col items-center">
                      <div
                        className={`flex items-center justify-center gap-0.5 ${
                          chunk.isReversed ? 'flex-row-reverse' : 'flex-row'
                        }`}
                      >
                        {showLeftTarget && (
                          <button
                            type="button"
                            onClick={() =>
                              dispatch({
                                type: 'PLAY_TILE',
                                playerId: humanPlayerId,
                                tileId: selectedTile.id,
                                side: 'left',
                              })
                            }
                            className="mx-1 px-2.5 py-2 rounded-xl border-2 border-dashed border-amber-300 bg-amber-400/30 hover:bg-amber-400/50 text-amber-100 text-xs font-black shadow-lg animate-pulse cursor-pointer shrink-0"
                          >
                            +{table.leftEnd}
                          </button>
                        )}

                        {chunk.rowTiles.map((placed) => (
                          <div key={placed.tile.id} className="animate-card-in">
                            <DominoTileView
                              a={chunk.isReversed ? placed.b : placed.a}
                              b={chunk.isReversed ? placed.a : placed.b}
                              orientation={placed.isDouble ? 'vertical' : 'horizontal'}
                              compact
                            />
                          </div>
                        ))}

                        {showRightTarget && !chunk.bridgeTile && (
                          <button
                            type="button"
                            onClick={() =>
                              dispatch({
                                type: 'PLAY_TILE',
                                playerId: humanPlayerId,
                                tileId: selectedTile.id,
                                side: 'right',
                              })
                            }
                            className="mx-1 px-2.5 py-2 rounded-xl border-2 border-dashed border-amber-300 bg-amber-400/30 hover:bg-amber-400/50 text-amber-100 text-xs font-black shadow-lg animate-pulse cursor-pointer shrink-0"
                          >
                            +{table.rightEnd}
                          </button>
                        )}
                      </div>

                      {chunk.bridgeTile && (
                        <div
                          className={`w-full flex items-center my-0.5 ${
                            chunk.isReversed ? 'justify-start pl-1' : 'justify-end pr-1'
                          }`}
                        >
                          <div className="flex flex-col items-center gap-0.5 animate-card-in">
                            <DominoTileView
                              a={chunk.bridgeTile.a}
                              b={chunk.bridgeTile.b}
                              orientation="vertical"
                              compact
                            />
                            {showRightTarget && (
                              <button
                                type="button"
                                onClick={() =>
                                  dispatch({
                                    type: 'PLAY_TILE',
                                    playerId: humanPlayerId,
                                    tileId: selectedTile.id,
                                    side: 'right',
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-xl border-2 border-dashed border-amber-300 bg-amber-400/30 hover:bg-amber-400/50 text-amber-100 text-xs font-black shadow-lg animate-pulse cursor-pointer"
                              >
                                +{table.rightEnd}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                });
              })()
            )}
          </div>
        </div>

        {/* Subtle Bottom Felt Status Pill */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1 rounded-full bg-black/40 text-white/90 text-[11px] font-bold whitespace-nowrap border border-white/10">
          {selectedTile
            ? `Choose side: +${table.leftEnd} or +${table.rightEnd}`
            : table.lastActionText}
        </div>
      </main>

      {/* Permanent Bottom Player Hand (Zero scrolling, always visible) */}
      <footer className="shrink-0 px-2 sm:px-6 pt-1 pb-2.5 z-20">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between gap-2 px-1 mb-1">
            <div
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs transition-all ${
                isMyTurn
                  ? 'bg-amber-400 text-slate-950 font-black shadow-[0_0_16px_rgba(251,191,36,0.5)]'
                  : 'bg-white/10 text-white/80 font-bold'
              }`}
            >
              <span>{me.avatar}</span>
              <span>{isMyTurn ? 'Your Turn' : me.name}</span>
            </div>

            <div className="flex items-center gap-2">
              {isMyTurn && playableIds.length === 0 && table.boneyardCount > 0 && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'DRAW_TILE', playerId: humanPlayerId })}
                  className="btn-3d flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-400 border-b-[3px] border-amber-600 text-slate-950 text-xs font-black shadow cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Draw ({table.boneyardCount})</span>
                </button>
              )}

              {isMyTurn && playableIds.length === 0 && table.boneyardCount === 0 && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'PASS_TURN', playerId: humanPlayerId })}
                  className="btn-3d flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-600 border-b-[3px] border-rose-800 text-white text-xs font-black shadow animate-pulse cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Pass (Ma3andich)</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-end justify-center gap-1 sm:gap-2 pt-1.5">
            {me.hand.map((tile) => {
              const playable = playableIds.includes(tile.id);
              const compactTile = me.hand.length >= 6;
              return (
                <DominoTileView
                  key={tile.id}
                  a={tile.left}
                  b={tile.right}
                  compact={compactTile}
                  playable={playable}
                  selected={selectedTile?.id === tile.id}
                  dimmed={isMyTurn && !playable}
                  onClick={playable ? () => handleTileTap(tile) : undefined}
                />
              );
            })}
          </div>
        </div>
      </footer>

      {/* Round / Match Over Overlay */}
      {isGameOver && (
        <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-white/15 rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl text-white">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-400/20 text-amber-300 mb-3">
              {table.status === 'match_over' ? <Trophy className="w-8 h-8" /> : <Sparkles className="w-8 h-8" />}
            </div>
            <h2 className="text-2xl font-black mb-1">
              {table.status === 'match_over'
                ? `Team ${table.matchWinnerTeam} Wins!`
                : table.winningTeam
                  ? `Team ${table.winningTeam} Won Round ${table.roundNumber}!`
                  : 'Fermé — Tie Round!'}
            </h2>
            <p className="text-xs text-slate-300 mb-5">{table.lastActionText}</p>

            <div className="flex gap-3">
              {table.status === 'round_over' && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'NEXT_ROUND' })}
                  className="btn-3d flex-1 py-3 rounded-2xl bg-emerald-500 border-b-4 border-emerald-700 font-black cursor-pointer"
                >
                  Next Round
                </button>
              )}
              {table.status === 'match_over' && (
                <button
                  type="button"
                  onClick={onRestart}
                  className="btn-3d flex-1 py-3 rounded-2xl bg-emerald-500 border-b-4 border-emerald-700 font-black cursor-pointer"
                >
                  Play Again
                </button>
              )}
              <button
                type="button"
                onClick={onExit}
                className="btn-3d flex-1 py-3 rounded-2xl bg-slate-700 border-b-4 border-slate-900 font-bold cursor-pointer"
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

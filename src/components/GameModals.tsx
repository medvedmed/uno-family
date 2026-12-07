import React from 'react';
import { ActiveColor, PublicPlayer } from '../engine/types';

export const WildColorModal: React.FC<{
  open: boolean;
  onSelect: (color: ActiveColor) => void;
  onCancel: () => void;
}> = ({ open, onSelect, onCancel }) => {
  if (!open) return null;

  const choices: { color: ActiveColor; label: string; bg: string }[] = [
    { color: 'red', label: 'Red', bg: 'bg-red-500 hover:bg-red-400' },
    { color: 'blue', label: 'Blue', bg: 'bg-blue-500 hover:bg-blue-400' },
    { color: 'green', label: 'Green', bg: 'bg-emerald-500 hover:bg-emerald-400' },
    { color: 'yellow', label: 'Yellow', bg: 'bg-amber-400 hover:bg-amber-300 text-slate-900' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-white/15 rounded-3xl p-6 max-w-sm w-full shadow-2xl text-center">
        <h3 className="text-xl font-black text-white mb-1">Choose Wild Color</h3>
        <p className="text-sm text-slate-300 mb-5">Pick the active color for the next turn</p>
        <div className="grid grid-cols-2 gap-3 mb-4">
          {choices.map((c) => (
            <button
              key={c.color}
              type="button"
              onClick={() => onSelect(c.color)}
              className={`${c.bg} py-5 rounded-2xl font-black text-lg text-white shadow-lg transition-transform active:scale-95 cursor-pointer`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-sm text-slate-400 hover:text-white py-2 px-4 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

export const SwapTargetModal: React.FC<{
  open: boolean;
  players: PublicPlayer[];
  myPlayerId: string;
  onSelect: (targetPlayerId: string) => void;
  onCancel: () => void;
}> = ({ open, players, myPlayerId, onSelect, onCancel }) => {
  if (!open) return null;
  const others = players.filter((p) => p.id !== myPlayerId);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-white/15 rounded-3xl p-6 max-w-sm w-full shadow-2xl text-center">
        <h3 className="text-xl font-black text-white mb-1">Lucky 7 — Swap Hands!</h3>
        <p className="text-sm text-slate-300 mb-4">Choose a player to trade your hand with</p>
        <div className="space-y-2.5 mb-4">
          {others.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p.id)}
              className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 font-bold">
                <span className="text-2xl">{p.avatar}</span>
                {p.name}
              </span>
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300">
                {p.cardCount} cards
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-sm text-slate-400 hover:text-white py-2 px-4 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

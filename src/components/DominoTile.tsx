import React from 'react';

const PIP_POSITIONS: Record<number, number[]> = {
  0: [],
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const PIP_COLORS: Record<number, string> = {
  0: 'bg-transparent',
  1: 'bg-rose-600',
  2: 'bg-blue-600',
  3: 'bg-emerald-600',
  4: 'bg-amber-600',
  5: 'bg-indigo-700',
  6: 'bg-slate-900',
};

const PipGrid: React.FC<{ value: number; compact?: boolean }> = ({
  value,
  compact = false,
}) => {
  const active = PIP_POSITIONS[value] ?? [];
  const color = PIP_COLORS[value] ?? 'bg-slate-900';

  return (
    <div
      className={`grid grid-cols-3 grid-rows-3 place-items-center ${
        compact ? 'w-6 h-6 p-0.5 gap-px' : 'w-9 h-9 p-1 gap-0.5'
      }`}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`rounded-full ${
            compact ? 'w-1.5 h-1.5' : 'w-2 h-2'
          } ${active.includes(idx) ? color : 'bg-transparent'}`}
        />
      ))}
    </div>
  );
};

interface DominoTileViewProps {
  a: number;
  b: number;
  orientation?: 'vertical' | 'horizontal';
  compact?: boolean;
  playable?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
}

export const DominoTileView: React.FC<DominoTileViewProps> = ({
  a,
  b,
  orientation = 'vertical',
  compact = false,
  playable = false,
  selected = false,
  dimmed = false,
  onClick,
}) => {
  const isHoriz = orientation === 'horizontal';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={`Domino ${a} ${b}`}
      className={[
        'relative flex items-center justify-center bg-gradient-to-br from-stone-50 via-white to-stone-200 rounded-xl shadow-[0_6px_14px_rgba(0,0,0,0.4)] border border-stone-300 border-b-[4px] border-b-stone-400 transition-all duration-150 select-none shrink-0',
        isHoriz ? 'flex-row' : 'flex-col',
        compact ? 'p-1' : 'p-1.5',
        onClick ? 'cursor-pointer' : 'cursor-default',
        selected
          ? 'ring-4 ring-amber-400 -translate-y-4 scale-105 z-20'
          : playable
            ? 'ring-2 ring-amber-300 -translate-y-2 hover:-translate-y-3.5 active:scale-95'
            : '',
        dimmed ? 'opacity-55 translate-y-1' : '',
      ].join(' ')}
    >
      <PipGrid value={a} compact={compact} />
      <div
        className={`bg-stone-400/80 rounded-full ${
          isHoriz
            ? compact
              ? 'w-0.5 h-5 mx-0.5'
              : 'w-0.5 h-7 mx-1'
            : compact
              ? 'h-0.5 w-5 my-0.5'
              : 'h-0.5 w-7 my-1'
        }`}
      />
      <PipGrid value={b} compact={compact} />
    </button>
  );
};

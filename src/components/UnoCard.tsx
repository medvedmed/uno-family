import React from 'react';
import { ActiveColor, Card } from '../engine/types';

interface UnoCardProps {
  card: Card;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  playable?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
  className?: string;
  activeColor?: ActiveColor;
  style?: React.CSSProperties;
}

const COLOR_STYLES: Record<string, { bg: string; text: string }> = {
  red: { bg: 'bg-gradient-to-br from-rose-500 via-red-500 to-red-700', text: 'text-red-600' },
  blue: { bg: 'bg-gradient-to-br from-sky-400 via-blue-500 to-blue-700', text: 'text-blue-600' },
  green: { bg: 'bg-gradient-to-br from-emerald-400 via-green-500 to-emerald-700', text: 'text-emerald-600' },
  yellow: { bg: 'bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500', text: 'text-amber-500' },
  wild: { bg: 'bg-gradient-to-br from-slate-700 via-slate-900 to-black', text: 'text-slate-900' },
};

const SIZE_CLASSES = {
  xs: 'w-9 h-13 rounded-lg p-0.5 text-[11px] border-b-2 border-slate-300',
  sm: 'w-14 h-20 rounded-xl p-1 text-sm border-b-[3px] border-slate-300',
  md: 'w-[82px] h-[120px] sm:w-24 sm:h-36 rounded-2xl p-1.5 text-base border-b-[5px] border-slate-300',
  lg: 'w-24 h-36 sm:w-28 sm:h-40 rounded-2xl p-2 text-lg border-b-[5px] border-slate-300',
  xl: 'w-28 h-42 sm:w-32 sm:h-48 rounded-2xl p-2.5 text-xl border-b-[6px] border-slate-300',
};

function getCornerLabel(card: Card): string {
  switch (card.value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'W';
    case 'wild4':
      return '+4';
    default:
      return card.value;
  }
}

export const UnoCard: React.FC<UnoCardProps> = ({
  card,
  size = 'md',
  playable = false,
  dimmed = false,
  onClick,
  className = '',
  style: customStyle,
}) => {
  const style = COLOR_STYLES[card.color] || COLOR_STYLES.wild;
  const corner = getCornerLabel(card);
  const interactive = Boolean(onClick);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      style={customStyle}
      aria-label={`${card.color} ${card.value}`}
      className={[
        'relative flex flex-col justify-between bg-white shadow-[0_10px_24px_rgba(0,0,0,0.4)] transition-all duration-200 select-none shrink-0',
        SIZE_CLASSES[size],
        interactive ? 'cursor-pointer' : 'cursor-default',
        playable
          ? 'ring-[3px] ring-amber-300 shadow-[0_14px_30px_rgba(251,191,36,0.5)] -translate-y-5 hover:-translate-y-7 active:scale-95 z-10'
          : '',
        dimmed ? 'opacity-70 saturate-75 translate-y-1.5' : '',
        !playable && interactive && !dimmed ? 'hover:-translate-y-2 active:scale-95' : '',
        className,
      ].join(' ')}
    >
      <div
        className={`relative w-full h-full rounded-[inherit] ${style.bg} flex items-center justify-center overflow-hidden shadow-inner`}
      >
        <div className="absolute -top-6 -left-6 w-20 h-20 rounded-full bg-white/20 pointer-events-none" />

        <span className="absolute top-1 left-1.5 font-black text-white leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)] text-[0.82em]">
          {corner}
        </span>

        <div className="w-[74%] h-[62%] bg-white/95 rounded-[50%] -rotate-18 flex items-center justify-center shadow-md">
          {card.color === 'wild' ? (
            <div className="relative w-full h-full flex items-center justify-center rotate-18">
              {card.value === 'wild' ? (
                <div className="w-[64%] aspect-square rounded-full overflow-hidden grid grid-cols-2 grid-rows-2 shadow-inner border-2 border-slate-900/20">
                  <div className="bg-rose-500" />
                  <div className="bg-blue-500" />
                  <div className="bg-amber-400" />
                  <div className="bg-emerald-500" />
                </div>
              ) : (
                <div className="flex flex-col items-center leading-none">
                  <div className="grid grid-cols-2 gap-0.5 mb-0.5">
                    <span className="w-2.5 h-3.5 rounded-[2px] bg-rose-500 inline-block" />
                    <span className="w-2.5 h-3.5 rounded-[2px] bg-blue-500 inline-block" />
                    <span className="w-2.5 h-3.5 rounded-[2px] bg-amber-400 inline-block" />
                    <span className="w-2.5 h-3.5 rounded-[2px] bg-emerald-500 inline-block" />
                  </div>
                  <span className="font-black text-slate-900 text-[0.82em]">+4</span>
                </div>
              )}
            </div>
          ) : (
            <span
              className={`font-black leading-none rotate-18 drop-shadow-xs ${style.text} ${
                size === 'xl'
                  ? 'text-4xl'
                  : size === 'lg'
                    ? 'text-3xl'
                    : size === 'md'
                      ? 'text-3xl'
                      : 'text-base'
              }`}
            >
              {corner}
            </span>
          )}
        </div>

        <span className="absolute bottom-1 right-1.5 font-black text-white leading-none rotate-180 drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)] text-[0.82em]">
          {corner}
        </span>
      </div>
    </button>
  );
};

export const UnoCardBack: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  onClick?: () => void;
  className?: string;
  label?: string;
  highlight?: boolean;
}> = ({ size = 'md', onClick, className = '', label, highlight = false }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={[
        'relative flex items-center justify-center bg-white shadow-[0_10px_24px_rgba(0,0,0,0.4)] select-none shrink-0 transition-all duration-150',
        SIZE_CLASSES[size],
        onClick ? 'cursor-pointer hover:-translate-y-1.5 active:scale-95' : 'cursor-default',
        highlight ? 'ring-4 ring-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.65)] animate-pulse' : '',
        className,
      ].join(' ')}
    >
      <div className="w-full h-full rounded-[inherit] bg-gradient-to-br from-slate-800 via-slate-900 to-black flex items-center justify-center overflow-hidden">
        <div className="w-[78%] h-[58%] bg-gradient-to-br from-rose-500 to-red-700 rounded-[50%] -rotate-18 flex items-center justify-center shadow-md border-2 border-white/25">
          <span className="font-black text-amber-300 tracking-tight rotate-18 drop-shadow text-[0.92em]">
            {label ?? 'UNO'}
          </span>
        </div>
      </div>
    </button>
  );
};

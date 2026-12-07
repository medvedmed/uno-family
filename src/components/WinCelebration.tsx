import React, { useMemo } from 'react';

const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#f97316', '#ec4899'];

export const WinCelebration: React.FC<{ active: boolean }> = ({ active }) => {
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        id: i,
        left: `${(i * 2.8 + (i % 5) * 3) % 100}%`,
        color: COLORS[i % COLORS.length],
        delay: `${(i % 9) * 0.25}s`,
        duration: `${2.5 + (i % 4) * 0.5}s`,
      })),
    []
  );

  if (!active) return null;

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-50">
      {pieces.map((p) => (
        <div
          key={p.id}
          className="confetti-piece"
          style={{
            left: p.left,
            backgroundColor: p.color,
            animationDelay: p.delay,
            animationDuration: p.duration,
          }}
        />
      ))}
    </div>
  );
};

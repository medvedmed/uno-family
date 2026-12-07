import React from 'react';
import { HouseRules } from '../engine/types';

interface HouseRulesFormProps {
  rules: HouseRules;
  onChange: (next: HouseRules) => void;
  isDark: boolean;
}

export const HouseRulesForm: React.FC<HouseRulesFormProps> = ({
  rules,
  onChange,
  isDark,
}) => {
  const toggle = (key: keyof HouseRules) => {
    onChange({ ...rules, [key]: !rules[key] });
  };

  const toggles: { key: keyof HouseRules; title: string; desc: string }[] = [
    {
      key: 'stackPlus2',
      title: 'Stack +2 Cards',
      desc: 'Play a +2 on top of a +2 to pass the penalty to the next player.',
    },
    {
      key: 'stackPlus4',
      title: 'Stack +4 Cards',
      desc: 'Play a Wild +4 on top of +2 or +4 penalties.',
    },
    {
      key: 'sevenZero',
      title: '7-0 Rule',
      desc: '7 swaps hands with a chosen player; 0 rotates all hands.',
    },
    {
      key: 'jumpIn',
      title: 'Jump-In Rule',
      desc: 'Play an exact matching card (color + value) out of turn.',
    },
    {
      key: 'drawUntilPlayable',
      title: 'Draw Until Playable',
      desc: 'Keep drawing cards until you find one you can play.',
    },
  ];

  const cardBg = isDark ? 'bg-slate-800/80 border-white/10' : 'bg-white border-slate-200 shadow-sm';
  const textPrimary = isDark ? 'text-white' : 'text-slate-900';
  const textSecondary = isDark ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="space-y-3">
      {toggles.map((item) => {
        const active = Boolean(rules[item.key]);
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => toggle(item.key)}
            className={`w-full flex items-center justify-between gap-4 p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${cardBg}`}
          >
            <div>
              <div className={`font-bold text-sm ${textPrimary}`}>{item.title}</div>
              <div className={`text-xs mt-0.5 ${textSecondary}`}>{item.desc}</div>
            </div>
            <div
              className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
                active ? 'bg-emerald-500' : isDark ? 'bg-slate-700' : 'bg-slate-300'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  active ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </div>
          </button>
        );
      })}

      <div className="grid grid-cols-2 gap-3 pt-1">
        <div className={`p-3.5 rounded-2xl border ${cardBg}`}>
          <label className={`block text-xs font-bold mb-1.5 ${textSecondary}`}>
            Starting Cards
          </label>
          <select
            value={rules.startingCards}
            onChange={(e) =>
              onChange({ ...rules, startingCards: Number(e.target.value) })
            }
            className={`w-full font-bold text-sm bg-transparent outline-none cursor-pointer ${textPrimary}`}
          >
            {[5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n} value={n} className="text-slate-900">
                {n} cards
              </option>
            ))}
          </select>
        </div>

        <div className={`p-3.5 rounded-2xl border ${cardBg}`}>
          <label className={`block text-xs font-bold mb-1.5 ${textSecondary}`}>
            Winning Score
          </label>
          <select
            value={rules.winningScore}
            onChange={(e) =>
              onChange({ ...rules, winningScore: Number(e.target.value) })
            }
            className={`w-full font-bold text-sm bg-transparent outline-none cursor-pointer ${textPrimary}`}
          >
            <option value={0} className="text-slate-900">
              Single Round
            </option>
            <option value={100} className="text-slate-900">
              100 points
            </option>
            <option value={250} className="text-slate-900">
              250 points
            </option>
            <option value={500} className="text-slate-900">
              500 points (Classic)
            </option>
            <option value={1000} className="text-slate-900">
              1000 points
            </option>
          </select>
        </div>
      </div>
    </div>
  );
};

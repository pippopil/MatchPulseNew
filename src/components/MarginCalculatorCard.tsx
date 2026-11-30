import React, { useState, useMemo, useEffect } from 'react';
import { MatchAnalysis } from '../types/football';
import {
  calculateMarketMargin,
  getMatchDefaultOdds,
  MarginMarketMode
} from '../services/marginCalculatorService';
import { buildBookmakerComparison } from '../services/bookmakerArbitrageService';
import { Calculator, RotateCcw, TrendingUp, Scale, CheckCircle2, AlertTriangle } from 'lucide-react';

interface MarginCalculatorCardProps {
  match: MatchAnalysis;
}

export const MarginCalculatorCard: React.FC<MarginCalculatorCardProps> = ({ match }) => {
  const defaults = useMemo(() => getMatchDefaultOdds(match), [match]);
  const bookmakerComparison = useMemo(() => buildBookmakerComparison(match), [match]);

  const [marketMode, setMarketMode] = useState<MarginMarketMode>('3way');
  const [activePresetLabel, setActivePresetLabel] = useState<string>('Линия матча');
  const [stakeInput, setStakeInput] = useState<string>('1000');

  // Editable odds strings so users can type decimals smoothly without cursor jump
  const [odd1, setOdd1] = useState<string>(defaults.threeWay.homeWin.toFixed(2));
  const [oddX, setOddX] = useState<string>(defaults.threeWay.draw.toFixed(2));
  const [odd2, setOdd2] = useState<string>(defaults.threeWay.awayWin.toFixed(2));
  const [oddOver, setOddOver] = useState<string>(defaults.twoWay.over25.toFixed(2));
  const [oddUnder, setOddUnder] = useState<string>(defaults.twoWay.under25.toFixed(2));

  // Sync defaults when user switches to another match
  useEffect(() => {
    setOdd1(defaults.threeWay.homeWin.toFixed(2));
    setOddX(defaults.threeWay.draw.toFixed(2));
    setOdd2(defaults.threeWay.awayWin.toFixed(2));
    setOddOver(defaults.twoWay.over25.toFixed(2));
    setOddUnder(defaults.twoWay.under25.toFixed(2));
    setActivePresetLabel('Линия матча');
  }, [match.id, defaults]);

  const parseOdd = (val: string): number => {
    const normalized = val.replace(',', '.').trim();
    const num = parseFloat(normalized);
    return Number.isFinite(num) ? num : NaN;
  };

  const stakeValue = useMemo(() => {
    const parsed = parseFloat(stakeInput.replace(',', '.'));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1000;
  }, [stakeInput]);

  const calculation = useMemo(() => {
    if (marketMode === '3way') {
      return calculateMarketMargin(
        [
          {
            id: 'home',
            label: `П1 · ${match.homeTeam}`,
            odd: parseOdd(odd1),
            modelProbPercent: defaults.model1x2.home
          },
          {
            id: 'draw',
            label: 'X · Ничья',
            odd: parseOdd(oddX),
            modelProbPercent: defaults.model1x2.draw
          },
          {
            id: 'away',
            label: `П2 · ${match.awayTeam}`,
            odd: parseOdd(odd2),
            modelProbPercent: defaults.model1x2.away
          }
        ],
        stakeValue
      );
    }

    return calculateMarketMargin(
      [
        {
          id: 'over25',
          label: 'ТБ 2.5 (Больше)',
          odd: parseOdd(oddOver),
          modelProbPercent: defaults.modelOver25.over
        },
        {
          id: 'under25',
          label: 'ТМ 2.5 (Меньше)',
          odd: parseOdd(oddUnder),
          modelProbPercent: defaults.modelOver25.under
        }
      ],
      stakeValue
    );
  }, [marketMode, odd1, oddX, odd2, oddOver, oddUnder, stakeValue, match.homeTeam, match.awayTeam, defaults]);

  const handleResetToMatch = () => {
    setOdd1(defaults.threeWay.homeWin.toFixed(2));
    setOddX(defaults.threeWay.draw.toFixed(2));
    setOdd2(defaults.threeWay.awayWin.toFixed(2));
    setOddOver(defaults.twoWay.over25.toFixed(2));
    setOddUnder(defaults.twoWay.under25.toFixed(2));
    setActivePresetLabel('Линия матча');
  };

  const handleLoadBookmaker = (bookmaker: {
    bookmaker: string;
    homeWin: number;
    draw: number;
    awayWin: number;
    totalOver25: number;
    totalUnder25: number;
  }) => {
    setOdd1(bookmaker.homeWin.toFixed(2));
    setOddX(bookmaker.draw.toFixed(2));
    setOdd2(bookmaker.awayWin.toFixed(2));
    setOddOver(bookmaker.totalOver25.toFixed(2));
    setOddUnder(bookmaker.totalUnder25.toFixed(2));
    setActivePresetLabel(bookmaker.bookmaker);
  };

  // Visual benchmark marker position along 0%..12% margin scale
  const marginScalePct = calculation.isValid
    ? Math.min(100, Math.max(0, (calculation.marginPercent / 12) * 100))
    : 0;

  const tierTextClass =
    calculation.tier === 'arbitrage' || calculation.tier === 'excellent'
      ? 'text-emerald-600 dark:text-emerald-400'
      : calculation.tier === 'good'
      ? 'text-blue-600 dark:text-blue-400'
      : calculation.tier === 'elevated'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-rose-600 dark:text-rose-400';

  const bookmakerMarginRows = useMemo(() => {
    if (!bookmakerComparison) return [];
    return bookmakerComparison.quotes.map((q) => {
      const m1x2 = (1 / q.homeWin + 1 / q.draw + 1 / q.awayWin - 1) * 100;
      const mTot = (1 / q.totalOver25 + 1 / q.totalUnder25 - 1) * 100;
      return {
        ...q,
        margin1x2: Number(m1x2.toFixed(2)),
        marginTotal: Number(mTot.toFixed(2))
      };
    }).sort((a, b) =>
      marketMode === '3way' ? a.margin1x2 - b.margin1x2 : a.marginTotal - b.marginTotal
    );
  }, [bookmakerComparison, marketMode]);

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Калькулятор букмекерской маржи (Margin Calculator)
            </h4>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
            <span className="font-sans">Формула: Σ(1/K) − 100%</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-sans">Источник кэф.: {activePresetLabel}</span>
            {calculation.isValid && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>Отдача (RTP): {calculation.payoutRtpPercent.toFixed(2)}%</span>
              </>
            )}
          </p>
        </div>

        <div className={`flex items-center gap-1.5 text-xs font-semibold shrink-0 ${tierTextClass}`}>
          {calculation.tier === 'arbitrage' || calculation.tier === 'excellent' ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <AlertTriangle className="w-4 h-4" />
          )}
          <span>{calculation.tierLabel}</span>
        </div>
      </div>

      {/* Mode Switcher & Quick Bookmaker Presets */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-neutral-800/80 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setMarketMode('3way')}
            className={`px-3 py-1.5 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              marketMode === '3way'
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            3 исхода · 1X2 (П1 / X / П2)
          </button>
          <button
            type="button"
            onClick={() => setMarketMode('2way')}
            className={`px-3 py-1.5 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              marketMode === '2way'
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            2 исхода · Тотал 2.5 / Двухисходный
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {bookmakerMarginRows.slice(0, 4).map((bk) => (
            <button
              key={bk.bookmaker}
              type="button"
              onClick={() => handleLoadBookmaker(bk)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                activePresetLabel === bk.bookmaker
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold'
                  : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {bk.bookmaker}{' '}
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                ({(marketMode === '3way' ? bk.margin1x2 : bk.marginTotal).toFixed(1)}%)
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={handleResetToMatch}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            title="Сбросить коэффициенты к текущим котировкам матча"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сброс</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Interactive Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Odds Inputs + Stake + Margin Gauge */}
        <div className="lg:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 flex flex-col justify-between gap-4">
          {/* Odds Inputs */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              Введите коэффициенты букмекера
            </div>

            {marketMode === '3way' ? (
              <div className="grid grid-cols-3 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block truncate">
                    П1 ({match.homeTeam})
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="1.01"
                    value={odd1}
                    onChange={(e) => {
                      setOdd1(e.target.value);
                      setActivePresetLabel('Свои коэффициенты');
                    }}
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums font-bold rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block">
                    X (Ничья)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="1.01"
                    value={oddX}
                    onChange={(e) => {
                      setOddX(e.target.value);
                      setActivePresetLabel('Свои коэффициенты');
                    }}
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums font-bold rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block truncate">
                    П2 ({match.awayTeam})
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="1.01"
                    value={odd2}
                    onChange={(e) => {
                      setOdd2(e.target.value);
                      setActivePresetLabel('Свои коэффициенты');
                    }}
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums font-bold rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </label>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block">
                    Исход 1 (ТБ 2.5 / Да)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="1.01"
                    value={oddOver}
                    onChange={(e) => {
                      setOddOver(e.target.value);
                      setActivePresetLabel('Свои коэффициенты');
                    }}
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums font-bold rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block">
                    Исход 2 (ТМ 2.5 / Нет)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="1.01"
                    value={oddUnder}
                    onChange={(e) => {
                      setOddUnder(e.target.value);
                      setActivePresetLabel('Свои коэффициенты');
                    }}
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums font-bold rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </label>
              </div>
            )}

            {/* Stake Amount Selector */}
            <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                <span>Ставка (₽):</span>
                <input
                  type="number"
                  min="100"
                  step="100"
                  value={stakeInput}
                  onChange={(e) => setStakeInput(e.target.value)}
                  className="w-24 px-2 py-1 text-xs font-mono tabular-nums font-bold rounded-md bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                />
              </label>

              <div className="flex items-center gap-1">
                {[1000, 5000, 10000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setStakeInput(String(amt))}
                    className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors ${
                      stakeValue === amt
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    {amt >= 1000 ? `${amt / 1000}к` : amt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Margin Result & Scale */}
          {calculation.isValid ? (
            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/80 dark:border-neutral-800">
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Маржа БК</div>
                  <div className={`text-base font-extrabold font-mono tabular-nums mt-0.5 ${tierTextClass}`}>
                    {calculation.marginPercent > 0
                      ? `+${calculation.marginPercent.toFixed(2)}%`
                      : `${calculation.marginPercent.toFixed(2)}%`}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/80 dark:border-neutral-800">
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Отдача (RTP)</div>
                  <div className="text-base font-extrabold font-mono tabular-nums text-neutral-900 dark:text-white mt-0.5">
                    {calculation.payoutRtpPercent.toFixed(2)}%
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/80 dark:border-neutral-800">
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Комиссия</div>
                  <div className="text-base font-extrabold font-mono tabular-nums text-neutral-900 dark:text-white mt-0.5">
                    {calculation.hiddenFeeAmount >= 0
                      ? `−${calculation.hiddenFeeAmount} ₽`
                      : `+${Math.abs(calculation.hiddenFeeAmount)} ₽`}
                  </div>
                </div>
              </div>

              {/* Margin Benchmark Scale Bar (0% .. 12%) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                  <span>Сумма вероятн.: {calculation.overroundPercent.toFixed(2)}%</span>
                  <span>Шкала маржи: 0% — 12%</span>
                </div>
                <div className="relative h-2 w-full rounded-full overflow-hidden flex">
                  <div className="w-[29%] bg-emerald-500/80" title="0–3.5%: Отличная" />
                  <div className="w-[17%] bg-blue-500/80" title="3.5–5.5%: Нормальная" />
                  <div className="w-[21%] bg-amber-500/80" title="5.5–8.0%: Повышенная" />
                  <div className="w-[33%] bg-rose-500/80" title=">8.0%: Высокая" />
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-neutral-950 dark:bg-white shadow-xs transition-all duration-200"
                    style={{ left: `calc(${marginScalePct}% - 2px)` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
                  <span>0%</span>
                  <span>3.5%</span>
                  <span>5.5%</span>
                  <span>8%</span>
                  <span>12%+</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
              {calculation.errorMessage}
            </div>
          )}
        </div>

        {/* Right: De-Vigged Outcomes Table + Payout & EV Analysis */}
        <div className="lg:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
              Снятие маржи и оценка выгоды по исходам
            </span>
            <span className="text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              Справедливые кэфы (0% маржи) · Ставка {stakeValue.toLocaleString('ru-RU')} ₽
            </span>
          </div>

          {calculation.isValid ? (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 dark:bg-neutral-900/80 text-[11px] text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
                    <th className="py-2.5 px-3 font-medium">Исход</th>
                    <th className="py-2.5 px-3 font-medium text-right">Кэф БК</th>
                    <th className="py-2.5 px-3 font-medium text-right">Вероятн. БК</th>
                    <th className="py-2.5 px-3 font-medium text-right">Чистая (0%)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Справ. кэф</th>
                    <th className="py-2.5 px-3 font-medium text-right">Выплата / EV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 font-mono tabular-nums">
                  {calculation.outcomes.map((row) => {
                    const isPositiveEv = row.evPercent !== null && row.evPercent > 0;
                    return (
                      <tr
                        key={row.id}
                        className={`transition-colors ${
                          isPositiveEv
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/15 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/25'
                            : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                        }`}
                      >
                        <td className="py-3 px-3 font-sans font-semibold text-neutral-900 dark:text-neutral-100 max-w-[170px] truncate">
                          {row.label}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-neutral-900 dark:text-white">
                          {row.odd.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right text-neutral-500 dark:text-neutral-400">
                          {row.impliedProbPercent.toFixed(1)}%
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-neutral-900 dark:text-neutral-100">
                          {row.fairProbPercent.toFixed(1)}%
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="font-bold text-blue-600 dark:text-blue-400">
                            {row.fairOdd.toFixed(2)}
                          </span>
                          <span className="block text-[10px] text-neutral-400">
                            {row.oddLoss >= 0 ? `−${row.oddLoss.toFixed(2)}` : `+${Math.abs(row.oddLoss).toFixed(2)}`}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="font-semibold text-neutral-900 dark:text-white">
                            {row.potentialPayout.toLocaleString('ru-RU')} ₽
                          </div>
                          {row.evPercent !== null && (
                            <div
                              className={`text-[10px] font-bold ${
                                row.evPercent >= 2
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : row.evPercent > -3
                                  ? 'text-neutral-500 dark:text-neutral-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              EV: {row.evPercent > 0 ? `+${row.evPercent.toFixed(1)}%` : `${row.evPercent.toFixed(1)}%`}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
              Введите корректные коэффициенты больше 1.00 для отображения таблицы справедливых вероятностей.
            </div>
          )}

          {/* Compact Bookmaker Margin Comparison Strip */}
          {bookmakerMarginRows.length > 0 && (
            <div className="px-4 py-3 bg-neutral-50/70 dark:bg-neutral-900/80 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-neutral-400" />
                  Сравнение маржи букмекеров по этому матчу
                </span>
                <span>Кликните для загрузки в калькулятор</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {bookmakerMarginRows.map((bk) => {
                  const activeMargin = marketMode === '3way' ? bk.margin1x2 : bk.marginTotal;
                  const isLow = activeMargin <= 4.0;
                  return (
                    <button
                      key={bk.bookmaker}
                      type="button"
                      onClick={() => handleLoadBookmaker(bk)}
                      className={`p-2 rounded-md border text-left transition-colors ${
                        activePresetLabel === bk.bookmaker
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
                          : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                      }`}
                    >
                      <div className="text-[11px] font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                        {bk.bookmaker}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between font-mono tabular-nums text-[11px]">
                        <span className={isLow ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-neutral-600 dark:text-neutral-300 font-semibold'}>
                          {activeMargin.toFixed(2)}%
                        </span>
                        <span className="text-[10px] text-neutral-400">
                          RTP {(100 / (1 + activeMargin / 100)).toFixed(1)}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Verdict Footer */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
        <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{calculation.verdict}</p>
      </div>
    </section>
  );
};

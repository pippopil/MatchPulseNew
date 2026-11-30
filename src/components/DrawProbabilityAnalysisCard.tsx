import React, { useMemo, useState } from 'react';
import { MatchAnalysis } from '../types/football';
import { analyzeDrawProbability, TeamFormDrawProfile } from '../services/drawProbabilityService';
import { Equal, Target, TrendingUp, Scale, History } from 'lucide-react';

interface DrawProbabilityAnalysisCardProps {
  match: MatchAnalysis;
}

type H2HFilterMode = 'all' | 'draws' | 'tight';

export const DrawProbabilityAnalysisCard: React.FC<DrawProbabilityAnalysisCardProps> = ({ match }) => {
  const analysis = useMemo(() => analyzeDrawProbability(match), [match]);
  const [h2hFilter, setH2hFilter] = useState<H2HFilterMode>('all');

  const filteredH2H = useMemo(() => {
    if (h2hFilter === 'draws') return analysis.h2hLast10.filter((m) => m.isDraw);
    if (h2hFilter === 'tight') return analysis.h2hLast10.filter((m) => m.isTightMargin);
    return analysis.h2hLast10;
  }, [analysis.h2hLast10, h2hFilter]);

  // SVG Radial Gauge geometry
  const ringSize = 128;
  const strokeWidth = 10;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    circumference - (Math.min(100, Math.max(0, analysis.displayDrawProb)) / 100) * circumference;

  const gaugeStroke =
    analysis.level === 'high'
      ? '#f59e0b'
      : analysis.level === 'medium'
      ? '#10b981'
      : '#64748b';

  const levelTextClass =
    analysis.level === 'high'
      ? 'text-amber-600 dark:text-amber-400'
      : analysis.level === 'medium'
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-neutral-600 dark:text-neutral-400';

  const renderFormRow = (profile: TeamFormDrawProfile, role: 'Хозяева' | 'Гости', accentClass: string) => (
    <div className="p-3 rounded-lg bg-neutral-50/70 dark:bg-neutral-800/40 border border-neutral-200/80 dark:border-neutral-800 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className={`text-xs font-bold truncate block ${accentClass}`}>
            {profile.teamName}
            <span className="text-neutral-400 font-normal ml-1.5">({role})</span>
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0 font-mono text-[10px] font-bold">
          {profile.form.map((res, idx) => (
            <span
              key={idx}
              className={`w-4 h-4 rounded-xs flex items-center justify-center text-white ${
                res === 'W'
                  ? 'bg-emerald-600'
                  : res === 'D'
                  ? 'bg-amber-600'
                  : 'bg-rose-600'
              }`}
            >
              {res}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
        <span>
          Ничейность: <strong className="text-neutral-900 dark:text-neutral-100">{profile.drawRatePercent}%</strong>
        </span>
        <span>
          Очки/матч: <strong className="text-neutral-900 dark:text-neutral-100">{profile.pointsPerGame.toFixed(2)}</strong>
        </span>
        <span>
          Голы: <strong className="text-neutral-900 dark:text-neutral-100">{profile.avgGoalsScored.toFixed(1)}:{profile.avgGoalsConceded.toFixed(1)}</strong>
        </span>
      </div>
    </div>
  );

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Equal className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Анализ вероятности ничьей (Draw Probability)
            </h4>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
            <span className="font-sans">Последние 10 очных встреч (H2H) + текущая форма</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Ничьих в 10 H2H: {analysis.h2hDrawCount}/10 ({analysis.h2hDrawRate}%)</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Справедливый кэф X: {analysis.fairOddDraw.toFixed(2)}</span>
            {analysis.isLive && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  LIVE {analysis.liveMinute}' ({match.homeScore ?? 0}:{match.awayScore ?? 0})
                </span>
              </>
            )}
          </p>
        </div>

        <div className={`flex items-center gap-1.5 text-xs font-semibold shrink-0 ${levelTextClass}`}>
          <Target className="w-4 h-4" />
          <span>{analysis.levelLabel}</span>
        </div>
      </div>

      {/* Main 2-Column Analytical Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Primary Draw Gauge + Market Comparison + Exact Draw Scorelines */}
        <div className="lg:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* Circular SVG Gauge */}
            <div className="relative shrink-0" style={{ width: ringSize, height: ringSize }}>
              <svg width={ringSize} height={ringSize} className="-rotate-90 block">
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  fill="transparent"
                  stroke="currentColor"
                  strokeWidth={strokeWidth}
                  className="text-neutral-200 dark:text-neutral-800"
                />
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  fill="transparent"
                  stroke={gaugeStroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                  style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-2xl font-extrabold font-mono tabular-nums text-neutral-900 dark:text-white leading-none">
                  {analysis.displayDrawProb}%
                </span>
                <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 mt-1">
                  {analysis.isLive ? 'Ничья LIVE' : 'Исход X'}
                </span>
              </div>
            </div>

            {/* Secondary Draw Markets */}
            <div className="flex-1 space-y-2.5 min-w-0">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {analysis.isLive ? 'База до матча (X)' : 'Справедливый кэф X'}
                </span>
                <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                  {analysis.isLive ? `${analysis.drawProb}%` : analysis.fairOddDraw.toFixed(2)}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Ничья в 1-м тайме</span>
                <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                  {analysis.firstHalfDrawProb}%
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {analysis.bookmakerDrawOdd ? 'Кэф БК / Value' : 'Без ничьей (12)'}
                </span>
                {analysis.bookmakerDrawOdd ? (
                  <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                    {analysis.bookmakerDrawOdd.toFixed(2)}{' '}
                    {analysis.valueEdgePercent !== null && (
                      <span
                        className={`text-[11px] font-semibold ${
                          analysis.valueEdgePercent >= 2
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : analysis.valueEdgePercent <= -3
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-neutral-400'
                        }`}
                      >
                        ({analysis.valueEdgePercent > 0 ? `+${analysis.valueEdgePercent}%` : `${analysis.valueEdgePercent}%`})
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                    {analysis.noDrawProb}%
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Exact Draw Scorelines Breakdown */}
          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                Вероятность точного ничейного счета
              </span>
              <span className="text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                Пуассон: {analysis.poissonDrawProb}%
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {analysis.scorelines.map((sl) => (
                <div
                  key={sl.score}
                  className="p-2 rounded-md bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/70 dark:border-neutral-800 text-center space-y-1"
                >
                  <div className="text-xs font-mono font-bold text-neutral-900 dark:text-white">
                    {sl.score}
                  </div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                    {sl.probability.toFixed(1)}%
                  </div>
                  <div className="h-1 w-full rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-500"
                      style={{ width: `${Math.min(100, sl.shareOfDraws)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Current Team Form Comparison & Parity Index */}
        <div className="lg:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-neutral-500" />
              Текущая форма и равенство сил
            </span>
            <span className="text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              Индекс паритета:{' '}
              <strong
                className={
                  analysis.parityIndex >= 72
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-neutral-900 dark:text-white'
                }
              >
                {analysis.parityIndex}/100
              </strong>
            </span>
          </div>

          <div className="space-y-2.5">
            {renderFormRow(analysis.homeProfile, 'Хозяева', 'text-blue-600 dark:text-blue-400')}
            {renderFormRow(analysis.awayProfile, 'Гости', 'text-emerald-600 dark:text-emerald-400')}
          </div>

          {/* Parity & H2H Distribution Progress Strip */}
          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                Баланс последних 10 очных встреч (П1 · X · П2)
              </span>
              <span className="font-mono tabular-nums text-[11px] text-neutral-600 dark:text-neutral-300">
                Ср. голов: <strong>{analysis.h2hAvgGoals.toFixed(2)}</strong>
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-neutral-200 dark:bg-neutral-800">
              <div
                className="bg-blue-600 dark:bg-blue-500 h-full transition-all duration-300"
                style={{ width: `${analysis.h2hHomeWins * 10}%` }}
                title={`Победы ${match.homeTeam}: ${analysis.h2hHomeWins}`}
              />
              <div
                className="bg-amber-500 h-full transition-all duration-300"
                style={{ width: `${analysis.h2hDrawCount * 10}%` }}
                title={`Ничьи: ${analysis.h2hDrawCount}`}
              />
              <div
                className="bg-emerald-600 dark:bg-emerald-500 h-full transition-all duration-300"
                style={{ width: `${analysis.h2hAwayWins * 10}%` }}
                title={`Победы ${match.awayTeam}: ${analysis.h2hAwayWins}`}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
              <span className="text-blue-600 dark:text-blue-400">
                {match.homeTeam}: <strong>{analysis.h2hHomeWins}</strong>
              </span>
              <span className="text-amber-600 dark:text-amber-400 font-bold">
                Ничьи: {analysis.h2hDrawCount} ({analysis.h2hScorelessDraws} сухих / {analysis.h2hScoringDraws} результ.)
              </span>
              <span className="text-emerald-600 dark:text-emerald-400">
                {match.awayTeam}: <strong>{analysis.h2hAwayWins}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4-Factor Evidence Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {analysis.factors.map((factor) => {
          const barColor =
            factor.score >= 68
              ? 'bg-amber-500'
              : factor.score >= 48
              ? 'bg-emerald-500'
              : 'bg-neutral-400 dark:bg-neutral-600';
          return (
            <div
              key={factor.id}
              className="p-3 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate">
                  {factor.label}
                </span>
                <span className="font-mono tabular-nums font-bold text-neutral-900 dark:text-white shrink-0">
                  {factor.score}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${barColor}`}
                  style={{ width: `${factor.score}%` }}
                />
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-snug">
                {factor.detail}
              </div>
            </div>
          );
        })}
      </div>

      {/* Last 10 H2H Matches History Table */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <History className="w-4 h-4 text-neutral-500 shrink-0" />
            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
              Последние 10 очных встреч (H2H)
            </span>
            <span className="text-neutral-400" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              Показано {filteredH2H.length} из 10
            </span>
          </div>

          {/* Interactive H2H Filter Control */}
          <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800/80 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setH2hFilter('all')}
              className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                h2hFilter === 'all'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Все 10
            </button>
            <button
              type="button"
              onClick={() => setH2hFilter('draws')}
              className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                h2hFilter === 'draws'
                  ? 'bg-white dark:bg-neutral-900 text-amber-600 dark:text-amber-400 shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Только ничьи ({analysis.h2hDrawCount})
            </button>
            <button
              type="button"
              onClick={() => setH2hFilter('tight')}
              className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                h2hFilter === 'tight'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Разница ≤1 ({analysis.h2hTightMarginCount})
            </button>
          </div>
        </div>

        {filteredH2H.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            В последних 10 очных встречах не зафиксировано матчей, соответствующих выбранному фильтру.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-900/80 text-[11px] text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
                  <th className="py-2.5 px-3 font-medium w-8">#</th>
                  <th className="py-2.5 px-3 font-medium">Дата</th>
                  <th className="py-2.5 px-3 font-medium text-right">Хозяева</th>
                  <th className="py-2.5 px-3 font-medium text-center">Счет</th>
                  <th className="py-2.5 px-3 font-medium">Гости</th>
                  <th className="py-2.5 px-3 font-medium text-center">1-й тайм</th>
                  <th className="py-2.5 px-3 font-medium text-right">Исход</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 font-mono tabular-nums">
                {filteredH2H.map((rec) => (
                  <tr
                    key={rec.id}
                    className={`transition-colors ${
                      rec.isDraw
                        ? 'bg-amber-50/40 dark:bg-amber-950/15 hover:bg-amber-50/70 dark:hover:bg-amber-950/25'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-3 text-neutral-400">{rec.index}</td>
                    <td className="py-2.5 px-3 text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {rec.date}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-sans ${
                        rec.winner === 'home'
                          ? 'font-bold text-neutral-900 dark:text-white'
                          : 'text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      {rec.homeTeam}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-neutral-900 dark:text-white whitespace-nowrap">
                      {rec.homeScore} : {rec.awayScore}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-sans ${
                        rec.winner === 'away'
                          ? 'font-bold text-neutral-900 dark:text-white'
                          : 'text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      {rec.awayTeam}
                    </td>
                    <td className="py-2.5 px-3 text-center text-neutral-500 dark:text-neutral-400">
                      {rec.halfTimeScore}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap font-sans">
                      {rec.isDraw ? (
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          Ничья (X)
                        </span>
                      ) : rec.isTightMargin ? (
                        <span className="text-neutral-700 dark:text-neutral-300">
                          {rec.winner === 'home' ? 'П1' : 'П2'}{' '}
                          <span className="font-mono text-[10px] text-neutral-400">(±1)</span>
                        </span>
                      ) : (
                        <span className="text-neutral-500 dark:text-neutral-400">
                          {rec.winner === 'home' ? 'П1' : 'П2'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Tactical Verdict Footer */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
        <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{analysis.verdict}</p>
      </div>
    </section>
  );
};

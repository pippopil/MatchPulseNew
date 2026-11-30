import React, { useMemo } from 'react';
import { MatchAnalysis } from '../types/football';
import { analyzeFirstHalfGoalProbability } from '../services/firstHalfAnalysisService';
import { Timer, Target, CheckCircle2, AlertTriangle, TrendingUp } from 'lucide-react';

interface FirstHalfGoalAnalysisCardProps {
  match: MatchAnalysis;
}

export const FirstHalfGoalAnalysisCard: React.FC<FirstHalfGoalAnalysisCardProps> = ({ match }) => {
  const analysis = useMemo(() => analyzeFirstHalfGoalProbability(match), [match]);

  // SVG ring geometry for main ТБ 0.5 (1Т) probability gauge
  const ringSize = 124;
  const strokeWidth = 10;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const displayProb =
    analysis.liveState === 'live_0_0' && analysis.remainingGoalProbLive !== null
      ? analysis.remainingGoalProbLive
      : analysis.goal05Prob;

  const dashOffset = circumference - (Math.min(100, Math.max(0, displayProb)) / 100) * circumference;

  const accentStroke =
    analysis.liveState === 'live_scored'
      ? '#10b981'
      : analysis.level === 'high'
      ? '#10b981'
      : analysis.level === 'medium'
      ? '#f59e0b'
      : '#64748b';

  const levelTextClass =
    analysis.liveState === 'live_scored'
      ? 'text-emerald-600 dark:text-emerald-400'
      : analysis.level === 'high'
      ? 'text-emerald-600 dark:text-emerald-400'
      : analysis.level === 'medium'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-neutral-600 dark:text-neutral-400';

  const homeXgPct =
    analysis.expectedGoalsHT > 0
      ? Math.round((analysis.homeExpectedHT / analysis.expectedGoalsHT) * 100)
      : 50;
  const awayXgPct = 100 - homeXgPct;

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Анализ вероятности гола в 1-м тайме (0–45+')
            </h4>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            <span>Модель Пуассона + интервалы 15'</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Выборка: {analysis.sampleSize} матчей</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Справедливый кэф ТБ 0.5 1Т: {analysis.fairOddOver05HT.toFixed(2)}
            </span>
          </p>
        </div>

        <div className={`flex items-center gap-1.5 text-xs font-semibold shrink-0 ${levelTextClass}`}>
          {analysis.liveState === 'live_scored' ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>Гол в 1Т забит ({analysis.liveFirstHalfGoals})</span>
            </>
          ) : analysis.level === 'high' ? (
            <>
              <Target className="w-4 h-4" />
              <span>{analysis.levelLabel}</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4" />
              <span>{analysis.levelLabel}</span>
            </>
          )}
        </div>
      </div>

      {/* Main 2-Column Analytical Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Primary Probability Gauge + Key 1H Markets */}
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
                  stroke={accentStroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                  style={{ transition: 'stroke-dashoffset 500ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-2xl font-extrabold font-mono tabular-nums text-neutral-900 dark:text-white leading-none">
                  {analysis.liveState === 'live_scored' ? '100%' : `${displayProb}%`}
                </span>
                <span className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-1 font-medium">
                  {analysis.liveState === 'live_0_0'
                    ? `до 45' (${analysis.remainingMinutesHT}м)`
                    : analysis.liveState === 'live_scored'
                    ? 'ТБ 0.5 1Т'
                    : 'ТБ 0.5 1Т'}
                </span>
              </div>
            </div>

            {/* Secondary 1H Markets */}
            <div className="flex-1 space-y-2.5 min-w-0">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Гол в 1Т (база)</span>
                <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                  {analysis.goal05Prob}%
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">ТБ 1.5 в 1Т</span>
                <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                  {analysis.goal15Prob}%{' '}
                  <span className="text-[11px] font-normal text-neutral-400">
                    ({analysis.fairOddOver15HT.toFixed(2)})
                  </span>
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Обе забьют 1Т</span>
                <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                  {analysis.btts1stHalfProb}%
                </span>
              </div>
            </div>
          </div>

          {/* Expected Goals 1st Half Split Bar */}
          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                Ожидаемые голы (xG 1-й тайм)
              </span>
              <span className="font-mono tabular-nums font-bold text-neutral-900 dark:text-white">
                {analysis.expectedGoalsHT.toFixed(2)} xG
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-neutral-200 dark:bg-neutral-800">
              <div
                className="bg-blue-600 dark:bg-blue-500 h-full transition-all duration-300"
                style={{ width: `${homeXgPct}%` }}
                title={`${match.homeTeam}: ${analysis.homeExpectedHT.toFixed(2)} xG`}
              />
              <div
                className="bg-emerald-600 dark:bg-emerald-500 h-full transition-all duration-300"
                style={{ width: `${awayXgPct}%` }}
                title={`${match.awayTeam}: ${analysis.awayExpectedHT.toFixed(2)} xG`}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
              <span className="text-blue-600 dark:text-blue-400 truncate pr-2">
                {match.homeTeam}: <strong>{analysis.homeExpectedHT.toFixed(2)}</strong>
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 truncate pl-2 text-right">
                {match.awayTeam}: <strong>{analysis.awayExpectedHT.toFixed(2)}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Breakdown across the 3 First-Half 15-Minute Windows */}
        <div className="lg:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
              Распределение вероятности по отрезкам 1-го тайма
            </span>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
              Пик: <strong className="text-amber-600 dark:text-amber-400">{analysis.peakSegment.label}</strong>
            </span>
          </div>

          <div className="space-y-3">
            {analysis.segments.map((seg) => (
              <div
                key={seg.id}
                className={`p-3 rounded-lg border transition-colors ${
                  seg.isPeak
                    ? 'bg-amber-50/50 dark:bg-amber-950/15 border-amber-300/70 dark:border-amber-800/60'
                    : 'bg-neutral-50/70 dark:bg-neutral-800/40 border-neutral-200/80 dark:border-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-neutral-900 dark:text-white shrink-0">
                      {seg.label}
                    </span>
                    <span className="text-neutral-500 dark:text-neutral-400 truncate">
                      {seg.phaseName}
                    </span>
                    {seg.isPeak && (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                        · Пиковый отрезок
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono tabular-nums font-bold text-sm shrink-0 ${
                      seg.isPeak
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {seg.goalProbability}%
                  </span>
                </div>

                {/* Probability bar */}
                <div className="h-2 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      seg.isPeak ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, seg.goalProbability)}%` }}
                  />
                </div>

                {/* Inline unboxed breakdown metadata */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                  <span>
                    <span className="text-blue-600 dark:text-blue-400">{match.homeTeam}</span>: заб.{' '}
                    {seg.homeScoredPercent}% / проп. {seg.homeConcededPercent}%
                  </span>
                  <span>
                    <span className="text-emerald-600 dark:text-emerald-400">{match.awayTeam}</span>: заб.{' '}
                    {seg.awayScoredPercent}% / проп. {seg.awayConcededPercent}%
                  </span>
                  <span>H2H: {seg.totalH2HGoals} гол.</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 4-Factor Evidence Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {analysis.factors.map((factor) => {
          const barColor =
            factor.score >= 70
              ? 'bg-emerald-500'
              : factor.score >= 50
              ? 'bg-amber-500'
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

      {/* Tactical Verdict Footer */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
        <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{analysis.verdict}</p>
      </div>
    </section>
  );
};

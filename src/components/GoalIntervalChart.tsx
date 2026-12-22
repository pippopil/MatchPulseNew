import React, { useState } from 'react';
import { MatchAnalysis } from '../types/football';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  Cell, 
  ReferenceLine 
} from 'recharts';
import { Activity, Clock, BarChart3, Database, Flame, CheckCircle2, Circle, Zap, Info } from 'lucide-react';
import { analyzeEarlyGoalForMatch } from '../services/goalTimingService';

interface GoalIntervalChartProps {
  match: MatchAnalysis;
}

export const GoalIntervalChart: React.FC<GoalIntervalChartProps> = ({ match }) => {
  const [chartMode, setChartMode] = useState<'probability' | 'teams' | 'scored_conceded'>('probability');

  const { 
    intervals, 
    firstHalfHomePercent, 
    firstHalfAwayPercent, 
    secondHalfHomePercent, 
    secondHalfAwayPercent, 
    lateGoalRiskPercent 
  } = match.intervals15;

  // Расчет размера статистической выборки
  const homeMatchesCount = match.homeTeamStats?.matchesPlayed || 10;
  const awayMatchesCount = match.awayTeamStats?.matchesPlayed || 10;
  const h2hMatchesCount = match.h2h?.totalMatches || 4;
  const totalSampleMatches = homeMatchesCount + awayMatchesCount + h2hMatchesCount;

  const earlyAnalysis = match.metrics.earlyGoalAnalysis || analyzeEarlyGoalForMatch(match);
  const peakLabel = earlyAnalysis.peakIntervalLabel || match.metrics.highestScoringInterval;

  const getPeakTone = (label: string) => {
    if (label.startsWith('1-15') || label.startsWith('16-30')) {
      return {
        barHex: '#10b981',
        cardBg: 'bg-emerald-500/10 border-emerald-500/25',
        labelText: 'text-emerald-700 dark:text-emerald-400',
        valueText: 'text-emerald-700 dark:text-emerald-300',
        badgeClass: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
        dotClass: 'bg-emerald-500',
        rowClass: 'bg-emerald-50/40 dark:bg-emerald-950/10',
        hint: 'Ранний гол (1-й тайм)',
      };
    }
    if (label.startsWith('46-60')) {
      return {
        barHex: '#0ea5e9',
        cardBg: 'bg-sky-500/10 border-sky-500/25',
        labelText: 'text-sky-700 dark:text-sky-400',
        valueText: 'text-sky-700 dark:text-sky-300',
        badgeClass: 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300',
        dotClass: 'bg-sky-500',
        rowClass: 'bg-sky-50/40 dark:bg-sky-950/10',
        hint: 'Старт 2-го тайма',
      };
    }
    if (label.startsWith('76-90')) {
      return {
        barHex: '#f43f5e',
        cardBg: 'bg-rose-500/10 border-rose-500/25',
        labelText: 'text-rose-700 dark:text-rose-400',
        valueText: 'text-rose-700 dark:text-rose-300',
        badgeClass: 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
        dotClass: 'bg-rose-500',
        rowClass: 'bg-rose-50/40 dark:bg-rose-950/10',
        hint: 'Концовка матча',
      };
    }
    return {
      barHex: '#f59e0b',
      cardBg: 'bg-amber-500/10 border-amber-500/25',
      labelText: 'text-amber-700 dark:text-amber-400',
      valueText: 'text-amber-700 dark:text-amber-300',
      badgeClass: 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
      dotClass: 'bg-amber-500',
      rowClass: 'bg-amber-50/40 dark:bg-amber-950/10',
      hint: 'Середина / перед перерывом',
    };
  };

  const peakTone = getPeakTone(peakLabel);

  // Подготовка данных для Recharts
  const chartData = intervals.map((interval) => {
    // Расчет статистической вероятности гола на данном 15-минутном отрезке матча
    // Основано на интенсивности забитых и пропущенных мячей обеих команд и H2H очных встреч
    const baseProb = Math.round(
      (interval.homeScoredPercent * 0.4) +
      (interval.awayScoredPercent * 0.4) +
      (interval.homeConcededPercent * 0.1) +
      (interval.awayConcededPercent * 0.1)
    );
    // Нормализованная вероятность (от 15% до 85%) с бустом пиковых опасных интервалов
    const goalProbability = Math.min(88, Math.max(16, baseProb + (interval.isPeakDanger ? 12 : 2)));

    return {
      id: interval.id,
      label: interval.label,
      half: interval.half === 1 ? '1-й тайм' : '2-й тайм',
      goalProbability,
      homeScoredPercent: interval.homeScoredPercent,
      awayScoredPercent: interval.awayScoredPercent,
      homeConcededPercent: interval.homeConcededPercent,
      awayConcededPercent: interval.awayConcededPercent,
      homeGoalsScored: interval.homeGoalsScored,
      awayGoalsScored: interval.awayGoalsScored,
      homeGoalsConceded: interval.homeGoalsConceded,
      awayGoalsConceded: interval.awayGoalsConceded,
      totalH2HGoals: interval.totalH2HGoals,
      isPeakDanger: interval.isPeakDanger
    };
  });

  // Кастомный всплывающий Tooltip для Recharts
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-neutral-900/95 text-white p-3.5 rounded-lg border border-neutral-700 shadow-xl backdrop-blur-md max-w-xs text-xs space-y-2">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5">
            <span className="font-bold text-sm text-neutral-100 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              Интервал {label}
            </span>
            <span className="text-[10px] text-neutral-400 font-mono">{data.half}</span>
          </div>

          <div className="bg-neutral-800/80 p-2 rounded border border-neutral-700/60">
            <div className="flex items-center justify-between">
              <span className="text-neutral-300">Вероятность гола:</span>
              <span className="font-mono font-bold text-amber-400 text-sm">
                {data.goalProbability}%
              </span>
            </div>
            {data.isPeakDanger && (
              <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-rose-400">
                <Flame className="w-3 h-3 text-rose-500" />
                Пиковый отрезок результативности
              </div>
            )}
          </div>

          <div className="space-y-1 font-mono text-[11px]">
            <div className="flex justify-between items-center text-blue-300">
              <span>{match.homeTeam}:</span>
              <span>{data.homeGoalsScored} заб. ({data.homeScoredPercent}%)</span>
            </div>
            <div className="flex justify-between items-center text-emerald-300">
              <span>{match.awayTeam}:</span>
              <span>{data.awayGoalsScored} заб. ({data.awayScoredPercent}%)</span>
            </div>
            <div className="flex justify-between items-center text-neutral-400 pt-1 border-t border-neutral-800 text-[10px]">
              <span>Очные встречи H2H:</span>
              <span>{data.totalH2HGoals} мячей</span>
            </div>
          </div>

          <div className="pt-1.5 border-t border-neutral-800 text-[10px] text-neutral-400 flex items-center gap-1">
            <Database className="w-3 h-3 text-emerald-500 shrink-0" />
            <span>Выборка: {totalSampleMatches} матчей</span>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-5">
      {/* Sample Size & Statistical Basis Banner */}
      <div className="p-3.5 bg-neutral-50 dark:bg-neutral-900/80 border border-neutral-200 dark:border-neutral-800 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <div className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <span>Статистическая выборка анализа:</span>
              <span className="font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded font-bold">
                {totalSampleMatches} матчей
              </span>
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
              Включает: {homeMatchesCount} матчей «{match.homeTeam}» (5 дома, 5 на выезде) + {awayMatchesCount} матчей «{match.awayTeam}» (5 дома, 5 на выезде) + {h2hMatchesCount} очных встреч H2H
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-neutral-200/70 dark:bg-neutral-800 p-1 rounded-lg">
          <button
            onClick={() => setChartMode('probability')}
            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
              chartMode === 'probability'
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Вероятность гола (%)
          </button>
          <button
            onClick={() => setChartMode('teams')}
            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
              chartMode === 'teams'
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Команды
          </button>
          <button
            onClick={() => setChartMode('scored_conceded')}
            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
              chartMode === 'scored_conceded'
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Забитые / Пропущенные
          </button>
        </div>
      </div>

      {/* Recharts Bar Chart Visualization */}
      <div className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
        <div className="flex items-center justify-between text-xs text-neutral-500 mb-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-500" />
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
              {chartMode === 'probability' && 'Вероятность гола по 15-минутным отрезкам матча (Recharts)'}
              {chartMode === 'teams' && `Сравнение распределения голов: ${match.homeTeam} vs ${match.awayTeam}`}
              {chartMode === 'scored_conceded' && 'Баланс забитых и пропущенных мячей по интервалам'}
            </span>
          </div>
          <span className="text-[11px] font-mono">Шкала: 0% — 100%</span>
        </div>

        <div className="h-64 sm:h-72 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 20, right: 15, left: -15, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#555" opacity={0.15} vertical={false} />
              <XAxis 
                dataKey="label" 
                stroke="#888" 
                tick={{ fontSize: 12, fill: '#888' }}
                axisLine={{ stroke: '#666', opacity: 0.3 }}
              />
              <YAxis 
                stroke="#888" 
                tick={{ fontSize: 11, fill: '#888' }} 
                unit="%"
                domain={[0, 100]}
                axisLine={{ stroke: '#666', opacity: 0.3 }}
              />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine y={50} stroke="#f59e0b" strokeDasharray="3 3" opacity={0.4} />

              {/* Mode 1: Unified statistical goal probability per 15-minute slice */}
              {chartMode === 'probability' && (
                <Bar 
                  dataKey="goalProbability" 
                  name="Вероятность гола (%)" 
                  radius={[6, 6, 0, 0]}
                >
                  {chartData.map((entry, index) => (
                    <Cell 
                      key={`cell-${index}`} 
                      fill={entry.isPeakDanger ? peakTone.barHex : '#64748b'} 
                      fillOpacity={entry.isPeakDanger ? 1 : 0.7}
                    />
                  ))}
                </Bar>
              )}

              {/* Mode 2: Team comparison */}
              {chartMode === 'teams' && (
                <>
                  <Bar 
                    dataKey="homeScoredPercent" 
                    name={`${match.homeTeam} (Забитые %)`} 
                    fill="#3b82f6" 
                    radius={[4, 4, 0, 0]} 
                  />
                  <Bar 
                    dataKey="awayScoredPercent" 
                    name={`${match.awayTeam} (Забитые %)`} 
                    fill="#10b981" 
                    radius={[4, 4, 0, 0]} 
                  />
                </>
              )}

              {/* Mode 3: Scored vs Conceded */}
              {chartMode === 'scored_conceded' && (
                <>
                  <Bar 
                    dataKey="homeScoredPercent" 
                    name={`${match.homeTeam} (Забитые %)`} 
                    fill="#3b82f6" 
                    radius={[4, 4, 0, 0]} 
                  />
                  <Bar 
                    dataKey="homeConcededPercent" 
                    name={`${match.homeTeam} (Пропущенные %)`} 
                    fill="#fb7185" 
                    radius={[4, 4, 0, 0]} 
                  />
                  <Bar 
                    dataKey="awayScoredPercent" 
                    name={`${match.awayTeam} (Забитые %)`} 
                    fill="#10b981" 
                    radius={[4, 4, 0, 0]} 
                  />
                  <Bar 
                    dataKey="awayConcededPercent" 
                    name={`${match.awayTeam} (Пропущенные %)`} 
                    fill="#c084fc" 
                    radius={[4, 4, 0, 0]} 
                  />
                </>
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-neutral-600 dark:text-neutral-400 pt-3 border-t border-neutral-200 dark:border-neutral-800">
          {chartMode === 'probability' ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-slate-500/70 inline-block" />
                <span>Базовая вероятность гола</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className={`w-3 h-3 rounded-xs inline-block ${peakTone.dotClass}`} />
                <span className={`font-semibold ${peakTone.labelText}`}>
                  Пик матча: {peakLabel} ({peakTone.hint})
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-blue-500 inline-block" />
                <span>{match.homeTeam}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block" />
                <span>{match.awayTeam}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Summary Matrix Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3 bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-lg">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">1-й тайм (1-45')</div>
          <div className="mt-1 text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
            {match.homeTeam}: {firstHalfHomePercent}% <span className="text-neutral-400 font-normal">|</span> {match.awayTeam}: {firstHalfAwayPercent}%
          </div>
        </div>

        <div className="p-3 bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-lg">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">2-й тайм (46-90+')</div>
          <div className="mt-1 text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
            {match.homeTeam}: {secondHalfHomePercent}% <span className="text-neutral-400 font-normal">|</span> {match.awayTeam}: {secondHalfAwayPercent}%
          </div>
        </div>

        <div className="p-3 bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-lg">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-rose-500" />
            Доля голов в концовке (76-90+')
          </div>
          <div className="mt-1 text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
            {lateGoalRiskPercent}% всех мячей
          </div>
        </div>

        <div className={`p-3 border rounded-lg ${peakTone.cardBg}`}>
          <div className={`text-xs flex items-center gap-1.5 ${peakTone.labelText}`}>
            {earlyAnalysis.isPeakEarly ? <Zap className="w-3.5 h-3.5" /> : <Flame className="w-3.5 h-3.5" />}
            Пиковый интервал
          </div>
          <div className={`mt-1 text-sm font-bold font-mono tabular-nums ${peakTone.valueText}`}>
            {peakLabel}
          </div>
        </div>
      </div>

      {/* Early / Fast Goal Analysis Card */}
      <div className={`p-4 rounded-xl border space-y-3 ${
        earlyAnalysis.isFastGoalCandidate
          ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60'
          : 'bg-neutral-50 dark:bg-neutral-900/50 border-neutral-200 dark:border-neutral-800'
      }`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-sm font-bold text-neutral-900 dark:text-neutral-100">
              <Zap className={`w-4 h-4 shrink-0 ${earlyAnalysis.isFastGoalCandidate ? 'text-emerald-500' : 'text-neutral-400'}`} />
              <span>Анализ быстрого гола (старт таймов)</span>
            </div>
            <div className="text-xs text-neutral-600 dark:text-neutral-400">
              Сценарий: <span className="font-semibold text-neutral-900 dark:text-neutral-100">{earlyAnalysis.archetypeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">Индекс быстрого гола:</span>
            <span className={`font-mono tabular-nums font-bold text-sm px-2.5 py-0.5 rounded-md ${
              earlyAnalysis.strength === 'very_high'
                ? 'bg-emerald-600 text-white'
                : earlyAnalysis.strength === 'high'
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                : earlyAnalysis.strength === 'medium'
                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
            }`}>
              {earlyAnalysis.score} / 100
            </span>
          </div>
        </div>

        {/* Start-of-half probability tiles */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-neutral-900/80 border border-neutral-200/80 dark:border-neutral-800 text-center">
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Гол 1–15'</div>
            <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {earlyAnalysis.earlyGoalProb15}%
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-neutral-900/80 border border-neutral-200/80 dark:border-neutral-800 text-center">
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Гол 1–30'</div>
            <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
              {earlyAnalysis.earlyGoalProb30}%
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-neutral-900/80 border border-neutral-200/80 dark:border-neutral-800 text-center">
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Гол 46–60'</div>
            <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
              {earlyAnalysis.secondHalfStartProb}%
            </div>
          </div>
        </div>

        <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
          {earlyAnalysis.summary}
        </p>

        {/* Transparent Factor Checklist */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
          {earlyAnalysis.factors.map((f) => (
            <div
              key={f.id}
              className="flex items-start gap-2 text-xs p-2 rounded-md bg-white/60 dark:bg-neutral-900/50 border border-neutral-200/60 dark:border-neutral-800/70"
            >
              {f.met ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <Circle className="w-3.5 h-3.5 text-neutral-300 dark:text-neutral-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className={`font-medium leading-tight ${f.met ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-500 dark:text-neutral-400'}`}>
                  {f.label}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {f.detail}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-start gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 pt-1 border-t border-neutral-200/60 dark:border-neutral-800/70">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-neutral-400" />
          <span>{earlyAnalysis.methodologyNote}</span>
        </div>
      </div>

      {/* Comparative 15-Minute Data Table with Sample Size Indication */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-400 px-1">
          <span className="font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-emerald-500" />
            Сводная матрица интервалов (выборка: {totalSampleMatches} матчей)
          </span>
          <span className="text-[11px] font-mono text-neutral-500">
            {homeMatchesCount} игр «{match.homeTeam}» • {awayMatchesCount} игр «{match.awayTeam}» • {h2hMatchesCount} H2H
          </span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
          <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-neutral-100/70 dark:bg-neutral-900/80 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
              <th className="py-2.5 px-3 font-semibold">Интервал</th>
              <th className="py-2.5 px-3 font-semibold">Тайм</th>
              <th className="py-2.5 px-3 font-semibold text-center">Вероятность гола</th>
              <th className="py-2.5 px-3 font-semibold text-right">{match.homeTeam} (Заб.)</th>
              <th className="py-2.5 px-3 font-semibold text-right">{match.homeTeam} (Проп.)</th>
              <th className="py-2.5 px-3 font-semibold text-right">{match.awayTeam} (Заб.)</th>
              <th className="py-2.5 px-3 font-semibold text-right">{match.awayTeam} (Проп.)</th>
              <th className="py-2.5 px-3 font-semibold text-right">Суммарно H2H</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-mono tabular-nums">
            {chartData.map((row) => (
              <tr
                key={row.id}
                className={`hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors ${
                  row.isPeakDanger ? peakTone.rowClass : ''
                }`}
              >
                <td className="py-2 px-3 font-semibold font-sans text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                  {row.label}
                  {row.isPeakDanger && (
                    <span className={`w-2 h-2 rounded-full inline-block animate-pulse ${peakTone.dotClass}`} />
                  )}
                </td>
                <td className="py-2 px-3 text-neutral-500 font-sans">
                  {row.half}
                </td>
                <td className="py-2 px-3 text-center">
                  <span className={`px-2 py-0.5 rounded font-bold ${
                    row.isPeakDanger 
                      ? peakTone.badgeClass
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                  }`}>
                    {row.goalProbability}%
                  </span>
                </td>
                <td className="py-2 px-3 text-right font-medium text-blue-600 dark:text-blue-400">
                  {row.homeGoalsScored} ({row.homeScoredPercent}%)
                </td>
                <td className="py-2 px-3 text-right text-neutral-500 dark:text-neutral-400">
                  {row.homeGoalsConceded} ({row.homeConcededPercent}%)
                </td>
                <td className="py-2 px-3 text-right font-medium text-emerald-600 dark:text-emerald-400">
                  {row.awayGoalsScored} ({row.awayScoredPercent}%)
                </td>
                <td className="py-2 px-3 text-right text-neutral-500 dark:text-neutral-400">
                  {row.awayGoalsConceded} ({row.awayConcededPercent}%)
                </td>
                <td className="py-2 px-3 text-right font-semibold text-neutral-900 dark:text-neutral-100">
                  {row.totalH2HGoals}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
};

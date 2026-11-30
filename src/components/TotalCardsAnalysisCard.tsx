import React, { useMemo, useState, useEffect } from 'react';
import { MatchAnalysis } from '../types/football';
import { analyzeTotalCards, TeamDisciplineSummary } from '../services/cardsAnalysisService';
import { ShieldAlert, Target, TrendingUp, BarChart3, CheckCircle2 } from 'lucide-react';

interface TotalCardsAnalysisCardProps {
  match: MatchAnalysis;
}

export const TotalCardsAnalysisCard: React.FC<TotalCardsAnalysisCardProps> = ({ match }) => {
  const analysis = useMemo(() => analyzeTotalCards(match), [match]);
  const [selectedLineValue, setSelectedLineValue] = useState<number>(analysis.recommendedLine.line);
  const [visibleRows, setVisibleRows] = useState<5 | 10>(10);

  useEffect(() => {
    setSelectedLineValue(analysis.recommendedLine.line);
  }, [match.id, analysis.recommendedLine.line]);

  const selectedLine = useMemo(
    () => analysis.lines.find((l) => l.line === selectedLineValue) || analysis.recommendedLine,
    [analysis.lines, analysis.recommendedLine, selectedLineValue]
  );

  // SVG Radial Gauge geometry
  const ringSize = 128;
  const strokeWidth = 10;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    circumference - (Math.min(100, Math.max(0, selectedLine.overProb)) / 100) * circumference;

  const gaugeStroke =
    selectedLine.overProb >= 62
      ? '#f59e0b'
      : selectedLine.overProb >= 45
      ? '#10b981'
      : '#64748b';

  const levelClass =
    analysis.disciplineLevel === 'high'
      ? 'text-amber-600 dark:text-amber-400'
      : analysis.disciplineLevel === 'medium'
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-neutral-600 dark:text-neutral-400';

  const homeSharePct =
    analysis.expectedTotalYellow > 0
      ? Math.round((analysis.expectedHomeYellow / analysis.expectedTotalYellow) * 100)
      : 50;
  const awaySharePct = 100 - homeSharePct;

  const maxBinProb = Math.max(...analysis.distribution.map((b) => b.probability), 10);

  const renderTeamDisciplineTable = (
    team: TeamDisciplineSummary,
    accent: 'home' | 'away'
  ) => {
    const labelColor =
      accent === 'home'
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-emerald-600 dark:text-emerald-400';
    const hitsForSelectedLine = team.matches.filter((m) => m.totalYellow > selectedLine.line).length;
    const shownMatches = team.matches.slice(0, visibleRows);

    return (
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        {/* Team Header */}
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h5 className={`text-xs font-bold truncate ${labelColor}`}>
              {team.teamName}
              <span className="text-neutral-400 font-normal ml-1.5">
                ({accent === 'home' ? 'Хозяева' : 'Гости'} · 10 матчей)
              </span>
            </h5>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
              <span>ЖК за: <strong className="text-neutral-900 dark:text-neutral-100">{team.avgYellowFor.toFixed(1)}</strong></span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>ЖК против: <strong className="text-neutral-900 dark:text-neutral-100">{team.avgYellowAgainst.toFixed(1)}</strong></span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Ср. тотал: <strong className="text-neutral-900 dark:text-neutral-100">{team.avgTotalYellow.toFixed(1)}</strong></span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Фолы: <strong className="text-neutral-900 dark:text-neutral-100">{team.avgFouls.toFixed(1)}</strong></span>
            </div>
          </div>

          <div className="text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-300 shrink-0">
            ТБ {selectedLine.line}:{' '}
            <strong
              className={
                hitsForSelectedLine >= 6
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-neutral-900 dark:text-white'
              }
            >
              {hitsForSelectedLine}/10
            </strong>
          </div>
        </div>

        {/* 10-Match Discipline Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-900/80 text-[11px] text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
                <th className="py-2 px-3 font-medium">Дата</th>
                <th className="py-2 px-3 font-medium">Соперник</th>
                <th className="py-2 px-3 font-medium text-center">Счёт</th>
                <th className="py-2 px-3 font-medium text-right">ЖК (За:Пр)</th>
                <th className="py-2 px-3 font-medium text-right">Тотал</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 font-mono tabular-nums">
              {shownMatches.map((item) => {
                const isOver = item.totalYellow > selectedLine.line;
                return (
                  <tr
                    key={item.id}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
                  >
                    <td className="py-1.5 px-3 text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {item.date}
                    </td>
                    <td className="py-1.5 px-3 font-sans text-neutral-800 dark:text-neutral-200 max-w-[145px] truncate">
                      <span className="text-[10px] font-mono text-neutral-400 mr-1.5">
                        {item.isHome ? 'Д' : 'Г'}
                      </span>
                      {item.opponent}
                    </td>
                    <td className="py-1.5 px-3 text-center text-neutral-600 dark:text-neutral-300">
                      {item.score}
                    </td>
                    <td className="py-1.5 px-3 text-right text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                      <span className="font-semibold text-neutral-900 dark:text-white">
                        {item.yellowFor}
                      </span>
                      <span className="text-neutral-400 mx-0.5">:</span>
                      <span>{item.yellowAgainst}</span>
                      {item.redCards > 0 && (
                        <span
                          className="ml-1.5 inline-block w-2 h-2.5 rounded-[1px] bg-rose-600 align-middle"
                          title="Красная карточка в матче"
                        />
                      )}
                    </td>
                    <td className="py-1.5 px-3 text-right whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          isOver
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {item.totalYellow}
                      </span>
                      <span
                        className={`ml-1.5 text-[10px] font-semibold ${
                          isOver
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-neutral-400 dark:text-neutral-500'
                        }`}
                      >
                        {isOver ? 'ТБ' : 'ТМ'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Анализ вероятности жёлтых карточек (Total Cards)
            </h4>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
            <span className="font-sans">Дисциплина за 10+10 последних матчей</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Прогноз тотала: {analysis.expectedTotalYellow.toFixed(1)} ЖК</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Риск удаления (КК): {analysis.redCardProbability}%</span>
            {analysis.isLive && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  LIVE {analysis.liveMinute}': {analysis.liveTotalYellow} ЖК ({analysis.liveHomeYellow}:{analysis.liveAwayYellow})
                </span>
              </>
            )}
          </p>
        </div>

        <div className={`flex items-center gap-1.5 text-xs font-semibold shrink-0 ${levelClass}`}>
          <Target className="w-4 h-4" />
          <span>{analysis.disciplineLabel}</span>
        </div>
      </div>

      {/* Interactive Target Line Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <span className="text-xs text-neutral-500 dark:text-neutral-400 font-medium shrink-0 pr-1">
            Линия тотала ЖК:
          </span>
          <div className="inline-flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-neutral-800/80 rounded-lg">
            {analysis.lines.map((item) => {
              const isActive = item.line === selectedLine.line;
              return (
                <button
                  key={item.line}
                  type="button"
                  onClick={() => setSelectedLineValue(item.line)}
                  className={`px-3 py-1.5 text-xs font-mono tabular-nums font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 ${
                    isActive
                      ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <span>{item.line}</span>
                  {item.isRecommended && (
                    <CheckCircle2 className="w-3 h-3 text-amber-500 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
          Оптимальный рынок:{' '}
          <strong className="text-amber-600 dark:text-amber-400">
            {analysis.recommendedLine.overProb >= analysis.recommendedLine.underProb
              ? `ТБ ${analysis.recommendedLine.line}`
              : `ТМ ${analysis.recommendedLine.line}`}
          </strong>{' '}
          (
          {Math.max(
            analysis.recommendedLine.overProb,
            analysis.recommendedLine.underProb
          )}
          %)
        </div>
      </div>

      {/* Main 2-Column Analytical Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Primary Gauge & Team Expected Yellow Cards Share */}
        <div className="lg:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-4">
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
                  {selectedLine.overProb}%
                </span>
                <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 mt-1">
                  ТБ {selectedLine.line} ЖК
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-2.5 min-w-0">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  Тотал больше {selectedLine.line}
                </span>
                <span className="text-sm font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {selectedLine.overProb}%{' '}
                  <span className="text-[11px] font-normal text-neutral-400">
                    ({selectedLine.fairOddOver.toFixed(2)})
                  </span>
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  Тотал меньше {selectedLine.line}
                </span>
                <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                  {selectedLine.underProb}%{' '}
                  <span className="text-[11px] font-normal text-neutral-400">
                    ({selectedLine.fairOddUnder.toFixed(2)})
                  </span>
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  Проход за 10+10 игр
                </span>
                <span className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-white">
                  {selectedLine.historicalOverHits}/{selectedLine.historicalSample}{' '}
                  <span className="text-[11px] font-normal text-neutral-400">
                    ({selectedLine.historicalOverRate}%)
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* Expected Yellow Cards Team Split Bar */}
          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                Ожидаемые жёлтые карточки по командам
              </span>
              <span className="font-mono tabular-nums font-bold text-neutral-900 dark:text-white">
                {analysis.expectedTotalYellow.toFixed(1)} ЖК
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-neutral-200 dark:bg-neutral-800">
              <div
                className="bg-blue-600 dark:bg-blue-500 h-full transition-all duration-300"
                style={{ width: `${homeSharePct}%` }}
                title={`${match.homeTeam}: ${analysis.expectedHomeYellow.toFixed(1)} ЖК`}
              />
              <div
                className="bg-amber-500 h-full transition-all duration-300"
                style={{ width: `${awaySharePct}%` }}
                title={`${match.awayTeam}: ${analysis.expectedAwayYellow.toFixed(1)} ЖК`}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
              <span className="text-blue-600 dark:text-blue-400 truncate pr-2">
                {match.homeTeam}: <strong>{analysis.expectedHomeYellow.toFixed(1)}</strong> ({homeSharePct}%)
              </span>
              <span className="text-amber-600 dark:text-amber-400 truncate pl-2 text-right">
                {match.awayTeam}: <strong>{analysis.expectedAwayYellow.toFixed(1)}</strong> ({awaySharePct}%)
              </span>
            </div>
          </div>
        </div>

        {/* Right: All Total Yellow Cards Lines Table */}
        <div className="lg:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs">
            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
              Вероятности по линиям тотала жёлтых карточек
            </span>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Нажмите строку для выбора линии
            </span>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-900/80 text-[11px] text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
                  <th className="py-2.5 px-3 font-medium">Тотал ЖК</th>
                  <th className="py-2.5 px-3 font-medium">Вероятность ТБ</th>
                  <th className="py-2.5 px-3 font-medium text-right">Вероятность ТМ</th>
                  <th className="py-2.5 px-3 font-medium text-right">Кэф ТБ / ТМ</th>
                  <th className="py-2.5 px-3 font-medium text-right">10+10 матчей</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 font-mono tabular-nums">
                {analysis.lines.map((row) => {
                  const isSelected = row.line === selectedLine.line;
                  return (
                    <tr
                      key={row.line}
                      onClick={() => setSelectedLineValue(row.line)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-amber-50/60 dark:bg-amber-950/25'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-bold text-neutral-900 dark:text-white whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{row.line}</span>
                          {row.isRecommended && (
                            <span className="font-sans text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              · топ
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-9 font-bold ${
                              row.overProb >= 62
                                ? 'text-amber-600 dark:text-amber-400'
                                : row.overProb >= 45
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-neutral-600 dark:text-neutral-400'
                            }`}
                          >
                            {row.overProb}%
                          </span>
                          <div className="flex-1 h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.overProb >= 62
                                  ? 'bg-amber-500'
                                  : row.overProb >= 45
                                  ? 'bg-emerald-500'
                                  : 'bg-neutral-400 dark:bg-neutral-600'
                              }`}
                              style={{ width: `${row.overProb}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-semibold ${
                          row.underProb >= 62
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {row.underProb}%
                      </td>
                      <td className="py-2.5 px-3 text-right text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                        <span>{row.fairOddOver.toFixed(2)}</span>
                        <span className="text-neutral-400 mx-1">/</span>
                        <span>{row.fairOddUnder.toFixed(2)}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                        {row.historicalOverHits}/20 ({row.historicalOverRate}%)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Poisson Probability Distribution Histogram */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-neutral-500 shrink-0" />
            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
              Распределение вероятности точного числа жёлтых карточек (Пуассон)
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
              ТБ {selectedLine.line} ({selectedLine.overProb}%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-neutral-300 dark:bg-neutral-700 inline-block" />
              ТМ {selectedLine.line} ({selectedLine.underProb}%)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-8 gap-2 items-end h-32 pt-4">
          {analysis.distribution.map((bin) => {
            const isOverThreshold = bin.value > selectedLine.line;
            const heightPct = Math.max(6, Math.round((bin.probability / maxBinProb) * 100));
            return (
              <div key={bin.label} className="flex flex-col items-center justify-end h-full gap-1.5">
                <span className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                  {bin.probability.toFixed(0)}%
                </span>
                <div className="w-full flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t transition-all duration-300 ${
                      isOverThreshold
                        ? bin.isPeak
                          ? 'bg-amber-500 dark:bg-amber-400'
                          : 'bg-amber-500/80 dark:bg-amber-500/75'
                        : bin.isPeak
                        ? 'bg-neutral-500 dark:bg-neutral-500'
                        : 'bg-neutral-300 dark:bg-neutral-700'
                    }`}
                    style={{ height: `${heightPct}%` }}
                    title={`${bin.label} ЖК: ${bin.probability.toFixed(1)}%`}
                  />
                </div>
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    bin.isPeak
                      ? 'font-bold text-neutral-900 dark:text-white'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  {bin.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Discipline Tables Controls + 10-Match Side-by-Side Breakdown */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            Статистика дисциплины команд за последние 10 матчей
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-neutral-800/80 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setVisibleRows(10)}
              className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                visibleRows === 10
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Все 10 матчей
            </button>
            <button
              type="button"
              onClick={() => setVisibleRows(5)}
              className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                visibleRows === 5
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Последние 5
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderTeamDisciplineTable(analysis.home, 'home')}
          {renderTeamDisciplineTable(analysis.away, 'away')}
        </div>
      </div>

      {/* Analytical Verdict Footer */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
        <TrendingUp className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{analysis.verdict}</p>
      </div>
    </section>
  );
};

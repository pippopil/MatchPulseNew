import React, { useMemo, useState } from 'react';
import { MatchAnalysis, FilterState } from '../types/football';
import { evaluateLiveGoalSignal, LiveGoalSignal } from '../services/liveGoalSignalService';
import { Flame, Timer, ChevronRight, Filter, ShieldCheck, AlertTriangle } from 'lucide-react';

interface LiveGoalRadarBannerProps {
  matches: MatchAnalysis[];
  selectedMatchId: string | null;
  activeSignalFilter: FilterState['liveSignalFilter'];
  onSelectMatch: (match: MatchAnalysis) => void;
  onSignalFilterChange: (filter: FilterState['liveSignalFilter']) => void;
}

interface RadarEntry {
  match: MatchAnalysis;
  signal: LiveGoalSignal;
}

export const LiveGoalRadarBanner: React.FC<LiveGoalRadarBannerProps> = ({
  matches,
  selectedMatchId,
  activeSignalFilter,
  onSelectMatch,
  onSignalFilterChange
}) => {
  const [radarView, setRadarView] = useState<'all' | 'brewing' | 'first_half_0_0'>('all');
  const [strictOnly, setStrictOnly] = useState<boolean>(false);
  const [realStatsOnly, setRealStatsOnly] = useState<boolean>(false);

  const { brewingList, firstHalf00List, allSignalEntries, strictCount, realCount } = useMemo(() => {
    const entries: RadarEntry[] = [];
    for (const m of matches) {
      if (m.status !== 'live') continue;
      const signal = evaluateLiveGoalSignal(m);
      if (signal.hasAnySignal) {
        entries.push({ match: m, signal });
      }
    }

    entries.sort((a, b) => b.signal.priorityScore - a.signal.priorityScore);

    return {
      brewingList: entries.filter((e) => e.signal.isGoalBrewing),
      firstHalf00List: entries.filter((e) => e.signal.isFirstHalf00GoalLikely),
      allSignalEntries: entries,
      strictCount: entries.filter((e) => e.signal.strictModePassed).length,
      realCount: entries.filter((e) => e.signal.hasRealStats).length
    };
  }, [matches]);

  if (allSignalEntries.length === 0) {
    return null;
  }

  const baseEntries =
    radarView === 'brewing'
      ? brewingList
      : radarView === 'first_half_0_0'
      ? firstHalf00List
      : allSignalEntries;

  const displayedEntries = baseEntries.filter((e) => {
    if (strictOnly && !e.signal.strictModePassed) return false;
    if (realStatsOnly && !e.signal.hasRealStats) return false;
    return true;
  });

  return (
    <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 space-y-3.5 shadow-xs">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Live-радар назревающих голов
            </h3>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
            <span className="font-sans">Окно 10–15 мин, конфлюенция и стоп-факторы</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              Гол: {brewingList.length}
            </span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="text-amber-600 dark:text-amber-400 font-semibold">
              1Т 0:0: {firstHalf00List.length}
            </span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Строгий 3/4+: {strictCount}
            </span>
          </p>
        </div>

        {/* Interactive View Switcher & Accuracy Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800/80 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setRadarView('all')}
              className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                radarView === 'all'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Все ({allSignalEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setRadarView('brewing')}
              className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                radarView === 'brewing'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Гол ({brewingList.length})
            </button>
            <button
              type="button"
              onClick={() => setRadarView('first_half_0_0')}
              className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                radarView === 'first_half_0_0'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              1Т 0:0 ({firstHalf00List.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setStrictOnly((v) => !v)}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              strictOnly
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 text-neutral-700 dark:text-neutral-300'
            }`}
            title="Показывать только сигналы с 3–4 подтверждениями и без стоп-факторов (максимальный проход)"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Строгий ({strictCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setRealStatsOnly((v) => !v)}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
              realStatsOnly
                ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 text-neutral-700 dark:text-neutral-300'
            }`}
            title="Показывать только матчи с реальной live-статистикой ударов и xG от провайдера"
          >
            <span>LIVE-стат ({realCount})</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onSignalFilterChange(
                activeSignalFilter === 'any_signal' ? 'all' : 'any_signal'
              )
            }
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeSignalFilter !== 'all'
                ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
            }`}
            title="Оставить в основной таблице только матчи с активным Live-сигналом гола"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{activeSignalFilter !== 'all' ? 'Все матчи' : 'Фильтр'}</span>
          </button>
        </div>
      </div>

      {/* Highlighted Live Matches Grid */}
      {displayedEntries.length === 0 ? (
        <div className="py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
          Нет live-матчей по выбранным фильтрам точности. Снимите «Строгий» или «LIVE-стат», чтобы расширить выборку.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {displayedEntries.slice(0, 6).map(({ match, signal }) => {
            const isSelected = match.id === selectedMatchId;
            const isCritical = signal.brewingSeverity === 'critical';
            const surfaceClass = isSelected
              ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
              : signal.isGoalBrewing
              ? isCritical
                ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                : 'border-rose-200 dark:border-rose-900/60 bg-neutral-50/70 dark:bg-neutral-800/40 hover:bg-rose-50/40 dark:hover:bg-rose-950/20'
              : 'border-amber-300/80 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/30';

            return (
              <button
                key={match.id}
                type="button"
                onClick={() => onSelectMatch(match)}
                className={`text-left p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2.5 ${surfaceClass}`}
              >
                {/* Top line: Minute + Score + Quality */}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 font-mono tabular-nums min-w-0">
                    <span className="font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      {signal.liveMinute}'
                    </span>
                    <span className="text-neutral-400">·</span>
                    <span className="font-extrabold text-neutral-900 dark:text-white shrink-0">
                      {match.homeScore ?? 0}:{match.awayScore ?? 0}
                    </span>
                    <span className="text-neutral-400">·</span>
                    <span className="text-neutral-500 dark:text-neutral-400 font-sans truncate">
                      {match.tournament}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                        signal.hasRealStats
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {signal.hasRealStats ? 'LIVE' : 'ОЦЕНКА'}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                        signal.confluenceCount >= 3 && !signal.blockedByStopFactor
                          ? 'bg-emerald-600 text-white'
                          : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
                      }`}
                      title="Число совпавших независимых подтверждений"
                    >
                      {signal.confluenceCount}/4
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  </div>
                </div>

                {/* Teams */}
                <div className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                  {match.homeTeam} — {match.awayTeam}
                </div>

                {/* Signal Readouts */}
                <div className="space-y-1 pt-1 border-t border-neutral-200/70 dark:border-neutral-800/80 text-[11px]">
                  {signal.isGoalBrewing && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                        <Flame className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isCritical ? 'Высокий риск гола' : 'Назревает гол'}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-300">
                        {signal.next15MinGoalProb}% (15')
                      </span>
                    </div>
                  )}

                  {signal.isFirstHalf00GoalLikely && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                        <Timer className="w-3.5 h-3.5 shrink-0" />
                        <span>1-й тайм 0:0 · ост. {signal.remainingMinutesHT}м</span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                        {signal.firstHalf00RemainingProb}%
                      </span>
                    </div>
                  )}

                  <div className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 truncate">
                    {signal.brewingReason}
                  </div>

                  {signal.stopFactors.length > 0 && (
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400 truncate">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span className="truncate">{signal.stopFactors[0]}</span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};

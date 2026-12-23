import React, { useMemo, useState } from 'react';
import { MatchAnalysis, FilterState } from '../types/football';
import { evaluateLiveGoalSignal, LiveGoalSignal } from '../services/liveGoalSignalService';
import {
  Flame,
  Timer,
  ChevronRight,
  Filter,
  ShieldCheck,
  AlertTriangle,
  TrendingUp,
  Crosshair,
  Shield
} from 'lucide-react';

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

type RadarView =
  | 'all'
  | 'first_half_0_0'
  | 'second_half_over05'
  | 'team_itb'
  | 'brewing'
  | 'dry_under';

export const LiveGoalRadarBanner: React.FC<LiveGoalRadarBannerProps> = ({
  matches,
  selectedMatchId,
  activeSignalFilter,
  onSelectMatch,
  onSignalFilterChange
}) => {
  const [radarView, setRadarView] = useState<RadarView>('all');
  const [strictOnly, setStrictOnly] = useState<boolean>(false);
  const [realStatsOnly, setRealStatsOnly] = useState<boolean>(true);

  const {
    brewingList,
    firstHalf00List,
    secondHalfList,
    teamItbList,
    dryUnderList,
    allSignalEntries,
    strictCount,
    realCount,
    waitingFor20Count
  } = useMemo(() => {
    const entries: RadarEntry[] = [];
    let waiting20 = 0;

    for (const m of matches) {
      if (m.status !== 'live') continue;
      const signal = evaluateLiveGoalSignal(m);
      if (signal.isFirstHalfWaitingFor20) waiting20 += 1;
      if (signal.hasAnySignal) {
        entries.push({ match: m, signal });
      }
    }

    entries.sort((a, b) => b.signal.priorityScore - a.signal.priorityScore);

    return {
      brewingList: entries.filter((e) => e.signal.isGoalBrewing),
      firstHalf00List: entries.filter((e) => e.signal.isFirstHalf00GoalLikely),
      secondHalfList: entries.filter((e) => e.signal.isSecondHalfOver05),
      teamItbList: entries.filter((e) => e.signal.isTeamItb),
      dryUnderList: entries.filter((e) => e.signal.isDryUnder),
      allSignalEntries: entries,
      strictCount: entries.filter((e) => e.signal.strictModePassed).length,
      realCount: entries.filter((e) => e.signal.hasRealStats).length,
      waitingFor20Count: waiting20
    };
  }, [matches]);

  if (allSignalEntries.length === 0 && waitingFor20Count === 0) {
    return null;
  }

  const baseEntries =
    radarView === 'brewing'
      ? brewingList
      : radarView === 'first_half_0_0'
      ? firstHalf00List
      : radarView === 'second_half_over05'
      ? secondHalfList
      : radarView === 'team_itb'
      ? teamItbList
      : radarView === 'dry_under'
      ? dryUnderList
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
          <div className="flex items-center gap-2 flex-wrap">
            <Flame className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Live-радар стратегий отбора
            </h3>
            {waitingFor20Count > 0 && (
              <span className="text-[10px] font-mono font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-400/40 px-1.5 py-0.5 rounded">
                Ждут 20'+ (0:0): {waitingFor20Count}
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
            <span className="font-sans">1Т 0:0 строго с 20′ · ТБ +0.5 (55–78′) · ИТБ · ТМ</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Строгий: {strictCount}
            </span>
          </p>
        </div>

        {/* Accuracy Filter Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStrictOnly((v) => !v)}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              strictOnly
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 text-neutral-700 dark:text-neutral-300'
            }`}
            title="Только реальные статы, 3–4 подтверждения и без стоп-факторов"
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
            title="Жёсткий фильтр: только матчи с реальной LIVE-статистикой ударов и xG"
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
            title="Оставить в основной таблице только матчи с активным сигналом"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{activeSignalFilter !== 'all' ? 'Все матчи' : 'Фильтр'}</span>
          </button>
        </div>
      </div>

      {/* Strategy Switcher Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
        <button
          type="button"
          onClick={() => setRadarView('all')}
          className={`px-2.5 py-1.5 font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            radarView === 'all'
              ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 border-neutral-900 dark:border-white'
              : 'bg-neutral-50 dark:bg-neutral-800/60 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700'
          }`}
        >
          Все ({allSignalEntries.length})
        </button>
        <button
          type="button"
          onClick={() => setRadarView('first_half_0_0')}
          className={`px-2.5 py-1.5 font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
            radarView === 'first_half_0_0'
              ? 'bg-amber-600 text-white border-amber-600'
              : 'bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
          }`}
        >
          <Timer className="w-3.5 h-3.5" />
          1Т 0:0 (20'+) · {firstHalf00List.length}
        </button>
        <button
          type="button"
          onClick={() => setRadarView('second_half_over05')}
          className={`px-2.5 py-1.5 font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
            radarView === 'second_half_over05'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          ТБ +0.5 (55–78') · {secondHalfList.length}
        </button>
        <button
          type="button"
          onClick={() => setRadarView('team_itb')}
          className={`px-2.5 py-1.5 font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
            radarView === 'team_itb'
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'bg-indigo-50/70 dark:bg-indigo-950/25 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5" />
          ИТБ · {teamItbList.length}
        </button>
        <button
          type="button"
          onClick={() => setRadarView('brewing')}
          className={`px-2.5 py-1.5 font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
            radarView === 'brewing'
              ? 'bg-rose-600 text-white border-rose-600'
              : 'bg-rose-50/70 dark:bg-rose-950/25 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          Гол 15' · {brewingList.length}
        </button>
        <button
          type="button"
          onClick={() => setRadarView('dry_under')}
          className={`px-2.5 py-1.5 font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
            radarView === 'dry_under'
              ? 'bg-sky-600 text-white border-sky-600'
              : 'bg-sky-50/70 dark:bg-sky-950/25 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800/60'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          ТМ / Сухой · {dryUnderList.length}
        </button>
      </div>

      {/* Highlighted Live Matches Grid */}
      {displayedEntries.length === 0 ? (
        <div className="py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
          {realStatsOnly && allSignalEntries.length > realCount
            ? 'Сейчас нет сигналов на реальных LIVE-статах по этому фильтру. Снимите «LIVE-стат», чтобы посмотреть предварительные оценки.'
            : waitingFor20Count > 0 && radarView === 'first_half_0_0'
            ? `В 1-м тайме 0:0 сейчас ${waitingFor20Count} матч(ей), ожидаем 20-ю минуту для более высокого кэфа.`
            : 'Нет live-матчей по выбранным фильтрам точности.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {displayedEntries.slice(0, 6).map(({ match, signal }) => {
            const isSelected = match.id === selectedMatchId;
            const isDryOnly = signal.isDryUnder && !signal.hasAnyGoalSignal;
            const surfaceClass = isSelected
              ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
              : isDryOnly
              ? 'border-sky-300/80 dark:border-sky-800/70 bg-sky-50/50 dark:bg-sky-950/20 hover:bg-sky-50 dark:hover:bg-sky-950/30'
              : signal.isFirstHalf00GoalLikely
              ? 'border-amber-300/80 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/30'
              : signal.isSecondHalfOver05
              ? 'border-emerald-300/80 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
              : 'border-rose-200 dark:border-rose-900/60 bg-neutral-50/70 dark:bg-neutral-800/40 hover:bg-rose-50/40 dark:hover:bg-rose-950/20';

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
                        signal.confluenceCount >= 3 && !signal.blockedByStopFactor && signal.hasRealStats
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

                {/* Strategy Readouts */}
                <div className="space-y-1 pt-1 border-t border-neutral-200/70 dark:border-neutral-800/80 text-[11px]">
                  {signal.isFirstHalf00GoalLikely && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                        <Timer className="w-3.5 h-3.5 shrink-0" />
                        <span>1Т 0:0 (20'+) · ост. {signal.remainingMinutesHT}м</span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                        {signal.firstHalf00RemainingProb}%
                      </span>
                    </div>
                  )}

                  {signal.isSecondHalfOver05 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        <span>ТБ {(match.homeScore ?? 0) + (match.awayScore ?? 0) + 0.5} до FT</span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                        {signal.secondHalfOver05Prob}%
                      </span>
                    </div>
                  )}

                  {signal.isTeamItb && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-400 truncate">
                        <Crosshair className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">ИТБ {signal.teamItbTeam} ({signal.teamItbShare}%)</span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                        {signal.teamItbProb}%
                      </span>
                    </div>
                  )}

                  {signal.isGoalBrewing && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                        <Flame className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {signal.brewingSeverity === 'critical' ? 'Сильное давление' : 'Назревает гол'}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-300">
                        {signal.next15MinGoalProb}% (15')
                      </span>
                    </div>
                  )}

                  {signal.isDryUnder && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-400">
                        <Shield className="w-3.5 h-3.5 shrink-0" />
                        <span>ТМ / сухая игра</span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-sky-700 dark:text-sky-300">
                        {signal.dryUnderProb}%
                      </span>
                    </div>
                  )}

                  <div className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 truncate">
                    {isDryOnly ? signal.dryUnderReason : signal.brewingReason}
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

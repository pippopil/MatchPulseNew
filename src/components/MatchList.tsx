import React, { useState, useEffect, useRef, useMemo } from 'react';
import { MatchAnalysis } from '../types/football';
import { formatMatchTime } from '../utils/timeFormat';
import { evaluateLiveGoalSignal, LiveGoalSignal } from '../services/liveGoalSignalService';
import { ChevronRight, Flame, ShieldAlert, Database, Timer, ArrowDownWideNarrow, Zap } from 'lucide-react';

interface MatchListProps {
  matches: MatchAnalysis[];
  selectedMatchId: string | null;
  onSelectMatch: (match: MatchAnalysis) => void;
  onResetFilters?: () => void;
}

export const MatchList: React.FC<MatchListProps> = ({
  matches,
  selectedMatchId,
  onSelectMatch,
  onResetFilters
}) => {
  // Хранилище предыдущих счетов для детекции изменений в лайве
  const previousScoresRef = useRef<Map<string, { home: number; away: number }>>(new Map());
  const [highlightedMatchIds, setHighlightedMatchIds] = useState<Set<string>>(new Set());
  const [prioritizeSignals, setPrioritizeSignals] = useState<boolean>(true);

  // Вычисляем лайв-сигналы (назревает гол / 1Т 0:0) для всех отображаемых матчей
  const { signalMap, brewingCount, firstHalf00Count, sortedMatches } = useMemo(() => {
    const map = new Map<string, LiveGoalSignal>();
    let brewing = 0;
    let fh00 = 0;

    for (const m of matches) {
      const sig = evaluateLiveGoalSignal(m);
      map.set(m.id, sig);
      if (sig.isGoalBrewing) brewing += 1;
      if (sig.isFirstHalf00GoalLikely) fh00 += 1;
    }

    const ordered = prioritizeSignals
      ? [...matches].sort((a, b) => {
          const sigA = map.get(a.id);
          const sigB = map.get(b.id);
          const prioA = sigA?.priorityScore ?? 0;
          const prioB = sigB?.priorityScore ?? 0;
          if (prioA !== prioB) return prioB - prioA;
          return 0;
        })
      : matches;

    return {
      signalMap: map,
      brewingCount: brewing,
      firstHalf00Count: fh00,
      sortedMatches: ordered
    };
  }, [matches, prioritizeSignals]);

  // Эффект отслеживания изменившихся счетов и анимации подсветки
  useEffect(() => {
    const newlyChanged = new Set<string>();

    matches.forEach((m) => {
      const prev = previousScoresRef.current.get(m.id);
      const currentHome = m.homeScore ?? 0;
      const currentAway = m.awayScore ?? 0;

      if (prev !== undefined && m.status === 'live') {
        if (prev.home !== currentHome || prev.away !== currentAway) {
          newlyChanged.add(m.id);
        }
      }

      // Сохраняем текущий счет
      previousScoresRef.current.set(m.id, { home: currentHome, away: currentAway });
    });

    if (newlyChanged.size > 0) {
      setHighlightedMatchIds((prev) => {
        const next = new Set(prev);
        newlyChanged.forEach((id) => next.add(id));
        return next;
      });

      // Автоматическое снятие подсветки через 4.5 секунды
      const timer = setTimeout(() => {
        setHighlightedMatchIds((prev) => {
          const next = new Set(prev);
          newlyChanged.forEach((id) => next.delete(id));
          return next;
        });
      }, 4500);

      return () => clearTimeout(timer);
    }
  }, [matches]);

  if (matches.length === 0) {
    return (
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-12 text-center animate-fadeIn">
        <ShieldAlert className="w-10 h-10 text-neutral-400 mx-auto mb-3" />
        <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
          Матчи по выбранным критериям не найдены
        </h3>
        <p className="mt-1 text-xs text-neutral-500 max-w-sm mx-auto">
          Попробуйте ослабить фильтры по процентам голов или отключить фильтр лайв-сигналов.
        </p>
        {onResetFilters && (
          <button
            onClick={onResetFilters}
            className="mt-4 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors shadow-xs"
          >
            Сбросить все фильтры
          </button>
        )}
      </div>
    );
  }

  const hasAnyLiveSignals = brewingCount > 0 || firstHalf00Count > 0;

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-xs animate-fadeIn">
      <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-semibold text-neutral-700 dark:text-neutral-300">
            Список матчей ({matches.length})
          </span>
          {hasAnyLiveSignals && (
            <>
              <span className="text-neutral-400" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                Назревает гол: {brewingCount}
              </span>
              <span className="text-neutral-400" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[11px] text-amber-700 dark:text-amber-400 font-semibold">
                1Т 0:0: {firstHalf00Count}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          {hasAnyLiveSignals && (
            <button
              type="button"
              onClick={() => setPrioritizeSignals((prev) => !prev)}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                prioritizeSignals
                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
              title="Поднимать матчи с активными Live-сигналами гола в верхнюю часть списка"
            >
              <ArrowDownWideNarrow className="w-3 h-3" />
              <span>Сначала горячие Live</span>
            </button>
          )}
          <span className="text-[11px] text-neutral-500 hidden lg:inline">
            Нажмите на строку матча для открытия графиков и аналитики
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse table-auto sm:table-fixed">
          <thead>
            <tr className="bg-neutral-100/70 dark:bg-neutral-800/50 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 font-semibold text-[11px]">
              <th className="py-2.5 px-2.5 w-[72px] shrink-0">Время</th>
              <th className="py-2.5 px-2 w-[108px] md:w-[124px]">Турнир</th>
              <th className="py-2.5 px-2 text-right w-[105px] md:w-[130px]">Хозяева</th>
              <th className="py-2.5 px-1 text-center w-[58px] shrink-0">Счет</th>
              <th className="py-2.5 px-2 w-[105px] md:w-[130px]">Гости</th>
              <th className="py-2.5 px-2 w-[142px] md:w-[164px]" title="Определение назревающего гола в Live и гола в 1-м тайме при счете 0:0">
                Live-сигнал
              </th>
              <th className="py-2.5 px-1.5 text-center w-[54px] shrink-0" title="Вероятность гола в 1-м тайме">1-й т. %</th>
              <th className="py-2.5 px-1.5 text-center w-[54px] shrink-0" title="Вероятность тотала больше 2.5">ТБ 2.5 %</th>
              <th className="py-2.5 px-1.5 text-center w-[70px] shrink-0" title="Пиковый 15-минутный интервал голов">Пик 15'</th>
              <th className="py-2.5 px-1.5 text-center w-[48px] shrink-0" title="Средний тотал в очных встречах (H2H)">H2H</th>
              <th className="py-2.5 px-1.5 text-center w-[74px] shrink-0" title="Количество матчей в аналитической выборке">Выборка</th>
              <th className="py-2.5 px-1 text-right w-[28px] shrink-0"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {sortedMatches.map((match, idx) => {
              const isSelected = match.id === selectedMatchId;
              const isLive = match.status === 'live';
              const isFinished = match.status === 'finished';
              const isScoreChanged = highlightedMatchIds.has(match.id);
              const signal = signalMap.get(match.id);
              const isGoalBrewing = Boolean(signal?.isGoalBrewing);
              const isFirstHalf00 = Boolean(signal?.isFirstHalf00GoalLikely);
              const isCriticalBrewing = signal?.brewingSeverity === 'critical';

              const timeInfo = formatMatchTime(
                match.startTime,
                match.displayTime,
                match.status,
                match.liveMinute,
                match.livePeriod
              );
              const totalStatsCount =
                (match.homeTeamStats?.matchesPlayed || 10) +
                (match.awayTeamStats?.matchesPlayed || 10) +
                (match.h2h?.totalMatches || 4);

              const rowBgClass = isScoreChanged
                ? 'bg-amber-100/80 dark:bg-amber-950/40 ring-2 ring-amber-400/90 shadow-md'
                : isSelected
                ? 'bg-emerald-50 dark:bg-emerald-950/25'
                : isGoalBrewing
                ? isCriticalBrewing
                  ? 'bg-rose-50/80 dark:bg-rose-950/30 hover:bg-rose-100/70 dark:hover:bg-rose-950/45'
                  : 'bg-rose-50/45 dark:bg-rose-950/18 hover:bg-rose-50/80 dark:hover:bg-rose-950/30'
                : isFirstHalf00
                ? 'bg-amber-50/65 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50';

              return (
                <tr
                  key={match.id}
                  onClick={() => onSelectMatch(match)}
                  style={{ animationDelay: `${Math.min(idx * 20, 250)}ms` }}
                  className={`cursor-pointer transition-colors duration-200 group animate-fadeIn ${rowBgClass}`}
                >
                  {/* Status / Kickoff Time */}
                  <td className="py-2.5 px-2.5 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="font-mono text-xs font-bold text-neutral-800 dark:text-neutral-200 tabular-nums">
                        {timeInfo.kickoffTime}
                      </span>
                      {isLive ? (
                        <div className="flex items-center gap-1 font-mono font-bold text-rose-600 dark:text-rose-400 mt-0.5 text-[10px] tabular-nums">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                          <span>{timeInfo.liveLabel || `${match.liveMinute}'`}</span>
                        </div>
                      ) : isFinished ? (
                        <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-medium mt-0.5 font-mono">
                          {match.displayTime === 'Отложен' ? 'Отложен' : 'Завершен'}
                        </span>
                      ) : (
                        <span className="text-[10px] text-neutral-400 font-medium mt-0.5">
                          Скоро
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Tournament */}
                  <td className="py-2.5 px-2">
                    <div
                      className="font-semibold text-neutral-900 dark:text-neutral-100 truncate max-w-[108px] md:max-w-[124px]"
                      title={match.tournament}
                    >
                      {match.tournament}
                    </div>
                    <div className="text-[10px] text-neutral-400 font-mono truncate max-w-[108px] md:max-w-[124px]">
                      {match.source}
                    </div>
                  </td>

                  {/* Home Team */}
                  <td className="py-2.5 px-2 text-right">
                    <div
                      className="font-bold text-neutral-900 dark:text-white truncate max-w-[105px] md:max-w-[130px] ml-auto"
                      title={match.homeTeam}
                    >
                      {match.homeTeam}
                    </div>
                  </td>

                  {/* Score or VS */}
                  <td className="py-2.5 px-1 text-center whitespace-nowrap">
                    {isLive ? (
                      isScoreChanged ? (
                        <div className="relative inline-block animate-scoreFlash">
                          <span className="font-mono font-black text-xs px-2 py-0.5 rounded bg-amber-400 text-neutral-950 shadow-md tabular-nums border border-amber-300 inline-flex items-center gap-0.5">
                            <span>⚽</span>
                            <span>{match.homeScore ?? 0}:{match.awayScore ?? 0}</span>
                          </span>
                        </div>
                      ) : (
                        <span
                          className={`font-mono font-extrabold text-xs px-2 py-0.5 rounded tabular-nums border inline-block ${
                            isGoalBrewing
                              ? 'bg-rose-600 text-white border-rose-500'
                              : isFirstHalf00
                              ? 'bg-amber-600 text-white border-amber-500'
                              : 'bg-neutral-900 text-white dark:bg-neutral-800 border-neutral-700/60'
                          }`}
                        >
                          {match.homeScore ?? 0} : {match.awayScore ?? 0}
                        </span>
                      )
                    ) : isFinished ? (
                      <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800/90 text-neutral-900 dark:text-neutral-100 tabular-nums border border-neutral-200 dark:border-neutral-700 inline-block">
                        {match.homeScore !== undefined && match.awayScore !== undefined
                          ? `${match.homeScore} : ${match.awayScore}`
                          : '— : —'}
                      </span>
                    ) : (
                      <span className="font-mono text-neutral-400 text-[11px] px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">
                        vs
                      </span>
                    )}
                  </td>

                  {/* Away Team */}
                  <td className="py-2.5 px-2">
                    <div
                      className="font-bold text-neutral-900 dark:text-white truncate max-w-[105px] md:max-w-[130px]"
                      title={match.awayTeam}
                    >
                      {match.awayTeam}
                    </div>
                  </td>

                  {/* Real-Time Live Goal Signal Column */}
                  <td className="py-2 px-2">
                    {isLive && signal && signal.hasAnySignal ? (
                      <div className="space-y-0.5 leading-tight">
                        {signal.isGoalBrewing && (
                          <div
                            className="flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400"
                            title={signal.brewingReason}
                          >
                            <Flame className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              Назревает гол
                            </span>
                            <span className="font-mono tabular-nums shrink-0">
                              {signal.next15MinGoalProb}%
                            </span>
                          </div>
                        )}
                        {signal.isFirstHalf00GoalLikely && (
                          <div
                            className="flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-400"
                            title={signal.firstHalf00Reason}
                          >
                            <Timer className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              1Т 0:0 (20'+) · {signal.remainingMinutesHT}м
                            </span>
                            <span className="font-mono tabular-nums shrink-0">
                              {signal.firstHalf00RemainingProb}%
                            </span>
                          </div>
                        )}
                        {signal.isSecondHalfOver05 && (
                          <div
                            className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 truncate"
                            title={signal.secondHalfOver05Reason}
                          >
                            ТБ +0.5 · {signal.secondHalfOver05Prob}%
                          </div>
                        )}
                        {signal.isTeamItb && (
                          <div
                            className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 truncate"
                            title={signal.teamItbReason}
                          >
                            ИТБ {signal.teamItbShare}% · {signal.teamItbProb}%
                          </div>
                        )}
                        {signal.isDryUnder && !signal.hasAnyGoalSignal && (
                          <div
                            className="text-[11px] font-bold text-sky-700 dark:text-sky-400 truncate"
                            title={signal.dryUnderReason}
                          >
                            ТМ / Сухой · {signal.dryUnderProb}%
                          </div>
                        )}
                        <div className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 truncate">
                          xG {signal.liveTotalXg.toFixed(2)} · ств {signal.shotsOnTarget}
                        </div>
                      </div>
                    ) : isLive && signal ? (
                      <div className="text-[10px] font-mono tabular-nums text-neutral-400 dark:text-neutral-500">
                        xG {signal.liveTotalXg.toFixed(2)} · ств {signal.shotsOnTarget}
                      </div>
                    ) : (
                      <span className="text-[10px] text-neutral-400 dark:text-neutral-600">—</span>
                    )}
                  </td>

                  {/* 1st Half Goal % */}
                  <td className="py-2.5 px-1.5 text-center font-mono tabular-nums whitespace-nowrap">
                    <span
                      className={`text-[11px] font-semibold ${
                        isFirstHalf00
                          ? 'text-amber-700 dark:text-amber-400 font-bold'
                          : match.metrics.firstHalfGoalProb >= 75
                          ? 'text-purple-700 dark:text-purple-300 font-bold'
                          : 'text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      {isFirstHalf00 && signal ? `${signal.firstHalf00RemainingProb}%` : `${match.metrics.firstHalfGoalProb}%`}
                    </span>
                  </td>

                  {/* Over 2.5 % */}
                  <td className="py-2.5 px-1.5 text-center font-mono tabular-nums whitespace-nowrap">
                    <span
                      className={`text-[11px] font-semibold ${
                        match.metrics.predTotalOver25 >= 75
                          ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                          : 'text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      {match.metrics.predTotalOver25}%
                    </span>
                  </td>

                  {/* Peak 15-min Interval */}
                  <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                    {(() => {
                      const peak = match.metrics.highestScoringInterval || '';
                      const isEarlyFirst = peak.startsWith('1-15') || peak.startsWith('16-30');
                      const isEarlySecond = peak.startsWith('46-60');
                      const isLate = peak.startsWith('76-90');
                      const showZap = Boolean(match.metrics.earlyGoalAnalysis?.isFastGoalCandidate && (isEarlyFirst || isEarlySecond));
                      const toneClass = isEarlyFirst
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : isEarlySecond
                        ? 'text-sky-700 dark:text-sky-400 font-semibold'
                        : isLate
                        ? 'text-rose-700 dark:text-rose-400 font-medium'
                        : 'text-amber-700 dark:text-amber-300 font-medium';
                      return (
                        <span
                          className={`inline-flex items-center gap-0.5 text-[11px] font-mono ${toneClass}`}
                          title={match.metrics.earlyGoalAnalysis?.archetypeLabel || 'Пиковый интервал'}
                        >
                          {showZap && <Zap className="w-3 h-3 shrink-0" />}
                          <span>{peak}</span>
                        </span>
                      );
                    })()}
                  </td>

                  {/* H2H Total Goals */}
                  <td className="py-2.5 px-1.5 text-center font-mono tabular-nums font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap text-[11px]">
                    {match.h2h.avgTotalGoals.toFixed(2)}
                  </td>

                  {/* Sample Matches Count */}
                  <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                    <span
                      className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 text-[11px]"
                      title={`${match.homeTeamStats?.matchesPlayed || 10} матчей хозяев + ${match.awayTeamStats?.matchesPlayed || 10} матчей гостей + ${match.h2h?.totalMatches || 4} H2H`}
                    >
                      <Database className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                      <span>{totalStatsCount}</span>
                    </span>
                  </td>

                  {/* Action Chevron */}
                  <td className="py-2.5 px-1 text-right whitespace-nowrap">
                    <button
                      className={`p-1 rounded-md transition-colors ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-white group-hover:bg-neutral-100 dark:group-hover:bg-neutral-800'
                      }`}
                      title="Подробный анализ матча"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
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

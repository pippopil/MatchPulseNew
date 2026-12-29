import React, { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { MatchAnalysis, TelegramConfig } from '../types/football';
import { GoalIntervalChart } from './GoalIntervalChart';
import { PressureZoneHeatmap } from './PressureZoneHeatmap';
import { OutcomeProbabilityPieChart } from './OutcomeProbabilityPieChart';
import { TeamLineupsView } from './TeamLineupsView';
import { RecentGoalsComparisonCard } from './RecentGoalsComparisonCard';
import { TeamStreaksCard } from './TeamStreaksCard';
import { ExpectedGoalsComparisonCard } from './ExpectedGoalsComparisonCard';
import { FirstHalfGoalAnalysisCard } from './FirstHalfGoalAnalysisCard';
import { LiveOddsChangesTable } from './LiveOddsChangesTable';
import { BookmakerOddsComparisonCard } from './BookmakerOddsComparisonCard';

const MatchDynamicsD3Chart = lazy(() =>
  import('./MatchDynamicsD3Chart').then((m) => ({ default: m.MatchDynamicsD3Chart }))
);
const AttackIntensityHeatmapD3 = lazy(() =>
  import('./AttackIntensityHeatmapD3').then((m) => ({ default: m.AttackIntensityHeatmapD3 }))
);
import { LiveExpectedGoalsCard } from './LiveExpectedGoalsCard';
import { TotalCornersAnalysisCard } from './TotalCornersAnalysisCard';
import { DrawProbabilityAnalysisCard } from './DrawProbabilityAnalysisCard';
import { FormIndexCard } from './FormIndexCard';
import { TotalCardsAnalysisCard } from './TotalCardsAnalysisCard';
import { MarginCalculatorCard } from './MarginCalculatorCard';
import { XGPossessionHalvesChart } from './XGPossessionHalvesChart';
import { AdSlot } from './AdSlot';
import { formatMatchTime } from '../utils/timeFormat';
import { buildBookmakerComparison } from '../services/bookmakerArbitrageService';
import { analyzeTotalCorners } from '../services/cornersAnalysisService';
import { analyzeDrawProbability } from '../services/drawProbabilityService';
import { analyzeTotalCards } from '../services/cardsAnalysisService';
import { calculateMarketMargin, getMatchDefaultOdds } from '../services/marginCalculatorService';
import { evaluateLiveGoalSignal } from '../services/liveGoalSignalService';
import {
  analyzeH2HDominance,
  hasH2HAlertBeenSent,
  sendH2HDominanceTelegramAlert
} from '../services/telegramService';
import { 
  Trophy, 
  Flame, 
  Calendar, 
  Target, 
  Clock, 
  TrendingUp, 
  ShieldCheck, 
  AlertCircle,
  X,
  Database,
  Users,
  Crosshair,
  LineChart,
  Timer,
  Send,
  CheckCircle2,
  SlidersHorizontal,
  ArrowUpDown,
  Scale,
  Flag,
  Equal,
  ShieldAlert,
  Calculator,
  LayoutDashboard,
  ChevronRight
} from 'lucide-react';

type DetailTab =
  | 'summary'
  | 'intervals'
  | 'first_half'
  | 'xg'
  | 'corners'
  | 'draw'
  | 'cards'
  | 'margin'
  | 'dynamics'
  | 'live_odds'
  | 'bookmakers'
  | 'heatmap'
  | 'form'
  | 'lineups'
  | 'streaks'
  | 'h2h'
  | 'recent'
  | 'live';

type DetailTabGroup = 'overview' | 'markets' | 'live' | 'teams' | 'calc';

const TAB_TO_GROUP: Record<DetailTab, DetailTabGroup> = {
  summary: 'overview',
  intervals: 'overview',
  first_half: 'overview',
  xg: 'overview',
  corners: 'markets',
  draw: 'markets',
  cards: 'markets',
  bookmakers: 'markets',
  dynamics: 'live',
  heatmap: 'live',
  live_odds: 'live',
  live: 'live',
  form: 'teams',
  recent: 'teams',
  h2h: 'teams',
  streaks: 'teams',
  lineups: 'teams',
  margin: 'calc'
};

interface MatchDetailProps {
  match: MatchAnalysis;
  telegramConfig?: TelegramConfig;
  lastH2HAlertKey?: string | null;
  onOpenTelegramSettings?: () => void;
  onClose?: () => void;
}

export const MatchDetail: React.FC<MatchDetailProps> = ({
  match,
  telegramConfig,
  lastH2HAlertKey,
  onOpenTelegramSettings,
  onClose
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('summary');
  const activeGroup: DetailTabGroup = TAB_TO_GROUP[activeTab];
  const [h2hPushState, setH2hPushState] = useState<{
    status: 'idle' | 'sending' | 'sent' | 'error';
    message?: string;
  }>({ status: 'idle' });

  const { h2h, homeTeamStats, awayTeamStats, metrics } = match;

  const bookmakerComparison = useMemo(() => buildBookmakerComparison(match), [match]);
  const cornersSummary = useMemo(() => analyzeTotalCorners(match), [match]);
  const drawSummary = useMemo(() => analyzeDrawProbability(match), [match]);
  const cardsSummary = useMemo(() => analyzeTotalCards(match), [match]);
  const marginPreview = useMemo(() => {
    const def = getMatchDefaultOdds(match);
    const res = calculateMarketMargin([
      { id: '1', label: 'П1', odd: def.threeWay.homeWin },
      { id: 'x', label: 'X', odd: def.threeWay.draw },
      { id: '2', label: 'П2', odd: def.threeWay.awayWin }
    ]);
    return res.isValid ? res.marginPercent : 0;
  }, [match]);
  const liveGoalSignal = useMemo(() => evaluateLiveGoalSignal(match), [match]);

  const h2hDominance = useMemo(
    () =>
      analyzeH2HDominance(
        match,
        telegramConfig?.minH2HWinRatePercent ?? 70,
        telegramConfig?.minH2HMatches ?? 3
      ),
    [match, telegramConfig?.minH2HWinRatePercent, telegramConfig?.minH2HMatches]
  );

  useEffect(() => {
    setH2hPushState({ status: 'idle' });
  }, [match.id]);

  useEffect(() => {
    if (activeTab === 'live_odds' && match.status !== 'live') {
      setActiveTab('summary');
    } else if (activeTab === 'live' && (!match.liveEvents || match.liveEvents.length === 0)) {
      setActiveTab('summary');
    } else if (activeTab === 'bookmakers' && !bookmakerComparison) {
      setActiveTab('summary');
    }
  }, [match.id, match.status, match.liveEvents, bookmakerComparison, activeTab]);

  const isTelegramConfigured = Boolean(
    telegramConfig?.botToken?.trim() && telegramConfig?.chatId?.trim()
  );
  const isAutoPushActive = Boolean(
    telegramConfig?.enabled && telegramConfig?.notifyOnH2HDominance && isTelegramConfigured
  );
  const isH2HPushDelivered = useMemo(() => {
    if (h2hPushState.status === 'sent') return true;
    return hasH2HAlertBeenSent(match, h2hDominance);
  }, [match, h2hDominance, h2hPushState.status, lastH2HAlertKey]);

  const handleManualH2HPush = async () => {
    if (!telegramConfig || !isTelegramConfigured) {
      onOpenTelegramSettings?.();
      return;
    }

    setH2hPushState({ status: 'sending', message: 'Отправка сигнала в Telegram...' });
    try {
      const res = await sendH2HDominanceTelegramAlert(match, telegramConfig, { force: true });
      if (res.success) {
        setH2hPushState({
          status: 'sent',
          message: 'H2H-уведомление доставлено в Telegram'
        });
      } else {
        setH2hPushState({
          status: 'error',
          message: res.message || 'Не удалось отправить сообщение в Telegram'
        });
      }
    } catch (err: any) {
      setH2hPushState({
        status: 'error',
        message: err?.message || 'Ошибка соединения с Telegram'
      });
    }
  };

  const homeMatchesCount = homeTeamStats?.matchesPlayed || 0;
  const awayMatchesCount = awayTeamStats?.matchesPlayed || 0;
  const h2hMatchesCount = h2h?.totalMatches || 0;
  const totalSampleMatches = homeMatchesCount + awayMatchesCount + h2hMatchesCount;
  const hasRealSample = Boolean(match.isRealForm || match.isRealH2H || homeTeamStats?.isReal || awayTeamStats?.isReal || h2h?.isReal);

  const timeInfo = formatMatchTime(
    match.startTime,
    match.displayTime,
    match.status,
    match.liveMinute,
    match.livePeriod
  );

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xs overflow-hidden">
      {/* Top Match Header - Light & Dark theme responsive */}
      <div className="p-4 md:p-6 bg-neutral-50/70 dark:bg-neutral-900 text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 relative transition-colors">
        <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 mb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-neutral-900 dark:text-neutral-200">{match.tournament}</span>
            <span>·</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-mono font-medium">{match.source}</span>
            <span>·</span>
            {match.statsLoading ? (
              <span className="bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-500/30 px-2 py-0.5 rounded font-mono font-semibold flex items-center gap-1 text-[11px]">
                <Database className="w-3 h-3 animate-pulse" />
                Загрузка реальной статистики...
              </span>
            ) : hasRealSample && totalSampleMatches > 0 ? (
              <span className="bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded font-mono font-bold flex items-center gap-1 text-[11px]">
                <Database className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
                {match.statsSource ? `${match.statsSource}: ` : 'Статистика: '}
                {totalSampleMatches} матчей ({homeMatchesCount}+{awayMatchesCount}+{h2hMatchesCount} H2H)
              </span>
            ) : (
              <span className="bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-300 dark:border-neutral-700 px-2 py-0.5 rounded font-mono flex items-center gap-1 text-[11px]">
                <Database className="w-3 h-3" />
                Нет данных о форме/H2H
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {match.status === 'live' ? (
              <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-mono font-bold">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                <span>{timeInfo.kickoffTime} · LIVE {timeInfo.liveLabel || `${match.liveMinute}'`}</span>
              </div>
            ) : match.status === 'finished' ? (
              <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300 font-mono">
                <span className="px-2 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-emerald-700 dark:text-emerald-400 text-xs font-bold border border-neutral-300 dark:border-neutral-700">
                  Матч завершен (FT)
                </span>
                <span>{timeInfo.kickoffTime}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300 font-mono">
                <Clock className="w-3.5 h-3.5 text-neutral-400" />
                <span>{timeInfo.fullDisplay}</span>
              </div>
            )}

            {onClose && (
              <button
                onClick={onClose}
                className="p-1 rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-800 transition-colors"
                title="Закрыть"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Score & Teams */}
        <div className="grid grid-cols-1 md:grid-cols-3 items-center gap-3 md:gap-4 py-2">
          {/* Home Team */}
          <div className="flex items-center justify-center md:justify-end gap-3">
            <div className="text-center md:text-right">
              <h3 className="text-base sm:text-lg md:text-xl font-bold tracking-tight text-neutral-900 dark:text-white">
                {match.homeTeam}
              </h3>
              <div className="flex items-center gap-1 justify-center md:justify-end mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                <span>Форма:</span>
                {homeTeamStats.form && homeTeamStats.form.length > 0 ? (
                  <div className="flex gap-1 font-mono font-bold text-[10px]" title="Последние матчи (слева старейший, справа последний)">
                    {homeTeamStats.form.map((res, i) => (
                      <span
                        key={i}
                        className={`w-4 h-4 rounded-xs flex items-center justify-center font-bold text-white ${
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
                ) : (
                  <span className="text-[11px] font-mono text-neutral-400">
                    {match.statsLoading ? '...' : '—'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Central Score or Time */}
          <div className="text-center bg-white dark:bg-neutral-800/80 py-2.5 sm:py-3 px-5 sm:px-6 rounded-xl border border-neutral-200 dark:border-neutral-700/60 max-w-[200px] mx-auto w-full shadow-2xs">
            {match.status === 'live' ? (
              <>
                <div className="text-2xl md:text-3xl font-extrabold font-mono tabular-nums tracking-wider text-neutral-900 dark:text-white">
                  {match.homeScore ?? 0} : {match.awayScore ?? 0}
                </div>
                <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 mt-1">
                  {match.halfTimeScore
                    ? `1-й тайм: ${match.halfTimeScore}`
                    : match.livePeriod || 'Идёт матч'}
                </div>
              </>
            ) : match.status === 'finished' ? (
              <>
                <div className="text-2xl md:text-3xl font-extrabold font-mono tabular-nums tracking-wider text-neutral-900 dark:text-white">
                  {match.homeScore !== undefined && match.awayScore !== undefined
                    ? `${match.homeScore} : ${match.awayScore}`
                    : '— : —'}
                </div>
                <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-1 font-bold">
                  {match.displayTime === 'Отложен' ? 'Матч отложен' : 'Итоговый счет (FT)'}
                </div>
              </>
            ) : (
              <>
                <div className="text-xl md:text-2xl font-bold font-mono tracking-wider text-emerald-600 dark:text-emerald-400">
                  {timeInfo.kickoffTime}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                  {timeInfo.fullDisplay}
                </div>
              </>
            )}
          </div>

          {/* Away Team */}
          <div className="flex items-center justify-center md:justify-start gap-3">
            <div className="text-center md:text-left">
              <h3 className="text-base sm:text-lg md:text-xl font-bold tracking-tight text-neutral-900 dark:text-white">
                {match.awayTeam}
              </h3>
              <div className="flex items-center justify-center md:justify-start gap-1 mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                <span>Форма:</span>
                {awayTeamStats.form && awayTeamStats.form.length > 0 ? (
                  <div className="flex gap-1 font-mono font-bold text-[10px]" title="Последние матчи (слева старейший, справа последний)">
                    {awayTeamStats.form.map((res, i) => (
                      <span
                        key={i}
                        className={`w-4 h-4 rounded-xs flex items-center justify-center font-bold text-white ${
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
                ) : (
                  <span className="text-[11px] font-mono text-neutral-400">
                    {match.statsLoading ? '...' : '—'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Odds Strip */}
        {match.odds && (
          <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between text-xs gap-3">
            <div className="flex items-center gap-3 text-neutral-500 dark:text-neutral-400 flex-wrap">
              <span>Котировки исходов:</span>
              <span className="font-mono text-neutral-700 dark:text-neutral-200">П1: <strong className="text-neutral-900 dark:text-white">{match.odds.homeWin}</strong></span>
              <span className="font-mono text-neutral-700 dark:text-neutral-200">X: <strong className="text-neutral-900 dark:text-white">{match.odds.draw}</strong></span>
              <span className="font-mono text-neutral-700 dark:text-neutral-200">П2: <strong className="text-neutral-900 dark:text-white">{match.odds.awayWin}</strong></span>
              <span className="font-mono text-neutral-700 dark:text-neutral-200">ТБ 2.5: <strong className="text-neutral-900 dark:text-white">{match.odds.totalOver25}</strong></span>
              <span className="font-mono text-neutral-700 dark:text-neutral-200">ТМ 2.5: <strong className="text-neutral-900 dark:text-white">{match.odds.totalUnder25}</strong></span>
            </div>

            <div className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400 text-[11px] flex-wrap">
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              <span>Вероятность ТБ 2.5: <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{metrics.predTotalOver25}%</strong></span>
              <span>·</span>
              <span>Обе забьют: <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{metrics.predBTTS}%</strong></span>
              <span>·</span>
              {hasRealSample && totalSampleMatches > 0 ? (
                <span className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold flex items-center gap-1 bg-emerald-50 dark:bg-neutral-800 border border-emerald-500/20 dark:border-neutral-700 px-2 py-0.5 rounded">
                  <Database className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
                  Выборка: {totalSampleMatches} матчей ({homeMatchesCount}+{awayMatchesCount}+{h2hMatchesCount} H2H)
                </span>
              ) : (
                <span className="text-neutral-500 dark:text-neutral-400 font-mono flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 px-2 py-0.5 rounded">
                  <Database className="w-3 h-3" />
                  {match.statsLoading ? 'Загрузка...' : 'Выборка: нет данных'}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Real-Time Live Strategies Signal Strip */}
        {liveGoalSignal.hasAnySignal && (
          <div
            className={`mt-4 p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              liveGoalSignal.isDryUnder && !liveGoalSignal.hasAnyGoalSignal
                ? 'bg-sky-50/80 dark:bg-sky-950/25 border-sky-300/80 dark:border-sky-800/70'
                : liveGoalSignal.isGoalBrewing
                ? 'bg-rose-50/80 dark:bg-rose-950/25 border-rose-300/80 dark:border-rose-800/70'
                : liveGoalSignal.isSecondHalfOver05
                ? 'bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-300/80 dark:border-emerald-800/70'
                : 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-300/80 dark:border-amber-800/70'
            }`}
          >
            <div className="space-y-1 min-w-0">
              {liveGoalSignal.isFirstHalf00GoalLikely && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <Timer className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">
                    1-й тайм 0:0 (20'+ · {liveGoalSignal.liveMinute}') — гол до перерыва
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                    {liveGoalSignal.firstHalf00RemainingProb}%
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                    Ост. {liveGoalSignal.remainingMinutesHT} мин
                  </span>
                </div>
              )}

              {liveGoalSignal.isSecondHalfOver05 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">
                    ТБ {(match.homeScore ?? 0) + (match.awayScore ?? 0) + 0.5} до конца матча (55–78')
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                    {liveGoalSignal.secondHalfOver05Prob}%
                  </span>
                </div>
              )}

              {liveGoalSignal.isTeamItb && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <Crosshair className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">
                    ИТБ {liveGoalSignal.teamItbTeam} (доминир. {liveGoalSignal.teamItbShare}%)
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-300">
                    {liveGoalSignal.teamItbProb}%
                  </span>
                </div>
              )}

              {liveGoalSignal.isGoalBrewing && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <Flame className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">
                    {liveGoalSignal.brewingSeverity === 'critical'
                      ? 'Критическое давление — назревает гол'
                      : 'По live-статистике назревает гол'}
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">
                    Шанс в 15': {liveGoalSignal.next15MinGoalProb}%
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">·</span>
                  <span className="text-neutral-700 dark:text-neutral-300">
                    Давит: <strong>{liveGoalSignal.attackingTeam}</strong>
                  </span>
                </div>
              )}

              {liveGoalSignal.isDryUnder && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">
                    ТМ / сухая игра (мало моментов)
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-bold text-sky-700 dark:text-sky-300">
                    {liveGoalSignal.dryUnderProb}%
                  </span>
                </div>
              )}

              <div className="text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                {liveGoalSignal.isDryUnder && !liveGoalSignal.hasAnyGoalSignal
                  ? liveGoalSignal.dryUnderReason
                  : liveGoalSignal.brewingReason}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {liveGoalSignal.isFirstHalf00GoalLikely && (
                <button
                  type="button"
                  onClick={() => setActiveTab('first_half')}
                  className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-neutral-900 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors whitespace-nowrap shrink-0"
                >
                  Анализ 1-го тайма
                </button>
              )}
              {(liveGoalSignal.isGoalBrewing || liveGoalSignal.isSecondHalfOver05 || liveGoalSignal.isTeamItb) && (
                <button
                  type="button"
                  onClick={() => setActiveTab('xg')}
                  className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Live xG и моменты
                </button>
              )}
            </div>
          </div>
        )}

        {/* H2H Win-Rate Anomaly Telegram Push Strip */}
        {h2hDominance.isAnomaly && (
          <div className="mt-4 p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-300/70 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Trophy className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs min-w-0">
                <div className="font-semibold text-neutral-900 dark:text-neutral-100 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>
                    {h2hDominance.severity === 'extreme'
                      ? 'Критическое доминирование в H2H'
                      : 'Аномалия побед в H2H'}
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300 font-bold">
                    {h2hDominance.dominantTeam} ({h2hDominance.winRatePercent}%)
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span className="font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                    {h2hDominance.dominantWins} из {h2hDominance.totalMatches} побед ({h2hDominance.dominantGoals}:{h2hDominance.opponentGoals})
                  </span>
                </div>
                <div className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {isH2HPushDelivered ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      Push отправлен в Telegram
                    </span>
                  ) : isAutoPushActive ? (
                    <span>Авто-push активен (порог ≥ {h2hDominance.thresholdPercent}%)</span>
                  ) : isTelegramConfigured ? (
                    <span>Авто-push выключен в настройках Telegram</span>
                  ) : (
                    <span>Подключите Telegram-бота для авто-уведомлений</span>
                  )}
                  {h2hPushState.status === 'error' && h2hPushState.message && (
                    <>
                      <span>·</span>
                      <span className="text-rose-600 dark:text-rose-400">{h2hPushState.message}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('h2h')}
                className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              >
                Детали H2H
              </button>
              {isTelegramConfigured ? (
                <button
                  type="button"
                  onClick={handleManualH2HPush}
                  disabled={h2hPushState.status === 'sending'}
                  className="px-3 py-1.5 text-[11px] font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3 h-3" />
                  <span>
                    {h2hPushState.status === 'sending'
                      ? 'Отправка...'
                      : isH2HPushDelivered
                      ? 'Повторить в Telegram'
                      : 'Отправить в Telegram'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenTelegramSettings?.()}
                  className="px-3 py-1.5 text-[11px] font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors inline-flex items-center gap-1.5"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Настроить Telegram</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Grouped Category Navigation Tabs */}
      {(() => {
        const groups: Array<{
          id: DetailTabGroup;
          label: string;
          icon: React.ReactNode;
          defaultTab: DetailTab;
          accent: string;
          dot?: boolean;
        }> = [
          {
            id: 'overview',
            label: 'Обзор',
            icon: <LayoutDashboard className="w-3.5 h-3.5" />,
            defaultTab: 'summary',
            accent: 'bg-emerald-600 text-white shadow-xs'
          },
          {
            id: 'markets',
            label: 'Рынки',
            icon: <Scale className="w-3.5 h-3.5" />,
            defaultTab: 'corners',
            accent: 'bg-amber-600 text-white shadow-xs',
            dot: Boolean(bookmakerComparison?.hasAnyArbitrage)
          },
          {
            id: 'live',
            label: 'Лайв',
            icon: <Flame className="w-3.5 h-3.5" />,
            defaultTab: 'dynamics',
            accent: 'bg-rose-600 text-white shadow-xs',
            dot: match.status === 'live'
          },
          {
            id: 'teams',
            label: 'Команды',
            icon: <Users className="w-3.5 h-3.5" />,
            defaultTab: 'form',
            accent: 'bg-blue-600 text-white shadow-xs',
            dot: h2hDominance.isAnomaly
          },
          {
            id: 'calc',
            label: 'Маржа',
            icon: <Calculator className="w-3.5 h-3.5" />,
            defaultTab: 'margin',
            accent: 'bg-emerald-600 text-white shadow-xs'
          }
        ];

        const subTabsByGroup: Record<
          DetailTabGroup,
          Array<{
            id: DetailTab;
            label: string;
            badge?: string;
            icon?: React.ReactNode;
            activeClass: string;
          }>
        > = {
          overview: [
            {
              id: 'summary',
              label: 'Сводка',
              icon: <LayoutDashboard className="w-3.5 h-3.5" />,
              activeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/70'
            },
            {
              id: 'intervals',
              label: "Интервалы 15'",
              badge: `${totalSampleMatches}`,
              activeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/70'
            },
            {
              id: 'first_half',
              label: '1-й тайм',
              icon: <Timer className="w-3.5 h-3.5" />,
              activeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/70'
            },
            {
              id: 'xg',
              label: 'xG и моменты',
              icon: <Crosshair className="w-3.5 h-3.5" />,
              activeClass: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-400/70'
            }
          ],
          markets: [
            {
              id: 'corners',
              label: 'Угловые',
              badge: `~${cornersSummary.expectedTotalCorners.toFixed(1)}`,
              icon: <Flag className="w-3.5 h-3.5" />,
              activeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/70'
            },
            {
              id: 'draw',
              label: 'Ничья',
              badge: `${drawSummary.displayDrawProb}%`,
              icon: <Equal className="w-3.5 h-3.5" />,
              activeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-400/70'
            },
            {
              id: 'cards',
              label: 'Карточки ЖК',
              badge: `~${cardsSummary.expectedTotalYellow.toFixed(1)}`,
              icon: <ShieldAlert className="w-3.5 h-3.5" />,
              activeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-400/70'
            },
            ...(bookmakerComparison
              ? [
                  {
                    id: 'bookmakers' as DetailTab,
                    label: 'Букмекеры',
                    badge: bookmakerComparison.hasAnyArbitrage
                      ? `+${bookmakerComparison.bestArbitrageRoi.toFixed(1)}%`
                      : undefined,
                    icon: <Scale className="w-3.5 h-3.5" />,
                    activeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/70'
                  }
                ]
              : [])
          ],
          live: [
            {
              id: 'dynamics',
              label: 'Динамика',
              icon: <LineChart className="w-3.5 h-3.5" />,
              activeClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-400/70'
            },
            {
              id: 'heatmap',
              label: 'Давление',
              icon: <Flame className="w-3.5 h-3.5" />,
              activeClass: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-400/70'
            },
            ...(match.status === 'live'
              ? [
                  {
                    id: 'live_odds' as DetailTab,
                    label: "Коэфф. 30'",
                    icon: <ArrowUpDown className="w-3.5 h-3.5" />,
                    activeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/70'
                  }
                ]
              : []),
            ...(match.liveEvents && match.liveEvents.length > 0
              ? [
                  {
                    id: 'live' as DetailTab,
                    label: 'События',
                    badge: `${match.liveEvents.length}`,
                    activeClass: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-400/70'
                  }
                ]
              : [])
          ],
          teams: [
            {
              id: 'form',
              label: 'Форма',
              icon: <TrendingUp className="w-3.5 h-3.5" />,
              activeClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-400/70'
            },
            {
              id: 'recent',
              label: 'Матчи',
              badge: `${homeMatchesCount + awayMatchesCount}`,
              activeClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-400/70'
            },
            {
              id: 'h2h',
              label: 'Очные H2H',
              badge: h2hDominance.isAnomaly ? `${h2hDominance.winRatePercent}%` : `${h2h.totalMatches}`,
              activeClass: h2hDominance.isAnomaly
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-400/70'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/70'
            },
            {
              id: 'streaks',
              label: 'Серии',
              icon: <Trophy className="w-3.5 h-3.5" />,
              activeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-400/70'
            },
            {
              id: 'lineups',
              label: 'Составы',
              icon: <Users className="w-3.5 h-3.5" />,
              activeClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-400/70'
            }
          ],
          calc: [
            {
              id: 'margin',
              label: 'Калькулятор маржи',
              badge: `${marginPreview.toFixed(1)}%`,
              icon: <Calculator className="w-3.5 h-3.5" />,
              activeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/70'
            }
          ]
        };

        const currentSubTabs = subTabsByGroup[activeGroup];

        return (
          <div className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-900/70">
            {/* Row 1: 5 equal-width primary category tabs (always visible on 360px+ without scrolling) */}
            <div className="px-2 sm:px-4 md:px-6 pt-2.5 pb-2">
              <div className="grid grid-cols-5 gap-1 sm:gap-1.5 p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-800/80">
                {groups.map((g) => {
                  const isActive = activeGroup === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setActiveTab(g.defaultTab)}
                      className={`relative py-2 px-1 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap ${
                        isActive
                          ? g.accent
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {g.icon}
                      <span className="leading-none">{g.label}</span>
                      {g.dot && !isActive && (
                        <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-rose-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 2: Contextual sub-tabs (hidden when the group only has 1 tab) */}
            {currentSubTabs.length > 1 && (
              <div className="px-2 sm:px-4 md:px-6 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {currentSubTabs.map((tab) => {
                  const isSelected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`py-1.5 px-2.5 sm:px-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                        isSelected
                          ? tab.activeClass
                          : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                      {tab.badge && (
                        <span className="text-[10px] font-mono tabular-nums opacity-85 font-bold">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Main Tab Content */}
      <div className="p-3 sm:p-4 md:p-6">
        <AdSlot slotId="match_detail_top" className="mb-4" />

        {/* 0. SUMMARY TAB (Compact Overview) */}
        {activeTab === 'summary' && (
          <div className="space-y-4">
            <OutcomeProbabilityPieChart match={match} />

            {/* Analytical forecast card */}
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <h5 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                    Предматчевый вердикт по голам
                  </h5>
                  <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                    {metrics.forecastNote}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                    <span>1-й тайм: <strong className="text-neutral-900 dark:text-white">{metrics.firstHalfGoalProb}%</strong></span>
                    <span>2-й тайм: <strong className="text-neutral-900 dark:text-white">{metrics.secondHalfGoalProb}%</strong></span>
                    <span>ТБ 2.5: <strong className="text-neutral-900 dark:text-white">{metrics.predTotalOver25}%</strong></span>
                    <span>ОЗ (BTTS): <strong className="text-neutral-900 dark:text-white">{metrics.predBTTS}%</strong></span>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Navigation to Detailed Sections */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('intervals')}
                className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/40 hover:border-emerald-400/70 dark:hover:border-emerald-600/70 text-left transition-colors group"
              >
                <div className="flex items-center justify-between text-xs font-bold text-neutral-900 dark:text-white">
                  <span className="flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-emerald-500" />
                    Интервалы 15'
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-emerald-500 transition-colors" />
                </div>
                <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Пики голов · {totalSampleMatches} матчей
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('first_half')}
                className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/40 hover:border-amber-400/70 dark:hover:border-amber-600/70 text-left transition-colors group"
              >
                <div className="flex items-center justify-between text-xs font-bold text-neutral-900 dark:text-white">
                  <span className="flex items-center gap-1.5">
                    <Timer className="w-3.5 h-3.5 text-amber-500" />
                    1-й тайм
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-amber-500 transition-colors" />
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                  Вероятность: {metrics.firstHalfGoalProb}%
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('xg')}
                className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/40 hover:border-indigo-400/70 dark:hover:border-indigo-600/70 text-left transition-colors group"
              >
                <div className="flex items-center justify-between text-xs font-bold text-neutral-900 dark:text-white">
                  <span className="flex items-center gap-1.5">
                    <Crosshair className="w-3.5 h-3.5 text-indigo-500" />
                    {match.status === 'live' ? 'Live xG' : 'Ожидаемые голы'}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-indigo-500 transition-colors" />
                </div>
                <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  {match.status === 'live' ? 'Моменты и владение' : 'xG и сравнение'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('h2h')}
                className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/40 hover:border-blue-400/70 dark:hover:border-blue-600/70 text-left transition-colors group"
              >
                <div className="flex items-center justify-between text-xs font-bold text-neutral-900 dark:text-white">
                  <span className="flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5 text-blue-500" />
                    Очные H2H
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-blue-500 transition-colors" />
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                  {h2h.homeWins}В · {h2h.draws}Н · {h2h.awayWins}П
                </div>
              </button>
            </div>
          </div>
        )}

        {/* 1. INTERVALS TAB */}
        {activeTab === 'intervals' && (
          <div className="space-y-6">
            <GoalIntervalChart match={match} />
          </div>
        )}

        {/* 1A. FIRST HALF GOAL ANALYSIS TAB */}
        {activeTab === 'first_half' && (
          <div className="space-y-6">
            <FirstHalfGoalAnalysisCard match={match} />
          </div>
        )}

        {/* 1A-2. TOTAL CORNERS PROBABILITY ANALYSIS TAB */}
        {activeTab === 'corners' && (
          <div className="space-y-6">
            <TotalCornersAnalysisCard match={match} />
          </div>
        )}

        {/* 1A-3. DRAW PROBABILITY ANALYSIS TAB */}
        {activeTab === 'draw' && (
          <div className="space-y-6">
            <DrawProbabilityAnalysisCard match={match} />
          </div>
        )}

        {/* 1A-4. TOTAL YELLOW CARDS ANALYSIS TAB */}
        {activeTab === 'cards' && (
          <div className="space-y-6">
            <TotalCardsAnalysisCard match={match} />
          </div>
        )}

        {/* 1A-5. BOOKMAKER MARGIN CALCULATOR TAB */}
        {activeTab === 'margin' && (
          <div className="space-y-6">
            <MarginCalculatorCard match={match} />
          </div>
        )}

        {/* 1B. DYNAMICS D3.JS TAB */}
        {activeTab === 'dynamics' && (
          <div className="space-y-6">
            <Suspense
              fallback={
                <div className="h-64 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 animate-pulse" />
              }
            >
              <MatchDynamicsD3Chart match={match} />
            </Suspense>
            <XGPossessionHalvesChart match={match} />
          </div>
        )}

        {/* 1C. LIVE 30-MIN ODDS CHANGES TAB */}
        {activeTab === 'live_odds' && match.status === 'live' && (
          <div className="space-y-4">
            <LiveOddsChangesTable match={match} />
          </div>
        )}

        {/* 1D. BOOKMAKERS & ARBITRAGE TAB */}
        {activeTab === 'bookmakers' && (
          <div className="space-y-4">
            <BookmakerOddsComparisonCard match={match} />
          </div>
        )}

        {/* 2. HEATMAP TAB (PRESSURE ZONES) */}
        {activeTab === 'heatmap' && (
          <div className="space-y-6">
            <Suspense
              fallback={
                <div className="h-64 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 animate-pulse" />
              }
            >
              <AttackIntensityHeatmapD3 match={match} />
            </Suspense>
            <PressureZoneHeatmap match={match} />
          </div>
        )}

        {/* 3. LINEUPS TAB (STARTING XI & FORMATIONS) */}
        {activeTab === 'lineups' && (
          <div className="space-y-6">
            <TeamLineupsView match={match} />
          </div>
        )}

        {/* 3B. FORM TAB (5-MATCH FORM INDEX, RECENT GOALS, xG) */}
        {activeTab === 'form' && (
          <div className="space-y-6">
            <FormIndexCard match={match} />
            <RecentGoalsComparisonCard match={match} />
            <ExpectedGoalsComparisonCard match={match} />
          </div>
        )}

        {/* 4. STREAKS TAB (TEAM TRENDS) */}
        {activeTab === 'streaks' && (
          <div className="space-y-6">
            <TeamStreaksCard match={match} />
          </div>
        )}

        {/* 5. EXPECTED GOALS (xG) TAB */}
        {activeTab === 'xg' && (
          <div className="space-y-6">
            <LiveExpectedGoalsCard match={match} />
            {match.status === 'live' ? (
              <XGPossessionHalvesChart match={match} />
            ) : (
              <ExpectedGoalsComparisonCard match={match} />
            )}
          </div>
        )}

        {/* 5. H2H TAB */}
        {activeTab === 'h2h' && (
          <div className="space-y-6">
            {/* H2H Dominance Anomaly & Telegram Push Panel */}
            <div
              className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                h2hDominance.isAnomaly
                  ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300/70 dark:border-amber-800/60'
                  : 'bg-neutral-50 dark:bg-neutral-800/40 border-neutral-200 dark:border-neutral-800'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <Trophy
                    className={`w-4 h-4 shrink-0 ${
                      h2hDominance.isAnomaly
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-neutral-400'
                    }`}
                  />
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">
                    {h2hDominance.isAnomaly
                      ? 'Обнаружено аномальное доминирование в H2H'
                      : 'Мониторинг аномалий H2H (Telegram Push)'}
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span className="font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                    Порог ≥ {h2hDominance.thresholdPercent}% (от {h2hDominance.minMatchesRequired} матчей)
                  </span>
                </div>
                <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                  {h2hDominance.summary}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                  <span>
                    {match.homeTeam}: <strong className="text-neutral-900 dark:text-neutral-100">{h2hDominance.homeWinRate}%</strong>
                  </span>
                  <span>·</span>
                  <span>
                    {match.awayTeam}: <strong className="text-neutral-900 dark:text-neutral-100">{h2hDominance.awayWinRate}%</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Голы H2H: <strong className="text-neutral-900 dark:text-neutral-100">{h2h.homeGoalsScored}:{h2h.awayGoalsScored}</strong>
                  </span>
                  {isH2HPushDelivered && (
                    <>
                      <span>·</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-sans font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Уведомление отправлено в Telegram
                      </span>
                    </>
                  )}
                </div>
                {h2hPushState.status === 'error' && h2hPushState.message && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                    {h2hPushState.message}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenTelegramSettings?.()}
                  className="px-3 py-2 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors inline-flex items-center gap-1.5"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Настройки Push</span>
                </button>
                {h2hDominance.isAnomaly && isTelegramConfigured && (
                  <button
                    type="button"
                    onClick={handleManualH2HPush}
                    disabled={h2hPushState.status === 'sending'}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {h2hPushState.status === 'sending'
                        ? 'Отправка...'
                        : isH2HPushDelivered
                        ? 'Повторить в Telegram'
                        : 'Отправить в Telegram'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* H2H Stat Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-800 rounded-lg">
                <div className="text-xs text-neutral-500">Баланс побед</div>
                <div className="mt-1 text-sm font-bold font-mono text-neutral-900 dark:text-neutral-100">
                  {h2h.homeWins} В - {h2h.draws} Н - {h2h.awayWins} П
                </div>
              </div>

              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-800 rounded-lg">
                <div className="text-xs text-neutral-500">Средний тотал</div>
                <div className="mt-1 text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {h2h.avgTotalGoals.toFixed(2)} гола/матч
                </div>
              </div>

              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-800 rounded-lg">
                <div className="text-xs text-neutral-500">Обе забьют (BTTS)</div>
                <div className="mt-1 text-sm font-bold font-mono text-neutral-900 dark:text-neutral-100">
                  {h2h.bttsPercent}% матчей
                </div>
              </div>

              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-800 rounded-lg">
                <div className="text-xs text-neutral-500">Тотал больше 2.5</div>
                <div className="mt-1 text-sm font-bold font-mono text-neutral-900 dark:text-neutral-100">
                  {h2h.over25Percent}% матчей
                </div>
              </div>
            </div>

            {/* H2H Table */}
            <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-100/70 dark:bg-neutral-900/80 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
                    <th className="py-2.5 px-3 font-semibold">Дата</th>
                    <th className="py-2.5 px-3 font-semibold">Турнир</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Хозяева</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Счет</th>
                    <th className="py-2.5 px-3 font-semibold">Гости</th>
                    <th className="py-2.5 px-3 font-semibold text-center">1-й тайм</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Тотал</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-mono tabular-nums">
                  {h2h.matches.map((m) => {
                    const isHomeWin = m.homeScore > m.awayScore;
                    const isAwayWin = m.awayScore > m.homeScore;

                    return (
                      <tr key={m.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                        <td className="py-2.5 px-3 text-neutral-500 font-sans">{m.date}</td>
                        <td className="py-2.5 px-3 text-neutral-500 font-sans">{m.tournament}</td>
                        <td className={`py-2.5 px-3 text-right font-sans ${isHomeWin ? 'font-bold text-neutral-900 dark:text-white' : 'text-neutral-600 dark:text-neutral-400'}`}>
                          {m.homeTeam}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-neutral-900 dark:text-white bg-neutral-100/50 dark:bg-neutral-800/50">
                          {m.homeScore} : {m.awayScore}
                        </td>
                        <td className={`py-2.5 px-3 font-sans ${isAwayWin ? 'font-bold text-neutral-900 dark:text-white' : 'text-neutral-600 dark:text-neutral-400'}`}>
                          {m.awayTeam}
                        </td>
                        <td className="py-2.5 px-3 text-center text-neutral-500">
                          {m.halfTimeScore || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">
                          {m.totalGoals} {m.totalGoals >= 3 ? <span className="text-emerald-500 text-[10px] ml-1">ТБ</span> : <span className="text-neutral-400 text-[10px] ml-1">ТМ</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 6. RECENT MATCHES TAB */}
        {activeTab === 'recent' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Home Team Recent Form */}
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-neutral-200 dark:border-neutral-800">
                  <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-blue-500" />
                    {homeTeamStats.teamName} (Хозяева)
                  </h4>
                  <span className="text-xs font-mono text-neutral-500">
                    Средний счет: {homeTeamStats.avgGoalsScored} - {homeTeamStats.avgGoalsConceded}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                    <div className="text-neutral-500">Дома ср. заб.</div>
                    <div className="mt-1 font-bold font-mono text-neutral-900 dark:text-white">
                      {homeTeamStats.homeStats.avgScored}
                    </div>
                  </div>
                  <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                    <div className="text-neutral-500">Дома ср. проп.</div>
                    <div className="mt-1 font-bold font-mono text-neutral-900 dark:text-white">
                      {homeTeamStats.homeStats.avgConceded}
                    </div>
                  </div>
                  <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                    <div className="text-neutral-500">Сухие матчи</div>
                    <div className="mt-1 font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {homeTeamStats.cleanSheets} / {homeTeamStats.matchesPlayed}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                  <div className="px-3 py-2 bg-neutral-100/70 dark:bg-neutral-800 text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                    Последние матчи
                  </div>
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
                    {homeTeamStats.matches.map((m) => (
                      <div key={m.id} className="p-2.5 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                        <div className="flex items-center gap-2">
                          <span className={`w-4 h-4 rounded-xs text-[10px] font-bold font-mono flex items-center justify-center ${
                            m.result === 'W' ? 'bg-emerald-600 text-white' : m.result === 'D' ? 'bg-amber-600 text-white' : 'bg-rose-600 text-white'
                          }`}>
                            {m.result}
                          </span>
                          <span className="text-neutral-500 font-mono text-[11px]">{m.date}</span>
                          <span className="font-medium text-neutral-900 dark:text-white">
                            {m.isHome ? 'против ' : '@ '} {m.opponent}
                          </span>
                        </div>
                        <div className="font-mono font-bold tabular-nums text-neutral-900 dark:text-white">
                          {m.score}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Away Team Recent Form */}
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-neutral-200 dark:border-neutral-800">
                  <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                    {awayTeamStats.teamName} (Гости)
                  </h4>
                  <span className="text-xs font-mono text-neutral-500">
                    Средний счет: {awayTeamStats.avgGoalsScored} - {awayTeamStats.avgGoalsConceded}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                    <div className="text-neutral-500">На выезде заб.</div>
                    <div className="mt-1 font-bold font-mono text-neutral-900 dark:text-white">
                      {awayTeamStats.awayStats.avgScored}
                    </div>
                  </div>
                  <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                    <div className="text-neutral-500">На выезде проп.</div>
                    <div className="mt-1 font-bold font-mono text-neutral-900 dark:text-white">
                      {awayTeamStats.awayStats.avgConceded}
                    </div>
                  </div>
                  <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                    <div className="text-neutral-500">Сухие матчи</div>
                    <div className="mt-1 font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {awayTeamStats.cleanSheets} / {awayTeamStats.matchesPlayed}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                  <div className="px-3 py-2 bg-neutral-100/70 dark:bg-neutral-800 text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                    Последние матчи
                  </div>
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
                    {awayTeamStats.matches.map((m) => (
                      <div key={m.id} className="p-2.5 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                        <div className="flex items-center gap-2">
                          <span className={`w-4 h-4 rounded-xs text-[10px] font-bold font-mono flex items-center justify-center ${
                            m.result === 'W' ? 'bg-emerald-600 text-white' : m.result === 'D' ? 'bg-amber-600 text-white' : 'bg-rose-600 text-white'
                          }`}>
                            {m.result}
                          </span>
                          <span className="text-neutral-500 font-mono text-[11px]">{m.date}</span>
                          <span className="font-medium text-neutral-900 dark:text-white">
                            {m.isHome ? 'против ' : '@ '} {m.opponent}
                          </span>
                        </div>
                        <div className="font-mono font-bold tabular-nums text-neutral-900 dark:text-white">
                          {m.score}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 4. LIVE EVENTS TAB */}
        {activeTab === 'live' && match.liveEvents && (
          <div className="space-y-3">
            <h5 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Хроника матча (Live фид)
            </h5>
            <div className="space-y-2">
              {match.liveEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-800 rounded-lg flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="px-2 py-0.5 rounded font-mono font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-900 dark:text-white">
                      {ev.minute}'
                    </span>
                    <div>
                      <span className="font-bold text-neutral-900 dark:text-white mr-2">
                        {ev.type === 'goal'
                          ? '⚽ ГОЛ!'
                          : ev.type === 'penalty'
                          ? '🎯 Пенальти'
                          : ev.type === 'red_card'
                          ? '🟥 Красная карточка'
                          : '🟨 Желтая карточка'}
                      </span>
                      <span className="text-neutral-700 dark:text-neutral-300">
                        {ev.player} ({ev.team === 'home' ? match.homeTeam : match.awayTeam})
                      </span>
                      {ev.description && (
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {ev.description}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <AdSlot slotId="match_detail_bottom" className="mt-5" />
      </div>
    </div>
  );
};

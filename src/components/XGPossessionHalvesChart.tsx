import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts';
import { MatchAnalysis } from '../types/football';
import { buildLiveXGAnalysis } from '../services/liveXgService';
import { generateMatchDynamicsData } from '../services/d3DynamicsService';
import { Activity, BarChart3, Clock, TrendingUp, TrendingDown } from 'lucide-react';

interface XGPossessionHalvesChartProps {
  match: MatchAnalysis;
}

type ChartMode = 'combined' | 'xg' | 'possession';
type TeamFocus = 'both' | 'home' | 'away';

interface HalfDatum {
  key: 'h1' | 'h2' | 'total';
  label: string;
  shortLabel: string;
  status: 'fact' | 'live' | 'projected';
  statusLabel: string;
  homeXG: number;
  awayXG: number;
  homeGoals: number;
  awayGoals: number;
  homePoss: number;
  awayPoss: number;
  homeShots: number;
  awayShots: number;
  homeBigChances: number;
  awayBigChances: number;
  homeAttacks: number;
  awayAttacks: number;
  homeXGPerPoss: number; // xG per 10% possession
  awayXGPerPoss: number;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function avg(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  return Math.round(values.reduce((s, v) => s + v, 0) / values.length);
}

function buildHalvesDataset(match: MatchAnalysis): {
  halves: HalfDatum[];
  allData: HalfDatum[];
  isUpcoming: boolean;
  isLiveFirstHalf: boolean;
  insightText: string;
  shiftNote: string | null;
} {
  const xg = buildLiveXGAnalysis(match);
  const dynamics = generateMatchDynamicsData(match);
  const isUpcoming = match.status === 'upcoming';
  const liveMinute = match.liveMinute ?? 45;
  const isLiveFirstHalf = match.status === 'live' && liveMinute <= 45;
  const isLiveSecondHalf = match.status === 'live' && liveMinute > 45;

  const h1PossItems = dynamics.possessionSeries.filter((p) => p.half === 1);
  const h2PossItems = dynamics.possessionSeries.filter((p) => p.half === 2);

  const h1HomePoss = avg(
    h1PossItems.map((p) => p.homePossession),
    dynamics.avgHomePossession
  );
  const h1AwayPoss = 100 - h1HomePoss;

  const h2HomePoss = avg(
    h2PossItems.map((p) => p.homePossession),
    dynamics.avgHomePossession
  );
  const h2AwayPoss = 100 - h2HomePoss;

  const totalHomePoss = Math.round((h1HomePoss + h2HomePoss) / 2);
  const totalAwayPoss = 100 - totalHomePoss;

  const h1HomeAttacks = h1PossItems.reduce((s, p) => s + p.homeDangerousAttacks, 0);
  const h1AwayAttacks = h1PossItems.reduce((s, p) => s + p.awayDangerousAttacks, 0);
  const h2HomeAttacks = h2PossItems.reduce((s, p) => s + p.homeDangerousAttacks, 0);
  const h2AwayAttacks = h2PossItems.reduce((s, p) => s + p.awayDangerousAttacks, 0);

  let h1HomeXG = 0;
  let h1AwayXG = 0;
  let h2HomeXG = 0;
  let h2AwayXG = 0;
  let h1HomeGoals = 0;
  let h1AwayGoals = 0;
  let h2HomeGoals = 0;
  let h2AwayGoals = 0;
  let h1HomeShots = 0;
  let h1AwayShots = 0;
  let h2HomeShots = 0;
  let h2AwayShots = 0;
  let h1HomeBig = 0;
  let h1AwayBig = 0;
  let h2HomeBig = 0;
  let h2AwayBig = 0;

  if (isUpcoming) {
    // Pre-match expected xG distribution across halves derived from team averages & interval splits
    const homeBase = Math.max(0.55, match.homeTeamStats?.avgGoalsScored || 1.35);
    const awayBase = Math.max(0.45, match.awayTeamStats?.avgGoalsScored || 1.15);
    const h1HomeShare = Math.max(0.32, Math.min(0.65, (match.intervals15?.firstHalfHomePercent || 44) / 100));
    const h1AwayShare = Math.max(0.32, Math.min(0.65, (match.intervals15?.firstHalfAwayPercent || 42) / 100));

    h1HomeXG = round2(homeBase * h1HomeShare);
    h2HomeXG = round2(Math.max(0.15, homeBase - h1HomeXG));
    h1AwayXG = round2(awayBase * h1AwayShare);
    h2AwayXG = round2(Math.max(0.15, awayBase - h1AwayXG));
  } else {
    for (const s of xg.shots) {
      const isFirst = s.minute <= 45;
      if (s.team === 'home') {
        if (isFirst) {
          h1HomeXG += s.xgValue;
          h1HomeShots += 1;
          if (s.isGoal) h1HomeGoals += 1;
          if (s.isBigChance) h1HomeBig += 1;
        } else {
          h2HomeXG += s.xgValue;
          h2HomeShots += 1;
          if (s.isGoal) h2HomeGoals += 1;
          if (s.isBigChance) h2HomeBig += 1;
        }
      } else {
        if (isFirst) {
          h1AwayXG += s.xgValue;
          h1AwayShots += 1;
          if (s.isGoal) h1AwayGoals += 1;
          if (s.isBigChance) h1AwayBig += 1;
        } else {
          h2AwayXG += s.xgValue;
          h2AwayShots += 1;
          if (s.isGoal) h2AwayGoals += 1;
          if (s.isBigChance) h2AwayBig += 1;
        }
      }
    }

    h1HomeXG = round2(h1HomeXG);
    h1AwayXG = round2(h1AwayXG);
    h2HomeXG = round2(h2HomeXG);
    h2AwayXG = round2(h2AwayXG);
  }

  // Build projected 2nd half xG when a live match is still in the 1st half
  if (isLiveFirstHalf) {
    const h2HomeRatio = Math.max(0.42, Math.min(0.66, (match.intervals15?.secondHalfHomePercent || 56) / 100));
    const h2AwayRatio = Math.max(0.42, Math.min(0.66, (match.intervals15?.secondHalfAwayPercent || 56) / 100));
    const homeBase = Math.max(0.6, match.homeTeamStats?.avgGoalsScored || 1.35);
    const awayBase = Math.max(0.45, match.awayTeamStats?.avgGoalsScored || 1.15);
    // Blend historical 2nd-half expectation with current live pace
    const elapsedFactor = Math.max(0.35, liveMinute / 45);
    const homePace = h1HomeXG / elapsedFactor;
    const awayPace = h1AwayXG / elapsedFactor;
    h2HomeXG = round2(homeBase * h2HomeRatio * 0.55 + homePace * 0.45);
    h2AwayXG = round2(awayBase * h2AwayRatio * 0.55 + awayPace * 0.45);
  }

  const totalHomeXG = round2(h1HomeXG + h2HomeXG);
  const totalAwayXG = round2(h1AwayXG + h2AwayXG);
  const totalHomeGoals = h1HomeGoals + h2HomeGoals;
  const totalAwayGoals = h1AwayGoals + h2AwayGoals;

  const h1Status: HalfDatum['status'] = isUpcoming
    ? 'projected'
    : isLiveFirstHalf
    ? 'live'
    : 'fact';
  const h2Status: HalfDatum['status'] = isUpcoming || isLiveFirstHalf
    ? 'projected'
    : isLiveSecondHalf
    ? 'live'
    : 'fact';
  const totalStatus: HalfDatum['status'] = isUpcoming
    ? 'projected'
    : match.status === 'live'
    ? 'live'
    : 'fact';

  const statusText = (s: HalfDatum['status'], half: 'h1' | 'h2' | 'total') => {
    if (s === 'fact') return half === 'total' ? 'Итог' : 'Факт';
    if (s === 'live') return `LIVE ${liveMinute}'`;
    return half === 'h2' && isLiveFirstHalf ? 'Прогноз 2Т' : 'Прогноз';
  };

  const makeEntry = (
    key: HalfDatum['key'],
    label: string,
    shortLabel: string,
    status: HalfDatum['status'],
    homeXG: number,
    awayXG: number,
    homeGoals: number,
    awayGoals: number,
    homePoss: number,
    awayPoss: number,
    homeShots: number,
    awayShots: number,
    homeBigChances: number,
    awayBigChances: number,
    homeAttacks: number,
    awayAttacks: number
  ): HalfDatum => ({
    key,
    label,
    shortLabel,
    status,
    statusLabel: statusText(status, key),
    homeXG,
    awayXG,
    homeGoals,
    awayGoals,
    homePoss,
    awayPoss,
    homeShots,
    awayShots,
    homeBigChances,
    awayBigChances,
    homeAttacks,
    awayAttacks,
    homeXGPerPoss: homePoss > 0 ? round2((homeXG / homePoss) * 10) : 0,
    awayXGPerPoss: awayPoss > 0 ? round2((awayXG / awayPoss) * 10) : 0,
  });

  const h1 = makeEntry(
    'h1',
    '1-й тайм',
    '1Т',
    h1Status,
    h1HomeXG,
    h1AwayXG,
    h1HomeGoals,
    h1AwayGoals,
    h1HomePoss,
    h1AwayPoss,
    h1HomeShots,
    h1AwayShots,
    h1HomeBig,
    h1AwayBig,
    h1HomeAttacks,
    h1AwayAttacks
  );

  const h2 = makeEntry(
    'h2',
    '2-й тайм',
    '2Т',
    h2Status,
    h2HomeXG,
    h2AwayXG,
    h2HomeGoals,
    h2AwayGoals,
    h2HomePoss,
    h2AwayPoss,
    h2HomeShots,
    h2AwayShots,
    h2HomeBig,
    h2AwayBig,
    h2HomeAttacks,
    h2AwayAttacks
  );

  const total = makeEntry(
    'total',
    'Весь матч',
    'Итог',
    totalStatus,
    totalHomeXG,
    totalAwayXG,
    totalHomeGoals,
    totalAwayGoals,
    totalHomePoss,
    totalAwayPoss,
    h1HomeShots + h2HomeShots,
    h1AwayShots + h2AwayShots,
    h1HomeBig + h2HomeBig,
    h1AwayBig + h2AwayBig,
    h1HomeAttacks + h2HomeAttacks,
    h1AwayAttacks + h2AwayAttacks
  );

  // Build crisp analytical insight from xG vs possession balance
  const possDiff = totalHomePoss - totalAwayPoss;
  const xgDiff = round2(totalHomeXG - totalAwayXG);
  let insightText: string;

  if (possDiff >= 8 && xgDiff <= 0.1) {
    insightText = `${match.homeTeam} контролирует мяч (${totalHomePoss}%), но по остроте уступает или играет вровень (${totalHomeXG.toFixed(2)} vs ${totalAwayXG.toFixed(2)} xG) — признак стерильного владения против контратак ${match.awayTeam}.`;
  } else if (possDiff <= -8 && xgDiff >= -0.1) {
    insightText = `${match.awayTeam} владеет мячом чаще (${totalAwayPoss}%), однако ${match.homeTeam} создаёт не меньше моментов (${totalHomeXG.toFixed(2)} vs ${totalAwayXG.toFixed(2)} xG) за счёт быстрых выходов в атаку.`;
  } else if (xgDiff >= 0.45 && possDiff >= 4) {
    insightText = `Полное территориальное и игровое преимущество ${match.homeTeam}: ${totalHomePoss}% владения и ${totalHomeXG.toFixed(2)} xG против ${totalAwayXG.toFixed(2)} xG.`;
  } else if (xgDiff <= -0.45 && possDiff <= -4) {
    insightText = `${match.awayTeam} доминирует и по мячу (${totalAwayPoss}%), и по созданным моментам (${totalAwayXG.toFixed(2)} vs ${totalHomeXG.toFixed(2)} xG).`;
  } else {
    insightText = `Сбалансированная картина по контролю (${totalHomePoss}% / ${totalAwayPoss}%) и ожидаемым голам (${totalHomeXG.toFixed(2)} — ${totalAwayXG.toFixed(2)} xG).`;
  }

  let shiftNote: string | null = null;
  if (!isUpcoming && !isLiveFirstHalf) {
    const h1TotalXG = h1HomeXG + h1AwayXG;
    const h2TotalXG = h2HomeXG + h2AwayXG;
    const possShift = h2HomePoss - h1HomePoss;
    if (Math.abs(possShift) >= 5) {
      const side = possShift > 0 ? match.homeTeam : match.awayTeam;
      shiftNote = `Во 2-м тайме инициатива сместилась к ${side} (${possShift > 0 ? '+' : ''}${Math.abs(possShift)}% владения).`;
    } else if (h2TotalXG - h1TotalXG >= 0.45) {
      shiftNote = `Темп атак резко вырос после перерыва: ${h1TotalXG.toFixed(2)} → ${h2TotalXG.toFixed(2)} xG.`;
    }
  } else if (isLiveFirstHalf) {
    shiftNote = `Матч идёт в 1-м тайме (${liveMinute}'): показатели 2-го тайма рассчитаны как прогноз на основе среднего темпа и истории команд.`;
  }

  return {
    halves: [h1, h2],
    allData: [h1, h2, total],
    isUpcoming,
    isLiveFirstHalf,
    insightText,
    shiftNote,
  };
}

export const XGPossessionHalvesChart: React.FC<XGPossessionHalvesChartProps> = ({ match }) => {
  const [mode, setMode] = useState<ChartMode>('combined');
  const [teamFocus, setTeamFocus] = useState<TeamFocus>('both');
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const dataset = useMemo(() => buildHalvesDataset(match), [match]);

  const homeColor = isDark ? '#60a5fa' : '#2563eb'; // Blue
  const awayColor = isDark ? '#34d399' : '#059669'; // Emerald
  const homeLineColor = isDark ? '#93c5fd' : '#1d4ed8';
  const awayLineColor = isDark ? '#6ee7b7' : '#047857';
  const axisColor = isDark ? '#a3a3a3' : '#525252';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';

  const showHome = teamFocus === 'both' || teamFocus === 'home';
  const showAway = teamFocus === 'both' || teamFocus === 'away';

  const maxXG = useMemo(() => {
    const vals = dataset.allData.flatMap((d) => [d.homeXG, d.awayXG]);
    return Math.max(1.2, Math.ceil((Math.max(...vals, 0.8) + 0.35) * 2) / 2);
  }, [dataset.allData]);

  const renderTooltip = ({ active, payload }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    const d: HalfDatum = payload[0].payload;

    return (
      <div className="rounded-xl bg-neutral-900/95 text-white border border-neutral-700 p-3 shadow-2xl text-xs w-64 space-y-2">
        <div className="flex items-center justify-between pb-1.5 border-b border-neutral-800">
          <span className="font-bold text-white">{d.label}</span>
          <span
            className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
              d.status === 'live'
                ? 'bg-rose-500/20 text-rose-300'
                : d.status === 'projected'
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {d.statusLabel}
          </span>
        </div>

        <div className="space-y-1.5 font-mono tabular-nums text-[11px]">
          {showHome && (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="font-sans font-semibold text-blue-300 truncate pr-2">
                  {match.homeTeam}
                </span>
                <span className="text-white font-bold">
                  {d.homeXG.toFixed(2)} xG
                  {!dataset.isUpcoming && d.status !== 'projected' && (
                    <span className="text-neutral-400 font-normal ml-1">({d.homeGoals}г)</span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-neutral-400">
                <span>Владение: <strong className="text-blue-200">{d.homePoss}%</strong></span>
                <span>Острота: <strong className="text-neutral-200">{d.homeXGPerPoss.toFixed(2)}</strong> / 10%</span>
              </div>
            </div>
          )}

          {showAway && (
            <div className={`space-y-0.5 ${showHome ? 'pt-1.5 border-t border-neutral-800/80' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="font-sans font-semibold text-emerald-300 truncate pr-2">
                  {match.awayTeam}
                </span>
                <span className="text-white font-bold">
                  {d.awayXG.toFixed(2)} xG
                  {!dataset.isUpcoming && d.status !== 'projected' && (
                    <span className="text-neutral-400 font-normal ml-1">({d.awayGoals}г)</span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-neutral-400">
                <span>Владение: <strong className="text-emerald-200">{d.awayPoss}%</strong></span>
                <span>Острота: <strong className="text-neutral-200">{d.awayXGPerPoss.toFixed(2)}</strong> / 10%</span>
              </div>
            </div>
          )}
        </div>

        <div className="pt-1.5 border-t border-neutral-800 flex items-center justify-between text-[10px] font-mono tabular-nums text-neutral-400">
          <span>Опасные атаки:</span>
          <span className="text-neutral-200 font-semibold">
            {d.homeAttacks} — {d.awayAttacks}
          </span>
        </div>
      </div>
    );
  };

  const [h1, h2] = dataset.halves;
  const homePossShift = h2.homePoss - h1.homePoss;
  const homeXGShift = round2(h2.homeXG - h1.homeXG);
  const awayXGShift = round2(h2.awayXG - h1.awayXG);

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3.5 sm:p-5 space-y-4">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Сравнение xG и владения мячом по таймам
            </h4>
            {match.status === 'live' && (
              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-mono font-bold">
                LIVE {match.liveMinute ?? 45}'
              </span>
            )}
            {dataset.isUpcoming && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-mono font-bold inline-flex items-center gap-1">
                <Clock className="w-2.5 h-2.5" />
                Прогноз
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Связь контроля мяча (%) с качеством создаваемых моментов (xG) в 1-м и 2-м таймах
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-neutral-800 rounded-lg self-start lg:self-auto shrink-0 overflow-x-auto max-w-full">
          {(
            [
              { id: 'combined', label: 'Совмещённо' },
              { id: 'xg', label: 'xG по таймам' },
              { id: 'possession', label: 'Владение %' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === item.id
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Team Focus & Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-neutral-200/60 dark:bg-neutral-800/80">
          {(
            [
              { id: 'both', label: 'Обе команды' },
              { id: 'home', label: match.homeTeam },
              { id: 'away', label: match.awayTeam },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTeamFocus(item.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors max-w-[140px] truncate ${
                teamFocus === item.id
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
              title={item.label}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-600 dark:text-neutral-400">
          {showHome && (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: homeColor }} />
              <span className="truncate max-w-[130px]">{match.homeTeam}</span>
              {mode === 'combined' && <span className="text-neutral-400">(столбцы xG / линия %)</span>}
            </span>
          )}
          {showAway && (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: awayColor }} />
              <span className="truncate max-w-[130px]">{match.awayTeam}</span>
            </span>
          )}
        </div>
      </div>

      {/* Interactive Chart Canvas */}
      <div className="w-full h-[260px] sm:h-[290px] rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-2 sm:p-3">
        <ResponsiveContainer width="100%" height="100%">
          {mode === 'combined' ? (
            <ComposedChart data={dataset.allData} margin={{ top: 14, right: 8, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: axisColor, fontSize: 11, fontWeight: 600 }}
                axisLine={{ stroke: gridColor }}
                tickLine={false}
              />
              <YAxis
                yAxisId="xg"
                domain={[0, maxXG]}
                tick={{ fill: axisColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => Number(v).toFixed(1)}
              />
              <YAxis
                yAxisId="poss"
                orientation="right"
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tick={{ fill: axisColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip content={renderTooltip} cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }} />
              <ReferenceLine
                yAxisId="poss"
                y={50}
                stroke={isDark ? 'rgba(251,191,36,0.45)' : 'rgba(217,119,6,0.45)'}
                strokeDasharray="4 4"
              />
              {showHome && (
                <Bar
                  yAxisId="xg"
                  dataKey="homeXG"
                  name={`${match.homeTeam} xG`}
                  fill={homeColor}
                  radius={[5, 5, 0, 0]}
                  barSize={teamFocus === 'both' ? 28 : 42}
                >
                  {dataset.allData.map((entry) => (
                    <Cell
                      key={`h-xg-${entry.key}`}
                      fill={homeColor}
                      fillOpacity={entry.status === 'projected' ? 0.45 : 0.9}
                    />
                  ))}
                </Bar>
              )}
              {showAway && (
                <Bar
                  yAxisId="xg"
                  dataKey="awayXG"
                  name={`${match.awayTeam} xG`}
                  fill={awayColor}
                  radius={[5, 5, 0, 0]}
                  barSize={teamFocus === 'both' ? 28 : 42}
                >
                  {dataset.allData.map((entry) => (
                    <Cell
                      key={`a-xg-${entry.key}`}
                      fill={awayColor}
                      fillOpacity={entry.status === 'projected' ? 0.45 : 0.9}
                    />
                  ))}
                </Bar>
              )}
              {showHome && (
                <Line
                  yAxisId="poss"
                  type="monotone"
                  dataKey="homePoss"
                  name={`${match.homeTeam} %`}
                  stroke={homeLineColor}
                  strokeWidth={2.5}
                  dot={{ r: 4.5, fill: homeLineColor, stroke: isDark ? '#0f172a' : '#fff', strokeWidth: 2 }}
                  activeDot={{ r: 6 }}
                />
              )}
              {showAway && (
                <Line
                  yAxisId="poss"
                  type="monotone"
                  dataKey="awayPoss"
                  name={`${match.awayTeam} %`}
                  stroke={awayLineColor}
                  strokeWidth={2.5}
                  strokeDasharray="5 3"
                  dot={{ r: 4.5, fill: awayLineColor, stroke: isDark ? '#0f172a' : '#fff', strokeWidth: 2 }}
                  activeDot={{ r: 6 }}
                />
              )}
            </ComposedChart>
          ) : mode === 'xg' ? (
            <BarChart data={dataset.halves} margin={{ top: 14, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: axisColor, fontSize: 12, fontWeight: 600 }}
                axisLine={{ stroke: gridColor }}
                tickLine={false}
              />
              <YAxis
                domain={[0, Math.max(1, Math.ceil((Math.max(h1.homeXG, h1.awayXG, h2.homeXG, h2.awayXG) + 0.35) * 2) / 2)]}
                tick={{ fill: axisColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => Number(v).toFixed(1)}
              />
              <Tooltip content={renderTooltip} cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }} />
              {showHome && (
                <Bar dataKey="homeXG" name={`${match.homeTeam} xG`} fill={homeColor} radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {dataset.halves.map((entry) => (
                    <Cell key={`xg-h-${entry.key}`} fill={homeColor} fillOpacity={entry.status === 'projected' ? 0.45 : 0.92} />
                  ))}
                </Bar>
              )}
              {showAway && (
                <Bar dataKey="awayXG" name={`${match.awayTeam} xG`} fill={awayColor} radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {dataset.halves.map((entry) => (
                    <Cell key={`xg-a-${entry.key}`} fill={awayColor} fillOpacity={entry.status === 'projected' ? 0.45 : 0.92} />
                  ))}
                </Bar>
              )}
            </BarChart>
          ) : (
            <BarChart data={dataset.allData} margin={{ top: 14, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: axisColor, fontSize: 11, fontWeight: 600 }}
                axisLine={{ stroke: gridColor }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tick={{ fill: axisColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip content={renderTooltip} cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }} />
              <ReferenceLine
                y={50}
                stroke={isDark ? 'rgba(251,191,36,0.65)' : 'rgba(217,119,6,0.65)'}
                strokeDasharray="4 4"
              />
              {showHome && (
                <Bar dataKey="homePoss" name={`${match.homeTeam} %`} fill={homeColor} radius={[6, 6, 0, 0]} maxBarSize={44} />
              )}
              {showAway && (
                <Bar dataKey="awayPoss" name={`${match.awayTeam} %`} fill={awayColor} radius={[6, 6, 0, 0]} maxBarSize={44} />
              )}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Half-by-Half Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {dataset.halves.map((half) => (
          <div
            key={half.key}
            className="p-3.5 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-neutral-900 dark:text-white">
                {half.label}
              </span>
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                  half.status === 'live'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : half.status === 'projected'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {half.statusLabel}
              </span>
            </div>

            {/* xG Duel Row */}
            <div className="flex items-center justify-between font-mono tabular-nums text-xs">
              <span className="text-blue-600 dark:text-blue-400 font-bold">
                {half.homeXG.toFixed(2)} xG
                {half.status !== 'projected' && (
                  <span className="text-neutral-400 font-normal ml-1">({half.homeGoals}г)</span>
                )}
              </span>
              <span className="text-[10px] font-sans text-neutral-400 uppercase tracking-wider">
                Ожид. голы
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                {half.status !== 'projected' && (
                  <span className="text-neutral-400 font-normal mr-1">({half.awayGoals}г)</span>
                )}
                {half.awayXG.toFixed(2)} xG
              </span>
            </div>

            {/* Split Possession Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums font-semibold">
                <span className="text-blue-600 dark:text-blue-400">{half.homePoss}%</span>
                <span className="font-sans text-[10px] text-neutral-400 font-normal">
                  Владение мячом
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">{half.awayPoss}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-neutral-100 dark:bg-neutral-800">
                <div
                  className="h-full bg-blue-500 transition-all duration-300"
                  style={{ width: `${half.homePoss}%` }}
                />
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${half.awayPoss}%` }}
                />
              </div>
            </div>

            {/* Shift Indicators for 2nd Half */}
            <div className="pt-2 border-t border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              <span>
                Опасные атаки: <strong className="text-neutral-800 dark:text-neutral-200">{half.homeAttacks} — {half.awayAttacks}</strong>
              </span>
              {half.key === 'h2' ? (
                <span className="inline-flex items-center gap-1 text-neutral-700 dark:text-neutral-300 font-semibold">
                  {homePossShift >= 0 ? (
                    <TrendingUp className="w-3 h-3 text-blue-500" />
                  ) : (
                    <TrendingDown className="w-3 h-3 text-emerald-500" />
                  )}
                  <span>
                    Δ xG: {homeXGShift >= 0 ? '+' : ''}{homeXGShift.toFixed(2)} / {awayXGShift >= 0 ? '+' : ''}{awayXGShift.toFixed(2)}
                  </span>
                </span>
              ) : (
                <span>
                  xG / 10%: <strong className="text-blue-600 dark:text-blue-400">{half.homeXGPerPoss.toFixed(2)}</strong> ·{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">{half.awayXGPerPoss.toFixed(2)}</strong>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Tactical Insight Footer */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-start gap-2 text-xs text-neutral-700 dark:text-neutral-300">
        <Activity className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <p>
            <strong className="text-neutral-900 dark:text-neutral-100 mr-1.5">Баланс контроля и остроты:</strong>
            {dataset.insightText}
          </p>
          {dataset.shiftNote && (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {dataset.shiftNote}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { MatchAnalysis } from '../types/football';
import {
  buildLiveXGAnalysis,
  LiveXGShotEvent,
  ShotOutcome,
  TeamLiveXGStats,
} from '../services/liveXgService';
import {
  Crosshair,
  TrendingUp,
  TrendingDown,
  Minus,
  Activity,
  Clock,
} from 'lucide-react';

interface LiveExpectedGoalsCardProps {
  match: MatchAnalysis;
}

type ViewTab = 'timeline' | 'conversion' | 'events';
type EventFilter = 'all' | 'goals' | 'missed';

const OUTCOME_LABELS: Record<ShotOutcome, string> = {
  goal: 'Гол',
  saved: 'Сейв вратаря',
  missed: 'Мимо ворот',
  blocked: 'Заблокирован',
};

function formatSignedXG(val: number): string {
  if (Math.abs(val) < 0.005) return '0.00';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}`;
}

export const LiveExpectedGoalsCard: React.FC<LiveExpectedGoalsCardProps> = ({ match }) => {
  const [viewTab, setViewTab] = useState<ViewTab>('timeline');
  const [eventFilter, setEventFilter] = useState<EventFilter>('all');
  const [hoveredShot, setHoveredShot] = useState<LiveXGShotEvent | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [chartWidth, setChartWidth] = useState<number>(740);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const xgData = useMemo(() => buildLiveXGAnalysis(match), [match]);

  useEffect(() => {
    setHoveredShot(null);
  }, [match.id]);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      setChartWidth(Math.max(320, Math.floor(el.getBoundingClientRect().width)));
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewTab, xgData.isUpcoming]);

  // Render D3.js cumulative Live xG step-line chart with goal & big-chance markers
  useEffect(() => {
    if (viewTab !== 'timeline' || xgData.isUpcoming) return;
    const svgNode = svgRef.current;
    if (!svgNode) return;

    const svg = d3.select(svgNode);
    svg.selectAll('*').remove();

    const height = 240;
    const margin = { top: 20, right: 24, bottom: 32, left: 42 };
    const innerWidth = Math.max(220, chartWidth - margin.left - margin.right);
    const innerHeight = height - margin.top - margin.bottom;

    svg.attr('viewBox', `0 0 ${chartWidth} ${height}`).attr('width', chartWidth).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const maxMin = Math.max(45, xgData.minute);
    const maxY = Math.max(
      1.4,
      xgData.home.expectedGoals,
      xgData.away.expectedGoals,
      xgData.home.actualGoals,
      xgData.away.actualGoals
    ) * 1.15;

    const xScale = d3.scaleLinear().domain([0, maxMin]).range([0, innerWidth]);
    const yScale = d3.scaleLinear().domain([0, maxY]).nice().range([innerHeight, 0]);

    const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
    const axisColor = isDark ? '#a3a3a3' : '#525252';
    const dividerColor = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.18)';
    const homeColor = isDark ? '#60a5fa' : '#2563eb';
    const awayColor = isDark ? '#34d399' : '#059669';

    // Horizontal grid lines
    g.selectAll('.xg-grid')
      .data(yScale.ticks(4))
      .enter()
      .append('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', gridColor)
      .attr('stroke-dasharray', '3,3');

    // Half-time 45' vertical reference line
    if (maxMin >= 45) {
      g.append('line')
        .attr('x1', xScale(45))
        .attr('x2', xScale(45))
        .attr('y1', 0)
        .attr('y2', innerHeight)
        .attr('stroke', dividerColor)
        .attr('stroke-dasharray', '4,3');

      g.append('text')
        .attr('x', xScale(45) + 4)
        .attr('y', 10)
        .attr('fill', axisColor)
        .attr('font-size', '10px')
        .attr('font-family', 'JetBrains Mono, monospace')
        .text("45'");
    }

    // Current live minute marker line
    if (xgData.isLive && xgData.minute < maxMin) {
      g.append('line')
        .attr('x1', xScale(xgData.minute))
        .attr('x2', xScale(xgData.minute))
        .attr('y1', 0)
        .attr('y2', innerHeight)
        .attr('stroke', isDark ? '#fb7185' : '#e11d48')
        .attr('stroke-width', 1.25)
        .attr('stroke-dasharray', '3,3');
    }

    // Build step-series for Home & Away cumulative xG
    const homePoints: Array<{ minute: number; value: number }> = [{ minute: 0, value: 0 }];
    const awayPoints: Array<{ minute: number; value: number }> = [{ minute: 0, value: 0 }];

    for (const s of xgData.shots) {
      if (s.team === 'home') {
        homePoints.push({ minute: s.minute, value: s.cumulativeHomeXG });
      } else {
        awayPoints.push({ minute: s.minute, value: s.cumulativeAwayXG });
      }
    }
    homePoints.push({ minute: xgData.minute, value: xgData.home.expectedGoals });
    awayPoints.push({ minute: xgData.minute, value: xgData.away.expectedGoals });

    const stepLine = d3
      .line<{ minute: number; value: number }>()
      .x((d) => xScale(d.minute))
      .y((d) => yScale(d.value))
      .curve(d3.curveStepAfter);

    const stepArea = d3
      .area<{ minute: number; value: number }>()
      .x((d) => xScale(d.minute))
      .y0(innerHeight)
      .y1((d) => yScale(d.value))
      .curve(d3.curveStepAfter);

    // Subtle shaded fills
    g.append('path')
      .datum(homePoints)
      .attr('d', stepArea)
      .attr('fill', homeColor)
      .attr('fill-opacity', isDark ? 0.11 : 0.08);

    g.append('path')
      .datum(awayPoints)
      .attr('d', stepArea)
      .attr('fill', awayColor)
      .attr('fill-opacity', isDark ? 0.11 : 0.08);

    // Step xG lines
    g.append('path')
      .datum(homePoints)
      .attr('d', stepLine)
      .attr('fill', 'none')
      .attr('stroke', homeColor)
      .attr('stroke-width', 2.3);

    g.append('path')
      .datum(awayPoints)
      .attr('d', stepLine)
      .attr('fill', 'none')
      .attr('stroke', awayColor)
      .attr('stroke-width', 2.3);

    // Dashed horizontal reference lines showing ACTUAL GOALS vs cumulative xG endpoint
    const drawActualGoalPin = (goals: number, color: string, label: string) => {
      if (goals <= 0) return;
      g.append('line')
        .attr('x1', Math.max(0, xScale(xgData.minute) - 24))
        .attr('x2', xScale(xgData.minute))
        .attr('y1', yScale(goals))
        .attr('y2', yScale(goals))
        .attr('stroke', color)
        .attr('stroke-width', 1.4)
        .attr('stroke-dasharray', '2,2')
        .attr('opacity', 0.85);

      g.append('text')
        .attr('x', Math.min(innerWidth - 2, xScale(xgData.minute) + 4))
        .attr('y', yScale(goals) + 3)
        .attr('fill', color)
        .attr('font-size', '10px')
        .attr('font-weight', '700')
        .attr('font-family', 'JetBrains Mono, monospace')
        .text(label);
    };

    drawActualGoalPin(xgData.home.actualGoals, homeColor, `${xgData.home.actualGoals}Г`);
    drawActualGoalPin(xgData.away.actualGoals, awayColor, `${xgData.away.actualGoals}Г`);

    // Interactive shot markers (solid filled = Goal, hollow ringed = Missed Big Chance, small dot = Shot)
    const significantShots = xgData.shots.filter((s) => s.isGoal || s.isBigChance);

    g.selectAll('.shot-marker')
      .data(significantShots)
      .enter()
      .append('circle')
      .attr('class', 'shot-marker')
      .attr('cx', (d) => xScale(d.minute))
      .attr('cy', (d) =>
        yScale(d.team === 'home' ? d.cumulativeHomeXG : d.cumulativeAwayXG)
      )
      .attr('r', (d) => (hoveredShot?.id === d.id ? 6.5 : d.isGoal ? 5.2 : 4.2))
      .attr('fill', (d) =>
        d.isGoal
          ? d.team === 'home'
            ? homeColor
            : awayColor
          : isDark
          ? '#171717'
          : '#ffffff'
      )
      .attr('stroke', (d) => (d.team === 'home' ? homeColor : awayColor))
      .attr('stroke-width', (d) => (d.isGoal ? 2.2 : 1.8))
      .style('cursor', 'pointer')
      .on('mouseenter mousemove', (event, d) => {
        setHoveredShot(d);
        const bounds = containerRef.current?.getBoundingClientRect();
        if (bounds) {
          setTooltipPos({
            x: event.clientX - bounds.left,
            y: event.clientY - bounds.top,
          });
        }
      })
      .on('mouseleave', () => setHoveredShot(null));

    // Axes
    const xTicks = maxMin <= 45 ? [0, 15, 30, 45] : [0, 15, 30, 45, 60, 75, 90];
    const xAxis = d3
      .axisBottom(xScale)
      .tickValues(xTicks.filter((t) => t <= maxMin))
      .tickSize(0)
      .tickPadding(10)
      .tickFormat((d) => `${d}'`);

    const yAxis = d3
      .axisLeft(yScale)
      .ticks(4)
      .tickSize(0)
      .tickPadding(8)
      .tickFormat((d) => Number(d).toFixed(1));

    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis)
      .call((axis) => axis.select('.domain').attr('stroke', dividerColor))
      .selectAll('text')
      .attr('fill', axisColor)
      .attr('font-size', '11px')
      .attr('font-family', 'JetBrains Mono, monospace');

    g.append('g')
      .call(yAxis)
      .call((axis) => axis.select('.domain').remove())
      .selectAll('text')
      .attr('fill', axisColor)
      .attr('font-size', '11px')
      .attr('font-family', 'JetBrains Mono, monospace');
  }, [viewTab, xgData, chartWidth, isDark, hoveredShot]);

  if (xgData.isUpcoming) {
    return (
      <section className="p-4 sm:p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 flex items-start gap-3 text-xs text-neutral-600 dark:text-neutral-400">
        <Clock className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-neutral-900 dark:text-neutral-100">
            Live xG и реализация моментов — ожидание начала матча
          </div>
          <p className="mt-0.5">{xgData.overdueGoalSignal}</p>
        </div>
      </section>
    );
  }

  const maxBarScale = Math.max(
    1.5,
    xgData.home.expectedGoals,
    xgData.away.expectedGoals,
    xgData.home.actualGoals,
    xgData.away.actualGoals
  );

  const renderTeamRealizationCard = (
    stats: TeamLiveXGStats,
    accent: 'home' | 'away'
  ) => {
    const xgPct = Math.min(100, (stats.expectedGoals / maxBarScale) * 100);
    const goalsPct = Math.min(100, (stats.actualGoals / maxBarScale) * 100);

    const deltaClass =
      stats.finishingStatus === 'overperforming'
        ? 'text-emerald-600 dark:text-emerald-400'
        : stats.finishingStatus === 'underperforming'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-neutral-600 dark:text-neutral-300';

    const barXGColor = accent === 'home' ? 'bg-blue-500/80' : 'bg-emerald-500/80';
    const barGoalColor = accent === 'home' ? 'bg-blue-700 dark:bg-blue-300' : 'bg-emerald-700 dark:bg-emerald-300';
    const titleColor = accent === 'home' ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400';

    return (
      <div className="p-3.5 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs font-bold truncate ${titleColor}`}>
            {stats.teamName}
          </span>
          <span className={`inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold ${deltaClass}`}>
            {stats.finishingStatus === 'overperforming' ? (
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            ) : stats.finishingStatus === 'underperforming' ? (
              <TrendingDown className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Minus className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{formatSignedXG(stats.performanceDelta)}</span>
            <span className="font-sans font-semibold text-[11px]">· {stats.finishingLabel}</span>
          </span>
        </div>

        {/* Paired Created xG vs Realized Goals Bars */}
        <div className="space-y-2 text-[11px]">
          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono tabular-nums">
              <span className="font-sans text-neutral-500 dark:text-neutral-400">
                Создано моментов (xG)
              </span>
              <strong className="text-neutral-900 dark:text-white">
                {stats.expectedGoals.toFixed(2)} xG
              </strong>
            </div>
            <div className="h-2 w-full rounded-xs bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
              <div
                style={{ width: `${xgPct}%` }}
                className={`h-full rounded-xs ${barXGColor}`}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono tabular-nums">
              <span className="font-sans text-neutral-500 dark:text-neutral-400">
                Фактическая реализация (Голы)
              </span>
              <strong className="text-neutral-900 dark:text-white">
                {stats.actualGoals} ({stats.conversionEfficiencyPct}%)
              </strong>
            </div>
            <div className="h-2 w-full rounded-xs bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
              <div
                style={{ width: `${goalsPct}%` }}
                className={`h-full rounded-xs ${barGoalColor}`}
              />
            </div>
          </div>
        </div>

        {/* Unboxed Micro-Metadata */}
        <div className="pt-2 border-t border-neutral-200/80 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
          <span>
            Явные моменты: <strong className="text-neutral-900 dark:text-neutral-100">{stats.bigChancesCreated}</strong>{' '}
            (реал. {stats.bigChancesConverted} · упущ. {stats.bigChancesMissed})
          </span>
          <span>
            В створ: <strong className="text-neutral-900 dark:text-neutral-100">{stats.shotsOnTarget}/{stats.shotsTotal}</strong>
          </span>
        </div>
      </div>
    );
  };

  const filteredShots = [...xgData.shots]
    .reverse()
    .filter((s) => {
      if (eventFilter === 'goals') return s.isGoal;
      if (eventFilter === 'missed') return !s.isGoal && (s.isBigChance || s.outcome === 'saved');
      return true;
    });

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5 space-y-4">
      {/* Header & View Mode Segmented Control */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-rose-500 shrink-0" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Live xG: созданные моменты и реализация
            </h4>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
            <span className={xgData.isLive ? 'font-bold text-rose-600 dark:text-rose-400' : ''}>
              {xgData.isLive ? `LIVE ${xgData.minute}'` : "Итог 90'"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              xG: <strong className="text-neutral-900 dark:text-white">{xgData.home.expectedGoals.toFixed(2)} — {xgData.away.expectedGoals.toFixed(2)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Счет: <strong className="text-neutral-900 dark:text-white">{xgData.home.actualGoals} : {xgData.away.actualGoals}</strong>
            </span>
          </div>
        </div>

        <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-800 text-xs self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewTab('timeline')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
              viewTab === 'timeline'
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Накопление xG
          </button>
          <button
            type="button"
            onClick={() => setViewTab('conversion')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
              viewTab === 'conversion'
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Разрыв реализации
          </button>
          <button
            type="button"
            onClick={() => setViewTab('events')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
              viewTab === 'events'
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Лента моментов ({xgData.shots.length})
          </button>
        </div>
      </div>

      {/* Primary Side-by-Side Created xG vs Realization Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {renderTeamRealizationCard(xgData.home, 'home')}
        {renderTeamRealizationCard(xgData.away, 'away')}
      </div>

      {/* Interactive Detail Visualization */}
      {viewTab === 'timeline' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
                <span>{match.homeTeam} (xG)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                <span>{match.awayTeam} (xG)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full border-2 border-neutral-500 bg-white dark:bg-neutral-900 inline-block" />
                <span>Упущенный явный момент</span>
              </span>
            </div>
            <span>Наведите на маркер на графике для деталей удара</span>
          </div>

          <div
            ref={containerRef}
            className="relative w-full rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-2 overflow-hidden"
          >
            <svg
              ref={svgRef}
              className="w-full block select-none"
              role="img"
              aria-label="График накопления Live xG по минутам матча"
            />

            {hoveredShot && (
              <div
                className="pointer-events-none absolute z-20 bg-neutral-900/95 text-white border border-neutral-700 rounded-lg p-2.5 shadow-xl text-xs w-56"
                style={{
                  left: Math.min(Math.max(12, tooltipPos.x + 12), Math.max(12, chartWidth - 236)),
                  top: Math.max(8, Math.min(tooltipPos.y - 14, 120)),
                }}
              >
                <div className="flex items-center justify-between pb-1 mb-1 border-b border-neutral-800 font-mono tabular-nums">
                  <span className="font-bold text-white">{hoveredShot.minute}'</span>
                  <span
                    className={
                      hoveredShot.isGoal
                        ? 'text-emerald-400 font-bold'
                        : 'text-amber-300 font-semibold'
                    }
                  >
                    {OUTCOME_LABELS[hoveredShot.outcome]} · +{hoveredShot.xgValue.toFixed(2)} xG
                  </span>
                </div>
                <div className="text-[11px] text-neutral-200 font-medium">
                  {hoveredShot.player} ({hoveredShot.team === 'home' ? match.homeTeam : match.awayTeam})
                </div>
                <div className="mt-1.5 pt-1 border-t border-neutral-800 text-[10px] font-mono tabular-nums text-neutral-400 flex justify-between">
                  <span>Накоплено xG:</span>
                  <span className="text-neutral-200">
                    {hoveredShot.cumulativeHomeXG.toFixed(2)} — {hoveredShot.cumulativeAwayXG.toFixed(2)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {viewTab === 'conversion' && (
        <div className="p-4 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Отклонение реализации от ожидаемых голов (Δ = Голы − xG)
          </div>

          {[
            { stats: xgData.home, color: 'blue' as const },
            { stats: xgData.away, color: 'emerald' as const },
          ].map(({ stats, color }) => {
            const clamped = Math.max(-2, Math.min(2, stats.performanceDelta));
            const widthPct = (Math.abs(clamped) / 2) * 50;
            const isPos = clamped >= 0;

            return (
              <div key={stats.teamName} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-sans font-semibold text-neutral-800 dark:text-neutral-200">
                    {stats.teamName}
                  </span>
                  <span
                    className={
                      stats.performanceDelta >= 0.35
                        ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                        : stats.performanceDelta <= -0.35
                        ? 'text-amber-600 dark:text-amber-400 font-bold'
                        : 'text-neutral-600 dark:text-neutral-300 font-bold'
                    }
                  >
                    {formatSignedXG(stats.performanceDelta)} ({stats.actualGoals} гол. при {stats.expectedGoals.toFixed(2)} xG)
                  </span>
                </div>

                {/* Diverging Center-Zero Bar */}
                <div className="relative h-5 rounded-md bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-neutral-400 dark:bg-neutral-600 z-10" />
                  <div
                    className={`absolute top-1 bottom-1 rounded-xs ${
                      isPos
                        ? color === 'blue'
                          ? 'bg-blue-500'
                          : 'bg-emerald-500'
                        : 'bg-amber-500'
                    }`}
                    style={{
                      left: isPos ? '50%' : `${50 - widthPct}%`,
                      width: `${Math.max(1.5, widthPct)}%`,
                    }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-mono tabular-nums text-neutral-400">
                  <span>−2.0 (сильный недобор)</span>
                  <span>0.0 (норма)</span>
                  <span>+2.0 (перевыполнение)</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewTab === 'events' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Хронология моментов и ударов
            </div>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-neutral-200/70 dark:bg-neutral-800 text-[11px]">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'goals', label: 'Голы' },
                  { id: 'missed', label: 'Опасные упущ.' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setEventFilter(f.id)}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    eventFilter === f.id
                      ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 max-h-64 overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-neutral-100/80 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 sticky top-0">
                  <th className="py-2 px-3 font-semibold">Мин</th>
                  <th className="py-2 px-3 font-semibold">Команда / Игрок</th>
                  <th className="py-2 px-3 font-semibold text-right">Вес xG</th>
                  <th className="py-2 px-3 font-semibold text-right">Итог момента</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {filteredShots.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 px-3 text-center text-neutral-500">
                      Нет моментов по выбранному фильтру.
                    </td>
                  </tr>
                ) : (
                  filteredShots.map((s) => (
                    <tr
                      key={s.id}
                      className={
                        s.isGoal
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                      }
                    >
                      <td className="py-2 px-3 font-mono tabular-nums font-bold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                        {s.minute}'
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`font-semibold ${
                            s.team === 'home'
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {s.team === 'home' ? match.homeTeam : match.awayTeam}
                        </span>
                        <span className="text-neutral-400 mx-1.5">·</span>
                        <span className="text-neutral-700 dark:text-neutral-300">{s.player}</span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-neutral-900 dark:text-white whitespace-nowrap">
                        {s.xgValue.toFixed(2)}
                        {s.isBigChance && (
                          <span className="ml-1 text-[10px] font-sans font-semibold text-amber-600 dark:text-amber-400">
                            явн.
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            s.isGoal
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : s.outcome === 'saved'
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          {OUTCOME_LABELS[s.outcome]}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Analytical Signal Footer */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-start gap-2 text-xs text-neutral-700 dark:text-neutral-300">
        <Activity className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-neutral-900 dark:text-neutral-100 mr-1.5">Сигнал реализации:</strong>
          {xgData.overdueGoalSignal}
        </p>
      </div>
    </section>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { MatchAnalysis } from '../types/football';
import {
  AttackSamplePoint,
  AttackZoneCell,
  generateAttackHeatmapD3Data,
} from '../services/attackHeatmapD3Service';
import { Flame, Grid3X3, Layers, ArrowRight, Crosshair } from 'lucide-react';

interface AttackIntensityHeatmapD3Props {
  match: MatchAnalysis;
}

type TeamViewFilter = 'both' | 'home' | 'away';
type HeatmapLayerMode = 'contours' | 'grid';

export const AttackIntensityHeatmapD3: React.FC<AttackIntensityHeatmapD3Props> = ({ match }) => {
  const [teamFilter, setTeamFilter] = useState<TeamViewFilter>('both');
  const [layerMode, setLayerMode] = useState<HeatmapLayerMode>('contours');
  const [hoveredCell, setHoveredCell] = useState<AttackZoneCell | null>(null);
  const [pinnedCell, setPinnedCell] = useState<AttackZoneCell | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [canvasWidth, setCanvasWidth] = useState<number>(760);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const data = useMemo(() => generateAttackHeatmapD3Data(match), [match]);

  useEffect(() => {
    setPinnedCell(null);
    setHoveredCell(null);
  }, [match.id]);

  // Sync light/dark theme reactively
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Track responsive container width
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = Math.max(320, Math.floor(el.getBoundingClientRect().width));
      setCanvasWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Render D3.js pitch + KDE contour density heatmap + interactive 6x3 zone overlay
  useEffect(() => {
    const svgNode = svgRef.current;
    if (!svgNode) return;

    const svg = d3.select(svgNode);
    svg.selectAll('*').remove();

    const width = canvasWidth;
    const height = Math.round(Math.max(260, Math.min(430, width * 0.54)));
    const padX = 16;
    const padY = 14;
    const pitchW = width - padX * 2;
    const pitchH = height - padY * 2;

    svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', width).attr('height', height);

    const xScale = d3.scaleLinear().domain([0, 100]).range([0, pitchW]);
    const yScale = d3.scaleLinear().domain([0, 100]).range([0, pitchH]);

    const defs = svg.append('defs');
    const clipId = `pitch-clip-${match.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    defs
      .append('clipPath')
      .attr('id', clipId)
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', pitchW)
      .attr('height', pitchH)
      .attr('rx', 6);

    const rootG = svg.append('g').attr('transform', `translate(${padX},${padY})`);

    // 1. Pitch base turf with subtle alternating mown stripes
    const turfBg = isDark ? '#0d2219' : '#143828';
    const turfStripe = isDark ? '#102b1f' : '#184230';

    const clippedLayer = rootG.append('g').attr('clip-path', `url(#${clipId})`);
    clippedLayer
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', pitchW)
      .attr('height', pitchH)
      .attr('fill', turfBg);

    const stripeCount = 12;
    const stripeW = pitchW / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      if (i % 2 === 0) {
        clippedLayer
          .append('rect')
          .attr('x', i * stripeW)
          .attr('y', 0)
          .attr('width', stripeW)
          .attr('height', pitchH)
          .attr('fill', turfStripe);
      }
    }

    // 2. Heatmap Data Layer (D3 KDE Contours OR D3 6x3 Matrix)
    if (layerMode === 'contours') {
      const renderTeamContours = (
        samples: AttackSamplePoint[],
        colorInterpolator: (t: number) => string,
        maxOpacity: number
      ) => {
        const densityGen = d3
          .contourDensity<AttackSamplePoint>()
          .x((d) => xScale(d.x))
          .y((d) => yScale(d.y))
          .weight((d) => d.weight)
          .size([pitchW, pitchH])
          .bandwidth(Math.max(18, pitchW * 0.045))
          .thresholds(11);

        const contours = densityGen(samples);
        if (contours.length === 0) return;

        const maxVal = d3.max(contours, (c) => c.value) || 1;
        const colorScale = d3.scaleSequential(colorInterpolator).domain([0, maxVal]);
        const opacityScale = d3.scaleLinear().domain([0, maxVal]).range([0.08, maxOpacity]);
        const pathGen = d3.geoPath();

        clippedLayer
          .append('g')
          .selectAll('path')
          .data(contours)
          .enter()
          .append('path')
          .attr('d', (d) => pathGen(d) || '')
          .attr('fill', (d) => colorScale(d.value))
          .attr('fill-opacity', (d) => opacityScale(d.value))
          .attr('stroke', (d) => colorScale(d.value))
          .attr('stroke-opacity', (d) => Math.min(0.45, opacityScale(d.value) * 0.65))
          .attr('stroke-width', 0.7);
      };

      const homeInterpolator = d3.interpolateRgbBasis([
        'rgba(37, 99, 235, 0.12)',
        '#3b82f6',
        '#60a5fa',
        '#93c5fd',
      ]);
      const awayInterpolator = d3.interpolateRgbBasis([
        'rgba(16, 185, 129, 0.12)',
        '#10b981',
        '#34d399',
        '#fde047',
      ]);

      if (teamFilter === 'both' || teamFilter === 'home') {
        renderTeamContours(data.homeSamples, homeInterpolator, teamFilter === 'both' ? 0.72 : 0.85);
      }
      if (teamFilter === 'both' || teamFilter === 'away') {
        renderTeamContours(data.awaySamples, awayInterpolator, teamFilter === 'both' ? 0.72 : 0.85);
      }
    } else {
      // D3 6x3 Tactical Zone Matrix
      const homeColor = d3
        .scaleSequential(d3.interpolateRgbBasis(['#1e3a8a', '#2563eb', '#60a5fa']))
        .domain([0, 100]);
      const awayColor = d3
        .scaleSequential(d3.interpolateRgbBasis(['#065f46', '#10b981', '#fbbf24']))
        .domain([0, 100]);

      const cellGroup = clippedLayer.append('g');
      cellGroup
        .selectAll('.heat-cell')
        .data(data.cells)
        .enter()
        .append('rect')
        .attr('class', 'heat-cell')
        .attr('x', (d) => xScale(d.x0))
        .attr('y', (d) => yScale(d.y0))
        .attr('width', (d) => xScale(d.x1) - xScale(d.x0))
        .attr('height', (d) => yScale(d.y1) - yScale(d.y0))
        .attr('fill', (d) => {
          if (teamFilter === 'home') return homeColor(d.homeIntensity);
          if (teamFilter === 'away') return awayColor(d.awayIntensity);
          return d.homeIntensity >= d.awayIntensity
            ? homeColor(d.homeIntensity)
            : awayColor(d.awayIntensity);
        })
        .attr('fill-opacity', (d) => {
          const val =
            teamFilter === 'home'
              ? d.homeIntensity
              : teamFilter === 'away'
              ? d.awayIntensity
              : Math.max(d.homeIntensity, d.awayIntensity);
          return 0.14 + (val / 100) * 0.62;
        })
        .attr('stroke', 'rgba(255,255,255,0.16)')
        .attr('stroke-width', 1);

      // Numeric intensity readout inside each cell
      cellGroup
        .selectAll('.heat-cell-label')
        .data(data.cells)
        .enter()
        .append('text')
        .attr('x', (d) => (xScale(d.x0) + xScale(d.x1)) / 2)
        .attr('y', (d) => (yScale(d.y0) + yScale(d.y1)) / 2 + 4)
        .attr('text-anchor', 'middle')
        .attr('fill', '#ffffff')
        .attr('font-size', width < 480 ? '10px' : '11px')
        .attr('font-weight', '700')
        .attr('font-family', 'JetBrains Mono, monospace')
        .attr('pointer-events', 'none')
        .text((d) => {
          if (teamFilter === 'home') return `${d.homeIntensity}%`;
          if (teamFilter === 'away') return `${d.awayIntensity}%`;
          return `${d.homeIntensity}/${d.awayIntensity}`;
        });
    }

    // 3. Crisp Football Pitch Markings (drawn cleanly over heatmap)
    const lineColor = 'rgba(255, 255, 255, 0.55)';
    const pitchG = rootG.append('g').attr('pointer-events', 'none');

    // Outer boundary
    pitchG
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', pitchW)
      .attr('height', pitchH)
      .attr('rx', 6)
      .attr('fill', 'none')
      .attr('stroke', lineColor)
      .attr('stroke-width', 1.75);

    // Halfway line
    pitchG
      .append('line')
      .attr('x1', xScale(50))
      .attr('y1', 0)
      .attr('x2', xScale(50))
      .attr('y2', pitchH)
      .attr('stroke', lineColor)
      .attr('stroke-width', 1.4);

    // Center circle & spot
    const centerRadius = Math.min(pitchW, pitchH) * 0.145;
    pitchG
      .append('circle')
      .attr('cx', xScale(50))
      .attr('cy', yScale(50))
      .attr('r', centerRadius)
      .attr('fill', 'none')
      .attr('stroke', lineColor)
      .attr('stroke-width', 1.4);

    pitchG
      .append('circle')
      .attr('cx', xScale(50))
      .attr('cy', yScale(50))
      .attr('r', 2.6)
      .attr('fill', lineColor);

    // Left penalty area & 6-yard box
    pitchG
      .append('rect')
      .attr('x', 0)
      .attr('y', yScale(21))
      .attr('width', xScale(16.5))
      .attr('height', yScale(58))
      .attr('fill', 'none')
      .attr('stroke', lineColor)
      .attr('stroke-width', 1.4);

    pitchG
      .append('rect')
      .attr('x', 0)
      .attr('y', yScale(36.5))
      .attr('width', xScale(5.5))
      .attr('height', yScale(27))
      .attr('fill', 'none')
      .attr('stroke', lineColor)
      .attr('stroke-width', 1.4);

    pitchG
      .append('circle')
      .attr('cx', xScale(11))
      .attr('cy', yScale(50))
      .attr('r', 2.4)
      .attr('fill', lineColor);

    // Right penalty area & 6-yard box
    pitchG
      .append('rect')
      .attr('x', xScale(83.5))
      .attr('y', yScale(21))
      .attr('width', xScale(16.5))
      .attr('height', yScale(58))
      .attr('fill', 'none')
      .attr('stroke', lineColor)
      .attr('stroke-width', 1.4);

    pitchG
      .append('rect')
      .attr('x', xScale(94.5))
      .attr('y', yScale(36.5))
      .attr('width', xScale(5.5))
      .attr('height', yScale(27))
      .attr('fill', 'none')
      .attr('stroke', lineColor)
      .attr('stroke-width', 1.4);

    pitchG
      .append('circle')
      .attr('cx', xScale(89))
      .attr('cy', yScale(50))
      .attr('r', 2.4)
      .attr('fill', lineColor);

    // Goal frames outside left & right touchlines
    pitchG
      .append('rect')
      .attr('x', -6)
      .attr('y', yScale(43))
      .attr('width', 6)
      .attr('height', yScale(14))
      .attr('fill', 'none')
      .attr('stroke', 'rgba(255,255,255,0.7)')
      .attr('stroke-width', 1.5);

    pitchG
      .append('rect')
      .attr('x', pitchW)
      .attr('y', yScale(43))
      .attr('width', 6)
      .attr('height', yScale(14))
      .attr('fill', 'none')
      .attr('stroke', 'rgba(255,255,255,0.7)')
      .attr('stroke-width', 1.5);

    // 4. Interactive Invisible 6x3 Hit Layer (works in BOTH Contours & Grid modes)
    const activeCellId = pinnedCell?.id ?? hoveredCell?.id ?? null;

    rootG
      .append('g')
      .selectAll('.zone-hit')
      .data(data.cells)
      .enter()
      .append('rect')
      .attr('class', 'zone-hit')
      .attr('x', (d) => xScale(d.x0))
      .attr('y', (d) => yScale(d.y0))
      .attr('width', (d) => xScale(d.x1) - xScale(d.x0))
      .attr('height', (d) => yScale(d.y1) - yScale(d.y0))
      .attr('fill', (d) =>
        d.id === activeCellId ? 'rgba(255, 255, 255, 0.10)' : 'transparent'
      )
      .attr('stroke', (d) =>
        d.id === pinnedCell?.id
          ? '#fbbf24'
          : d.id === hoveredCell?.id
          ? 'rgba(255,255,255,0.55)'
          : 'none'
      )
      .attr('stroke-width', (d) => (d.id === pinnedCell?.id ? 2 : 1.25))
      .style('cursor', 'pointer')
      .on('mouseenter mousemove', (event, d) => {
        setHoveredCell(d);
        const bounds = containerRef.current?.getBoundingClientRect();
        if (bounds) {
          setTooltipPos({
            x: event.clientX - bounds.left,
            y: event.clientY - bounds.top,
          });
        }
      })
      .on('mouseleave', () => setHoveredCell(null))
      .on('click', (_, d) => {
        setPinnedCell((prev) => (prev?.id === d.id ? null : d));
      });
  }, [data, teamFilter, layerMode, canvasWidth, isDark, hoveredCell, pinnedCell, match.id]);

  const inspectedCell = pinnedCell ?? hoveredCell;

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5 space-y-4">
      {/* Header & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Тепловая карта интенсивности атак (D3.js)
            </h4>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            <span>Пространственная плотность атак обеих команд</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Наведите или нажмите на сектор поля для деталей</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Team Filter Segmented Control */}
          <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-800 text-xs">
            <button
              type="button"
              onClick={() => setTeamFilter('both')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                teamFilter === 'both'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Обе команды
            </button>
            <button
              type="button"
              onClick={() => setTeamFilter('home')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap max-w-[140px] truncate ${
                teamFilter === 'home'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {match.homeTeam}
            </button>
            <button
              type="button"
              onClick={() => setTeamFilter('away')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap max-w-[140px] truncate ${
                teamFilter === 'away'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {match.awayTeam}
            </button>
          </div>

          {/* Layer Mode Segmented Control */}
          <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-800 text-xs">
            <button
              type="button"
              onClick={() => setLayerMode('contours')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                layerMode === 'contours'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Контуры KDE</span>
            </button>
            <button
              type="button"
              onClick={() => setLayerMode('grid')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                layerMode === 'grid'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>Секторы 6×3</span>
            </button>
          </div>
        </div>
      </div>

      {/* Attack Direction Strip */}
      <div className="flex items-center justify-between text-xs font-medium px-1">
        <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
          <span className="w-2.5 h-2.5 rounded-xs bg-blue-500 inline-block shrink-0" />
          <span className="font-semibold truncate max-w-[160px] sm:max-w-none">{match.homeTeam} атакует</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </div>
        <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
          <ArrowRight className="w-3.5 h-3.5 rotate-180 shrink-0" />
          <span className="font-semibold truncate max-w-[160px] sm:max-w-none">{match.awayTeam} атакует</span>
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block shrink-0" />
        </div>
      </div>

      {/* D3.js Pitch Canvas Container */}
      <div
        ref={containerRef}
        className="relative w-full rounded-xl bg-neutral-950 border border-neutral-800 overflow-hidden"
      >
        <svg
          ref={svgRef}
          className="w-full block select-none"
          role="img"
          aria-label={`D3.js тепловая карта интенсивности атак ${match.homeTeam} против ${match.awayTeam}`}
        />

        {/* Hover Tooltip */}
        {hoveredCell && (
          <div
            className="pointer-events-none absolute z-20 bg-neutral-900/95 text-white border border-neutral-700 rounded-lg p-3 shadow-xl text-xs w-60"
            style={{
              left: Math.min(Math.max(12, tooltipPos.x + 14), Math.max(12, canvasWidth - 256)),
              top: Math.max(10, Math.min(tooltipPos.y - 16, 175)),
            }}
          >
            <div className="pb-1.5 mb-1.5 border-b border-neutral-800">
              <div className="font-bold text-neutral-100">{hoveredCell.zoneLabel}</div>
              <div className="text-[11px] text-neutral-400">{hoveredCell.corridorLabel}</div>
            </div>
            <div className="space-y-1.5 font-mono tabular-nums text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-blue-300 truncate">{match.homeTeam}</span>
                <span>
                  <strong className="text-white">{hoveredCell.homeIntensity}%</strong>{' '}
                  <span className="text-neutral-400">({hoveredCell.homeAttacks} ат.)</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-emerald-300 truncate">{match.awayTeam}</span>
                <span>
                  <strong className="text-white">{hoveredCell.awayIntensity}%</strong>{' '}
                  <span className="text-neutral-400">({hoveredCell.awayAttacks} ат.)</span>
                </span>
              </div>
              {(hoveredCell.homeShots > 0 || hoveredCell.awayShots > 0) && (
                <div className="pt-1.5 mt-1 border-t border-neutral-800 flex items-center justify-between text-[10px] text-neutral-300">
                  <span>Удары / xG:</span>
                  <span>
                    {hoveredCell.homeShots} ({hoveredCell.homeXG}) : {hoveredCell.awayShots} ({hoveredCell.awayXG})
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Color Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
        <div className="flex flex-wrap items-center gap-4">
          {(teamFilter === 'both' || teamFilter === 'home') && (
            <div className="flex items-center gap-2">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">{match.homeTeam}:</span>
              <span className="font-mono tabular-nums text-[10px]">0%</span>
              <span
                className="w-20 h-2 rounded-xs inline-block"
                style={{ background: 'linear-gradient(90deg, rgba(37,99,235,0.2), #2563eb, #93c5fd)' }}
              />
              <span className="font-mono tabular-nums text-[10px]">100%</span>
            </div>
          )}
          {(teamFilter === 'both' || teamFilter === 'away') && (
            <div className="flex items-center gap-2">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">{match.awayTeam}:</span>
              <span className="font-mono tabular-nums text-[10px]">0%</span>
              <span
                className="w-20 h-2 rounded-xs inline-block"
                style={{ background: 'linear-gradient(90deg, rgba(16,185,129,0.2), #10b981, #fde047)' }}
              />
              <span className="font-mono tabular-nums text-[10px]">100%</span>
            </div>
          )}
        </div>

        <div className="font-mono tabular-nums">
          {pinnedCell
            ? `Закреплен сектор: ${pinnedCell.zoneLabel} · нажмите повторно для сброса`
            : 'Клик по сектору закрепляет инспектор зоны'}
        </div>
      </div>

      {/* Bottom Analytical Breakdown: Channel Distribution + Inspected Zone */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
        {/* Home Team Channel Breakdown */}
        <div className="p-3.5 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-blue-600 dark:text-blue-400 truncate pr-2">
              {data.homeSummary.teamName}
            </span>
            <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400 shrink-0">
              {data.homeSummary.totalAttacks} ат. · {data.homeSummary.finalThirdEntries} в фин. трети
            </span>
          </div>

          <div className="space-y-1.5 text-[11px] font-mono tabular-nums">
            <div className="flex items-center justify-between text-neutral-600 dark:text-neutral-300">
              <span>Левый · Центр · Правый</span>
              <span className="font-bold text-neutral-900 dark:text-white">
                {data.homeSummary.leftFlankPct}% · {data.homeSummary.centerPct}% · {data.homeSummary.rightFlankPct}%
              </span>
            </div>
            <div className="h-2 w-full rounded-xs overflow-hidden flex bg-neutral-100 dark:bg-neutral-800">
              <div style={{ width: `${data.homeSummary.leftFlankPct}%` }} className="bg-blue-400" />
              <div style={{ width: `${data.homeSummary.centerPct}%` }} className="bg-blue-600" />
              <div style={{ width: `${data.homeSummary.rightFlankPct}%` }} className="bg-blue-800" />
            </div>
          </div>

          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
            Пик: <strong className="text-neutral-800 dark:text-neutral-200">{data.homeSummary.peakZoneLabel}</strong>{' '}
            <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
              ({data.homeSummary.peakIntensity}%)
            </span>
          </div>
        </div>

        {/* Away Team Channel Breakdown */}
        <div className="p-3.5 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-emerald-600 dark:text-emerald-400 truncate pr-2">
              {data.awaySummary.teamName}
            </span>
            <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400 shrink-0">
              {data.awaySummary.totalAttacks} ат. · {data.awaySummary.finalThirdEntries} в фин. трети
            </span>
          </div>

          <div className="space-y-1.5 text-[11px] font-mono tabular-nums">
            <div className="flex items-center justify-between text-neutral-600 dark:text-neutral-300">
              <span>Левый · Центр · Правый</span>
              <span className="font-bold text-neutral-900 dark:text-white">
                {data.awaySummary.leftFlankPct}% · {data.awaySummary.centerPct}% · {data.awaySummary.rightFlankPct}%
              </span>
            </div>
            <div className="h-2 w-full rounded-xs overflow-hidden flex bg-neutral-100 dark:bg-neutral-800">
              <div style={{ width: `${data.awaySummary.leftFlankPct}%` }} className="bg-emerald-400" />
              <div style={{ width: `${data.awaySummary.centerPct}%` }} className="bg-emerald-600" />
              <div style={{ width: `${data.awaySummary.rightFlankPct}%` }} className="bg-teal-700" />
            </div>
          </div>

          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
            Пик: <strong className="text-neutral-800 dark:text-neutral-200">{data.awaySummary.peakZoneLabel}</strong>{' '}
            <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              ({data.awaySummary.peakIntensity}%)
            </span>
          </div>
        </div>

        {/* Active / Pinned Zone Inspector */}
        <div className="p-3.5 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-neutral-900 dark:text-neutral-100 inline-flex items-center gap-1.5 truncate">
              <Crosshair className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>{inspectedCell ? inspectedCell.zoneLabel : 'Инспектор сектора'}</span>
            </span>
            {pinnedCell && (
              <button
                type="button"
                onClick={() => setPinnedCell(null)}
                className="text-[11px] font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-white shrink-0"
              >
                Сбросить
              </button>
            )}
          </div>

          {inspectedCell ? (
            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="text-[11px] font-sans text-neutral-500 dark:text-neutral-400">
                {inspectedCell.corridorLabel}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-blue-600 dark:text-blue-400 truncate pr-2">{match.homeTeam}</span>
                <span className="font-bold text-neutral-900 dark:text-white">
                  {inspectedCell.homeIntensity}% · {inspectedCell.homeAttacks} ат. · xG {inspectedCell.homeXG}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-emerald-600 dark:text-emerald-400 truncate pr-2">{match.awayTeam}</span>
                <span className="font-bold text-neutral-900 dark:text-white">
                  {inspectedCell.awayIntensity}% · {inspectedCell.awayAttacks} ат. · xG {inspectedCell.awayXG}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              Выберите любой из 18 секторов на поле, чтобы сравнить плотность атак, удары и xG команд в конкретной зоне.
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

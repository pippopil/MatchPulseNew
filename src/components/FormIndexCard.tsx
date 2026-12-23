import React, { useMemo } from 'react';
import { MatchAnalysis } from '../types/football';
import { analyzeMatchFormIndex, TeamFormIndexProfile } from '../services/formIndexService';
import { Activity, TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface FormIndexCardProps {
  match: MatchAnalysis;
}

export const FormIndexCard: React.FC<FormIndexCardProps> = ({ match }) => {
  const analysis = useMemo(() => analyzeMatchFormIndex(match), [match]);

  // Shared SVG trajectory geometry (cumulative points 0..15 across M1..M5)
  const svgW = 240;
  const svgH = 92;
  const padL = 22;
  const padR = 14;
  const padT = 12;
  const padB = 20;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const getX = (idx: number) => padL + (idx / 4) * plotW;
  const getY = (cumPts: number) => padT + plotH - (cumPts / 15) * plotH;

  const homePointsStr = analysis.home.matches
    .map((m, idx) => `${getX(idx).toFixed(1)},${getY(m.cumulativePoints).toFixed(1)}`)
    .join(' ');
  const awayPointsStr = analysis.away.matches
    .map((m, idx) => `${getX(idx).toFixed(1)},${getY(m.cumulativePoints).toFixed(1)}`)
    .join(' ');

  const renderTrendIndicator = (profile: TeamFormIndexProfile) => {
    if (profile.trend === 'rising') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          <TrendingUp className="w-3 h-3" />
          <span>{profile.trendLabel}</span>
        </span>
      );
    }
    if (profile.trend === 'falling') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
          <TrendingDown className="w-3 h-3" />
          <span>{profile.trendLabel}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
        <Minus className="w-3 h-3" />
        <span>{profile.trendLabel}</span>
      </span>
    );
  };

  const renderTeamBlock = (profile: TeamFormIndexProfile, side: 'home' | 'away') => {
    const teamAccent =
      side === 'home'
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-emerald-600 dark:text-emerald-400';
    const progressFill =
      side === 'home'
        ? 'bg-blue-600 dark:bg-blue-500'
        : 'bg-emerald-600 dark:bg-emerald-500';

    if (!profile.hasData) {
      return (
        <div className="space-y-2 min-w-0 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800/40 border border-dashed border-neutral-300 dark:border-neutral-700 text-center">
          <div className={`text-xs font-bold truncate ${teamAccent}`}>{profile.teamName}</div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {match.statsLoading ? 'Загрузка реальной формы...' : 'Нет данных о последних матчах'}
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-3 min-w-0">
        {/* Team name + Form Index value */}
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0">
            <div className={`text-xs font-bold truncate ${teamAccent}`}>
              {profile.teamName}
            </div>
            <div className="mt-0.5">{renderTrendIndicator(profile)}</div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-lg font-extrabold font-mono tabular-nums text-neutral-900 dark:text-white leading-none">
              {profile.formIndex}
              <span className="text-[11px] font-normal text-neutral-400">/100</span>
            </div>
            <div className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 mt-0.5">
              {profile.totalPoints}/{profile.maxPoints} очк.
            </div>
          </div>
        </div>

        {/* Form Index Linear Gauge */}
        <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${progressFill}`}
            style={{ width: `${profile.formIndex}%` }}
          />
        </div>

        {/* Graphical W/D/L Vertical Step Bars (Oldest -> Newest) */}
        <div className="grid grid-cols-5 gap-1.5 items-end h-14 pt-1">
          {profile.matches.map((m) => {
            const barHeight = m.result === 'W' ? '100%' : m.result === 'D' ? '56%' : '26%';
            const barTone =
              m.result === 'W'
                ? 'bg-emerald-500 dark:bg-emerald-500'
                : m.result === 'D'
                ? 'bg-amber-500 dark:bg-amber-500'
                : 'bg-rose-500 dark:bg-rose-500';
            const textTone =
              m.result === 'W'
                ? 'text-emerald-700 dark:text-emerald-400'
                : m.result === 'D'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400';

            return (
              <div
                key={m.index}
                className="flex flex-col items-center justify-end h-full gap-1 group"
                title={
                  profile.hasDetailedMatches
                    ? `${m.date} · ${m.isHome ? 'Дома' : 'В гостях'} против ${m.opponent} (${m.score}) — ${m.resultRu}`
                    : `Матч ${m.index}: ${m.resultRu}`
                }
              >
                <div className="w-full flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-xs transition-opacity group-hover:opacity-85 ${barTone}`}
                    style={{ height: barHeight }}
                  />
                </div>
                <span className={`text-[10px] font-mono font-bold leading-none ${textTone}`}>
                  {m.resultRu}
                </span>
              </div>
            );
          })}
        </div>

        {/* Compact W-D-L & Goals Summary */}
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 pt-1 border-t border-neutral-100 dark:border-neutral-800">
          <span>
            <strong className="text-emerald-600 dark:text-emerald-400">{profile.wins}В</strong>
            <span className="mx-1">·</span>
            <strong className="text-amber-600 dark:text-amber-400">{profile.draws}Н</strong>
            <span className="mx-1">·</span>
            <strong className="text-rose-600 dark:text-rose-400">{profile.losses}П</strong>
          </span>
          <span>
            {profile.hasDetailedMatches ? (
              <>
                Мячи: <strong className="text-neutral-800 dark:text-neutral-200">{profile.goalsFor5}:{profile.goalsAgainst5}</strong>
              </>
            ) : (
              <span className="text-neutral-400">Мячи: —</span>
            )}
          </span>
        </div>
      </div>
    );
  };

  if (!analysis.hasData) {
    return (
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 text-center space-y-1.5">
        <div className="flex items-center justify-center gap-2 text-xs font-bold text-neutral-700 dark:text-neutral-200">
          <Activity className="w-4 h-4 text-neutral-400" />
          <span>Индекс формы (последние 5 матчей)</span>
        </div>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          {match.statsLoading
            ? 'Загружаем реальные результаты последних матчей...'
            : 'Для этого матча внешний источник пока не предоставил историю последних игр.'}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 space-y-3.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <h4 className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
            Индекс формы (Form Index · старейший → последний)
          </h4>
        </div>

        <div className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300 font-mono tabular-nums">
          <span
            className={
              analysis.leaderSide === 'home'
                ? 'text-blue-600 dark:text-blue-400 font-semibold'
                : analysis.leaderSide === 'away'
                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'text-neutral-500 dark:text-neutral-400'
            }
          >
            {analysis.leaderLabel}
          </span>
        </div>
      </div>

      {/* 3-Column Visual Grid: Home Bar Strip | Dual Cumulative Trajectory SVG | Away Bar Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-4">
          {renderTeamBlock(analysis.home, 'home')}
        </div>

        {/* Central Cumulative 5-Match Momentum Chart */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center px-2 py-2 bg-neutral-50/70 dark:bg-neutral-800/35 rounded-lg border border-neutral-200/70 dark:border-neutral-800">
          <div className="w-full flex items-center justify-between text-[10px] text-neutral-500 dark:text-neutral-400 mb-1 px-1">
            <span>Набор очков (М1 → М5)</span>
            <span className="font-mono tabular-nums">макс. 15</span>
          </div>

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full max-w-[260px] h-auto overflow-visible"
            role="img"
            aria-label="График набора очков за последние 5 матчей"
          >
            {/* Horizontal reference lines: 0, 5, 10, 15 */}
            {[0, 5, 10, 15].map((tick) => {
              const y = getY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeDasharray={tick === 0 ? undefined : '2 3'}
                    className="text-neutral-200 dark:text-neutral-800"
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-neutral-400 dark:fill-neutral-500 text-[9px] font-mono"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* X-axis match labels M1..M5 */}
            {[0, 1, 2, 3, 4].map((idx) => (
              <text
                key={idx}
                x={getX(idx)}
                y={svgH - 4}
                textAnchor="middle"
                className="fill-neutral-400 dark:fill-neutral-500 text-[9px] font-mono"
              >
                М{idx + 1}
              </text>
            ))}

            {/* Away cumulative trajectory */}
            <polyline
              fill="none"
              stroke="#10b981"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={awayPointsStr}
            />

            {/* Home cumulative trajectory */}
            <polyline
              fill="none"
              stroke="#3b82f6"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={homePointsStr}
            />

            {/* Away nodes */}
            {analysis.away.matches.map((m, idx) => (
              <circle
                key={`a-${idx}`}
                cx={getX(idx)}
                cy={getY(m.cumulativePoints)}
                r="3.2"
                fill={m.result === 'W' ? '#10b981' : m.result === 'D' ? '#f59e0b' : '#f43f5e'}
                stroke="#ffffff"
                strokeWidth="1"
                className="dark:stroke-neutral-900"
              >
                <title>{`${analysis.away.teamName} М${m.index}: ${m.resultRu} (${m.score}) · ${m.cumulativePoints} очк.`}</title>
              </circle>
            ))}

            {/* Home nodes */}
            {analysis.home.matches.map((m, idx) => (
              <circle
                key={`h-${idx}`}
                cx={getX(idx)}
                cy={getY(m.cumulativePoints)}
                r="3.2"
                fill={m.result === 'W' ? '#10b981' : m.result === 'D' ? '#f59e0b' : '#f43f5e'}
                stroke="#ffffff"
                strokeWidth="1"
                className="dark:stroke-neutral-900"
              >
                <title>{`${analysis.home.teamName} М${m.index}: ${m.resultRu} (${m.score}) · ${m.cumulativePoints} очк.`}</title>
              </circle>
            ))}
          </svg>

          {/* Clean unboxed legend */}
          <div className="w-full flex items-center justify-center gap-3 text-[10px] text-neutral-500 dark:text-neutral-400 pt-1">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-blue-500 inline-block" />
              Хозяева
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-emerald-500 inline-block" />
              Гости
            </span>
            <span className="text-neutral-400">·</span>
            <span>В / Н / П</span>
          </div>
        </div>

        <div className="lg:col-span-4">
          {renderTeamBlock(analysis.away, 'away')}
        </div>
      </div>
    </div>
  );
};

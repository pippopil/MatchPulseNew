import React, { useMemo, useState } from 'react';
import { MatchAnalysis } from '../types/football';
import { generateLiveLast30MinOdds, LiveOddsSnapshotRow } from '../services/d3DynamicsService';
import { ArrowDownRight, ArrowUpRight, Minus, Clock } from 'lucide-react';

interface LiveOddsChangesTableProps {
  match: MatchAnalysis;
}

function formatDelta(delta: number): string {
  if (Math.abs(delta) < 0.005) return '0.00';
  return `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`;
}

function getDeltaToneClass(delta: number): string {
  if (delta <= -0.01) return 'text-emerald-600 dark:text-emerald-400';
  if (delta >= 0.01) return 'text-rose-600 dark:text-rose-400';
  return 'text-neutral-400 dark:text-neutral-500';
}

function getMovementSummary(row: LiveOddsSnapshotRow, isOldest: boolean): string {
  if (row.eventNote) return row.eventNote;
  if (isOldest) return 'Базовая точка окна';

  const moves: Array<{ label: string; delta: number }> = [
    { label: 'П1', delta: row.homeDelta },
    { label: 'Х', delta: row.drawDelta },
    { label: 'П2', delta: row.awayDelta },
  ];

  const sharpestDrop = moves.reduce((best, cur) => (cur.delta < best.delta ? cur : best), moves[0]);
  const sharpestRise = moves.reduce((best, cur) => (cur.delta > best.delta ? cur : best), moves[0]);

  if (sharpestDrop.delta <= -0.05) {
    return `Снижение на ${sharpestDrop.label}`;
  }
  if (sharpestRise.delta >= 0.08) {
    return `Рост на ${sharpestRise.label}`;
  }
  return 'Умеренная коррекция';
}

export const LiveOddsChangesTable: React.FC<LiveOddsChangesTableProps> = ({ match }) => {
  const [onlySignificant, setOnlySignificant] = useState(false);

  const oddsData = useMemo(() => generateLiveLast30MinOdds(match), [match]);

  if (match.status !== 'live') {
    return (
      <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/50 text-xs text-neutral-600 dark:text-neutral-400">
        Таблица изменений коэффициентов за последние 30 минут доступна только во время лайв-матчей.
      </div>
    );
  }

  const visibleRows = onlySignificant
    ? oddsData.rows.filter(
        (row, idx) =>
          idx === 0 ||
          Boolean(row.eventNote) ||
          Math.abs(row.homeDelta) >= 0.04 ||
          Math.abs(row.drawDelta) >= 0.04 ||
          Math.abs(row.awayDelta) >= 0.04
      )
    : oddsData.rows;

  const summaryItems = [
    {
      code: 'П1',
      label: match.homeTeam,
      value: oddsData.currentOdds.homeWin,
      netDelta: oddsData.netChange30m.homeWin,
    },
    {
      code: 'Х',
      label: 'Ничья',
      value: oddsData.currentOdds.draw,
      netDelta: oddsData.netChange30m.draw,
    },
    {
      code: 'П2',
      label: match.awayTeam,
      value: oddsData.currentOdds.awayWin,
      netDelta: oddsData.netChange30m.awayWin,
    },
  ];

  const renderDeltaBadge = (delta: number, isBaseline: boolean) => {
    if (isBaseline) {
      return (
        <span className="inline-flex items-center justify-end gap-0.5 text-[11px] font-mono tabular-nums text-neutral-400">
          —
        </span>
      );
    }

    const isDrop = delta <= -0.01;
    const isRise = delta >= 0.01;

    return (
      <span
        className={`inline-flex items-center justify-end gap-0.5 text-[11px] font-mono tabular-nums font-semibold ${getDeltaToneClass(
          delta
        )}`}
      >
        {isDrop ? (
          <ArrowDownRight className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : isRise ? (
          <ArrowUpRight className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : (
          <Minus className="w-3 h-3 shrink-0" aria-hidden="true" />
        )}
        <span>{formatDelta(delta)}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            Движение коэффициентов П1 / Х / П2 за последние 30 минут
          </h4>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              Окно {oddsData.windowStartMinute}'–{oddsData.windowEndMinute}'
            </span>
            <span aria-hidden="true">·</span>
            <span>Шаг 5 мин</span>
            <span aria-hidden="true">·</span>
            <span>Снижение кэф. = рост вероятности исхода</span>
          </div>
        </div>

        {/* Segmented Filter Control */}
        <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700/70 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setOnlySignificant(false)}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
              !onlySignificant
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            Все срезы ({oddsData.rows.length})
          </button>
          <button
            type="button"
            onClick={() => setOnlySignificant(true)}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
              onlySignificant
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            Значимые сдвиги
          </button>
        </div>
      </div>

      {/* Compact 3-Column 30-Minute Net Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        {summaryItems.map((item) => {
          const isDrop = item.netDelta <= -0.01;
          const isRise = item.netDelta >= 0.01;

          return (
            <div
              key={item.code}
              className="p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-800"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                  {item.code}
                </span>
                <span className="truncate text-[11px]">{item.label}</span>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 font-mono tabular-nums">
                <span className="text-base font-bold text-neutral-900 dark:text-white">
                  {item.value.toFixed(2)}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 text-xs font-semibold ${getDeltaToneClass(
                    item.netDelta
                  )}`}
                >
                  {isDrop ? (
                    <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : isRise ? (
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{formatDelta(item.netDelta)}</span>
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-neutral-500 dark:text-neutral-400">
                Итог за 30 мин
              </div>
            </div>
          );
        })}
      </div>

      {/* Compact Odds Movement Table */}
      <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-neutral-100/70 dark:bg-neutral-900/80 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Минута</th>
              <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                П1 <span className="font-normal text-neutral-400">({match.homeTeam})</span>
              </th>
              <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Х (Ничья)</th>
              <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                П2 <span className="font-normal text-neutral-400">({match.awayTeam})</span>
              </th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Драйвер / Событие</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {visibleRows.map((row, idx) => {
              const isLatest = row.minute === oddsData.windowEndMinute;
              const isOldest = row.minute === oddsData.windowStartMinute;
              const hasEvent = Boolean(row.eventNote);

              return (
                <tr
                  key={row.id}
                  className={`transition-colors ${
                    isLatest
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                      : hasEvent
                      ? 'bg-amber-50/40 dark:bg-amber-950/15'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                  }`}
                >
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span
                        className={`font-bold ${
                          isLatest
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-neutral-900 dark:text-neutral-100'
                        }`}
                      >
                        {row.minuteLabel}
                      </span>
                      <span className="text-[11px] text-neutral-500 dark:text-neutral-400 font-sans">
                        {row.minutesAgoLabel}
                      </span>
                    </div>
                  </td>

                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-baseline justify-end gap-2 font-mono tabular-nums">
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {row.homeWin.toFixed(2)}
                      </span>
                      {renderDeltaBadge(row.homeDelta, isOldest)}
                    </div>
                  </td>

                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-baseline justify-end gap-2 font-mono tabular-nums">
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {row.draw.toFixed(2)}
                      </span>
                      {renderDeltaBadge(row.drawDelta, isOldest)}
                    </div>
                  </td>

                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-baseline justify-end gap-2 font-mono tabular-nums">
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {row.awayWin.toFixed(2)}
                      </span>
                      {renderDeltaBadge(row.awayDelta, isOldest)}
                    </div>
                  </td>

                  <td className="py-2.5 px-3 text-neutral-600 dark:text-neutral-300">
                    <span
                      className={
                        hasEvent
                          ? 'font-semibold text-amber-700 dark:text-amber-300'
                          : idx === visibleRows.length - 1 && isOldest
                          ? 'text-neutral-400 dark:text-neutral-500'
                          : ''
                      }
                    >
                      {getMovementSummary(row, isOldest)}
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

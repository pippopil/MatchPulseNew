import React, { useMemo, useState } from 'react';
import { SignalRecord } from '../types/football';
import {
  computeSignalBacktestStats,
  exportSignalLogToCSV
} from '../services/signalTrackerService';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  Download,
  Trash2,
  Target,
  ShieldCheck
} from 'lucide-react';

interface SignalTrackerPanelProps {
  records: SignalRecord[];
  onClear: () => void;
}

export const SignalTrackerPanel: React.FC<SignalTrackerPanelProps> = ({
  records,
  onClear
}) => {
  const [expanded, setExpanded] = useState(false);
  const stats = useMemo(() => computeSignalBacktestStats(records), [records]);

  const handleExport = () => {
    const csv = exportSignalLogToCSV(records);
    const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), csv], {
      type: 'text/csv;charset=utf-8;'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `MatchPulse_Signals_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 space-y-3 shadow-xs">
      {/* Summary Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2.5 text-left min-w-0"
        >
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Target className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <span>Журнал прохода сигналов (бэктест)</span>
              {stats.resolved > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                    stats.hitRate >= 60
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : stats.hitRate >= 48
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {stats.hitRate}% ({stats.hits}/{stats.resolved})
                </span>
              )}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
              Записано: {stats.totalRecorded} · В игре: {stats.pending} · Завершено: {stats.resolved}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {records.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExport}
                className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 inline-flex items-center gap-1"
                title="Экспортировать журнал сигналов в CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </button>
              <button
                type="button"
                onClick={onClear}
                className="p-1.5 text-neutral-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800"
                title="Очистить историю сигналов"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 inline-flex items-center gap-1"
          >
            <span>{expanded ? 'Скрыть' : 'Подробнее'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200/70 dark:border-neutral-700/60">
          <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Назревает гол (15′)</div>
          <div className="mt-0.5 font-mono font-bold text-neutral-900 dark:text-white tabular-nums">
            {stats.liveBrewing.total > 0 ? `${stats.liveBrewing.hitRate}%` : '—'}
            <span className="ml-1 text-[10px] font-normal text-neutral-500">
              ({stats.liveBrewing.hits}/{stats.liveBrewing.total})
            </span>
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200/70 dark:border-neutral-700/60">
          <div className="text-[10px] text-neutral-500 dark:text-neutral-400">1-й тайм 0:0</div>
          <div className="mt-0.5 font-mono font-bold text-neutral-900 dark:text-white tabular-nums">
            {stats.firstHalf00.total > 0 ? `${stats.firstHalf00.hitRate}%` : '—'}
            <span className="ml-1 text-[10px] font-normal text-neutral-500">
              ({stats.firstHalf00.hits}/{stats.firstHalf00.total})
            </span>
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/50">
          <div className="text-[10px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" />
            Строгий 3/4+
          </div>
          <div className="mt-0.5 font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {stats.strictOnly.total > 0 ? `${stats.strictOnly.hitRate}%` : '—'}
            <span className="ml-1 text-[10px] font-normal opacity-80">
              ({stats.strictOnly.hits}/{stats.strictOnly.total})
            </span>
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200/70 dark:border-neutral-700/60">
          <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Реальные статы</div>
          <div className="mt-0.5 font-mono font-bold text-neutral-900 dark:text-white tabular-nums">
            {stats.realStatsOnly.total > 0 ? `${stats.realStatsOnly.hitRate}%` : '—'}
            <span className="ml-1 text-[10px] font-normal text-neutral-500">
              ({stats.realStatsOnly.hits}/{stats.realStatsOnly.total})
            </span>
          </div>
        </div>
      </div>

      {/* Calibration Hint */}
      <div className="text-[11px] text-neutral-600 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-800/40 rounded-lg px-3 py-2 border border-neutral-200/60 dark:border-neutral-800">
        {stats.calibrationAdvice}
      </div>

      {/* Expanded Details */}
      {expanded && (
        <div className="space-y-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          {/* Minute range & tournament breakdown */}
          {(stats.byMinuteRange.some((b) => b.total > 0) || stats.byTournament.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
                  Проход по минутам
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {stats.byMinuteRange.map((b) => (
                    <div
                      key={b.label}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/60 dark:border-neutral-700/50 font-mono text-[11px]"
                    >
                      <span className="text-neutral-500 dark:text-neutral-400">{b.label}</span>
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {b.total > 0 ? `${b.hitRate}% (${b.hits}/${b.total})` : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {stats.byTournament.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
                    Топ лиг по выборке
                  </div>
                  <div className="space-y-1">
                    {stats.byTournament.map((b) => (
                      <div
                        key={b.label}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/60 dark:border-neutral-700/50 text-[11px]"
                      >
                        <span className="truncate text-neutral-700 dark:text-neutral-200">{b.label}</span>
                        <span className="font-mono font-bold text-neutral-900 dark:text-white shrink-0">
                          {b.hitRate}% ({b.hits}/{b.total})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Recent signals log */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
              Последние сигналы ({Math.min(12, records.length)})
            </div>
            {records.length === 0 ? (
              <div className="text-xs text-neutral-500 dark:text-neutral-400 py-3 text-center">
                Пока нет зафиксированных сигналов. Они начнут добавляться автоматически при активных матчах в радаре.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto divide-y divide-neutral-200/70 dark:divide-neutral-800 rounded-lg border border-neutral-200/70 dark:border-neutral-800">
                {records.slice(0, 12).map((rec) => (
                  <div
                    key={rec.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-neutral-900"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-neutral-900 dark:text-white truncate">
                        {rec.homeTeam} — {rec.awayTeam}
                      </div>
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-mono truncate">
                        {rec.signalType === 'live_brewing' ? 'Гол 15′' : '1Т 0:0'} · {rec.minuteAtSignal}' ({rec.scoreHomeAtSignal}:{rec.scoreAwayAtSignal}) · {rec.confluenceCount}/4 · {rec.hasRealStats ? 'LIVE' : 'ОЦЕНКА'}
                        {rec.resolutionNote ? ` · ${rec.resolutionNote}` : ''}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {rec.status === 'hit' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                          <CheckCircle2 className="w-3 h-3" />
                          ЗАШЁЛ
                        </span>
                      ) : rec.status === 'miss' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold text-[10px]">
                          <XCircle className="w-3 h-3" />
                          МИМО
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-semibold text-[10px]">
                          <Clock className="w-3 h-3" />
                          {rec.status === 'expired' ? 'ИСТЁК' : 'В ИГРЕ'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

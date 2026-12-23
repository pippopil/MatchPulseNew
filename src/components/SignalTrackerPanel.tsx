import React, { useMemo, useState } from 'react';
import { SignalRecord } from '../types/football';
import {
  computeSignalBacktestStats,
  exportSignalLogToCSV,
  getSignalTypeLabel
} from '../services/signalTrackerService';
import {
  getLeagueLists,
  toggleManualBlacklist,
  toggleManualWhitelist,
  normalizeLeagueName
} from '../services/leagueBlacklistService';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  Download,
  Trash2,
  Target,
  ShieldCheck,
  Ban,
  Star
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
  const [leagueVersion, setLeagueVersion] = useState(0);

  const stats = useMemo(
    () => computeSignalBacktestStats(records),
    [records, leagueVersion]
  );
  const leagueLists = useMemo(() => getLeagueLists(), [leagueVersion, records]);

  const handleToggleBlacklist = (league: string) => {
    toggleManualBlacklist(league);
    setLeagueVersion((v) => v + 1);
  };

  const handleToggleWhitelist = (league: string) => {
    toggleManualWhitelist(league);
    setLeagueVersion((v) => v + 1);
  };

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

  const formatRoi = (roi?: number) => {
    if (roi === undefined) return '—';
    return `${roi >= 0 ? '+' : ''}${roi}%`;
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
            <div className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2 flex-wrap">
              <span>Журнал и ROI стратегий</span>
              {stats.resolved > 0 && (
                <>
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
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                      stats.roiPercent >= 0
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    ROI {formatRoi(stats.roiPercent)}
                  </span>
                </>
              )}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate font-mono">
              В игре: {stats.pending} · Закрыто: {stats.resolved}
              {stats.resolved > 0 ? ` · Ср. кэф: ${stats.avgOdd} · Профит: ${stats.profitUnits >= 0 ? '+' : ''}${stats.profitUnits} ед.` : ' · Только LIVE-стат'}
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

      {/* Strategy KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
        {[
          { bucket: stats.firstHalf00, accent: 'border-amber-200/70 dark:border-amber-800/50 bg-amber-50/40 dark:bg-amber-950/15' },
          { bucket: stats.secondHalfOver05, accent: 'border-emerald-200/70 dark:border-emerald-800/50 bg-emerald-50/40 dark:bg-emerald-950/15' },
          { bucket: stats.teamItb, accent: 'border-indigo-200/70 dark:border-indigo-800/50 bg-indigo-50/40 dark:bg-indigo-950/15' },
          { bucket: stats.liveBrewing, accent: 'border-rose-200/70 dark:border-rose-800/50 bg-rose-50/40 dark:bg-rose-950/15' },
          { bucket: stats.dryUnder, accent: 'border-sky-200/70 dark:border-sky-800/50 bg-sky-50/40 dark:bg-sky-950/15' }
        ].map(({ bucket, accent }) => (
          <div key={bucket.label} className={`p-2.5 rounded-lg border ${accent}`}>
            <div className="text-[10px] text-neutral-600 dark:text-neutral-400 truncate">
              {bucket.label}
            </div>
            <div className="mt-0.5 font-mono font-bold text-neutral-900 dark:text-white tabular-nums">
              {bucket.total > 0 ? `${bucket.hitRate}%` : '—'}
              <span className="ml-1 text-[10px] font-normal text-neutral-500">
                ({bucket.hits}/{bucket.total})
              </span>
            </div>
            {bucket.total > 0 && (
              <div
                className={`text-[10px] font-mono font-semibold mt-0.5 ${
                  (bucket.roiPercent ?? 0) >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                ROI {formatRoi(bucket.roiPercent)} · {bucket.avgOdd}
              </div>
            )}
          </div>
        ))}

        <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-300/70 dark:border-emerald-700/60">
          <div className="text-[10px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 shrink-0" />
            <span className="truncate">Строгий 3/4+</span>
          </div>
          <div className="mt-0.5 font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {stats.strictOnly.total > 0 ? `${stats.strictOnly.hitRate}%` : '—'}
            <span className="ml-1 text-[10px] font-normal opacity-80">
              ({stats.strictOnly.hits}/{stats.strictOnly.total})
            </span>
          </div>
          {stats.strictOnly.total > 0 && (
            <div className="text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
              ROI {formatRoi(stats.strictOnly.roiPercent)}
            </div>
          )}
        </div>
      </div>

      {/* Calibration Hint */}
      <div className="text-[11px] text-neutral-600 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-800/40 rounded-lg px-3 py-2 border border-neutral-200/60 dark:border-neutral-800">
        {stats.calibrationAdvice}
      </div>

      {/* Expanded Details */}
      {expanded && (
        <div className="space-y-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          {/* Minute range & league blacklist/whitelist breakdown */}
          {(stats.byMinuteRange.some((b) => b.total > 0) || stats.byTournament.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
                  Проход и ROI по минутам
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {stats.byMinuteRange.map((b) => (
                    <div
                      key={b.label}
                      className="flex flex-col px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/60 dark:border-neutral-700/50 font-mono text-[11px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-neutral-500 dark:text-neutral-400">{b.label}</span>
                        <span className="font-bold text-neutral-900 dark:text-white">
                          {b.total > 0 ? `${b.hitRate}%` : '—'}
                        </span>
                      </div>
                      {b.total > 0 && (
                        <div className="flex items-center justify-between text-[10px] mt-0.5">
                          <span className="text-neutral-500">{b.hits}/{b.total}</span>
                          <span className={(b.roiPercent ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                            {formatRoi(b.roiPercent)}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {stats.byTournament.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
                    Лиги (белый / чёрный список)
                  </div>
                  <div className="space-y-1 max-h-44 overflow-y-auto">
                    {stats.byTournament.map((b) => {
                      const norm = normalizeLeagueName(b.label);
                      const isBlack = stats.blacklistedLeagues.some((l) => normalizeLeagueName(l) === norm);
                      const isWhite = stats.whitelistedLeagues.some((l) => normalizeLeagueName(l) === norm);
                      const manualBlack = leagueLists.manualBlacklist.some((l) => normalizeLeagueName(l) === norm);
                      const manualWhite = leagueLists.manualWhitelist.some((l) => normalizeLeagueName(l) === norm);

                      return (
                        <div
                          key={b.label}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/60 dark:border-neutral-700/50 text-[11px]"
                        >
                          <span className="truncate text-neutral-700 dark:text-neutral-200">
                            {b.label}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono font-bold text-neutral-900 dark:text-white">
                              {b.hitRate}% ({b.hits}/{b.total})
                            </span>
                            <span
                              className={`font-mono text-[10px] font-semibold ${
                                (b.roiPercent ?? 0) >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {formatRoi(b.roiPercent)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleWhitelist(b.label)}
                              className={`p-1 rounded border transition-colors ${
                                isWhite || manualWhite
                                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'border-transparent text-neutral-400 hover:text-emerald-600'
                              }`}
                              title="Белый список лиг"
                            >
                              <Star className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBlacklist(b.label)}
                              className={`p-1 rounded border transition-colors ${
                                isBlack || manualBlack
                                  ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  : 'border-transparent text-neutral-400 hover:text-rose-600'
                              }`}
                              title="Чёрный список лиг (отключить сигналы и Telegram)"
                            >
                              <Ban className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Recent signals log */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
              Последние сигналы ({Math.min(15, records.length)})
            </div>
            {records.length === 0 ? (
              <div className="text-xs text-neutral-500 dark:text-neutral-400 py-3 text-center">
                Пока нет зафиксированных сигналов на реальных LIVE-статах. 1Т 0:0 начнёт записываться строго после 20-й минуты.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto divide-y divide-neutral-200/70 dark:divide-neutral-800 rounded-lg border border-neutral-200/70 dark:border-neutral-800">
                {records.slice(0, 15).map((rec) => (
                  <div
                    key={rec.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-neutral-900"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-neutral-900 dark:text-white truncate">
                        {rec.homeTeam} — {rec.awayTeam}
                        {rec.targetTeam ? ` (${rec.targetTeam})` : ''}
                      </div>
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-mono truncate">
                        {getSignalTypeLabel(rec.signalType)} · {rec.minuteAtSignal}' ({rec.scoreHomeAtSignal}:{rec.scoreAwayAtSignal})
                        {rec.estimatedOdd ? ` · кэф ~${rec.estimatedOdd}` : ''}
                        {' '}· {rec.confluenceCount}/4 · {rec.hasRealStats ? 'LIVE' : 'ОЦЕНКА'}
                        {rec.resolutionNote ? ` · ${rec.resolutionNote}` : ''}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5">
                      {rec.roiResult !== undefined && (
                        <span
                          className={`text-[10px] font-mono font-bold ${
                            rec.roiResult >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {rec.roiResult >= 0 ? `+${rec.roiResult}` : rec.roiResult}
                        </span>
                      )}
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

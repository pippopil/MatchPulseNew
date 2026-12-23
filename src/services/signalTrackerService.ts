import {
  MatchAnalysis,
  SignalRecord,
  SignalBacktestStats,
  SignalBucketStat,
  TrackedSignalType
} from '../types/football';
import { evaluateLiveGoalSignal } from './liveGoalSignalService';
import { updateAutoLeagueLists, getLeagueLists } from './leagueBlacklistService';

const STORAGE_KEY = 'matchpulse_signal_tracker_v1';
const MAX_RECORDS = 500;
const EXPIRE_AFTER_MS = 4 * 60 * 60 * 1000;
const BREWING_WINDOW_MINUTES = 16;
const DRY_UNDER_WINDOW_MINUTES = 22;

export function getTrackedSignals(): SignalRecord[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTrackedSignals(records: SignalRecord[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records.slice(0, MAX_RECORDS)));
    }
  } catch {
    // ignore storage errors
  }
}

export function clearTrackedSignals(): SignalRecord[] {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  return [];
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Estimates realistic live entry decimal odds by strategy & minute
 * when bookmaker live sub-market quotes are not available in feed.
 */
function estimateEntryOdd(signalType: TrackedSignalType, minute: number, over25Odd?: number): number {
  const tempoAdj = over25Odd ? clamp((over25Odd - 1.75) * 0.25, -0.15, 0.25) : 0;
  let base = 1.9;
  if (signalType === 'first_half_0_0') {
    // 20' -> ~1.72, 30' -> ~2.18, 36' -> ~2.58 (why waiting for 20'+ matters!)
    base = 1.72 + Math.max(0, minute - 20) * 0.052;
    return Number(clamp(base + tempoAdj, 1.55, 2.95).toFixed(2));
  }
  if (signalType === 'second_half_over05') {
    // 55' -> ~1.38, 68' -> ~1.70, 78' -> ~2.08
    base = 1.38 + Math.max(0, minute - 55) * 0.03;
    return Number(clamp(base + tempoAdj, 1.30, 2.45).toFixed(2));
  }
  if (signalType === 'team_itb') {
    base = 1.55 + Math.max(0, minute - 25) * 0.014;
    return Number(clamp(base + tempoAdj, 1.45, 2.55).toFixed(2));
  }
  if (signalType === 'dry_under') {
    base = 1.72 + Math.max(0, 55 - minute) * 0.008;
    return Number(clamp(base, 1.52, 2.15).toFixed(2));
  }
  // live_brewing (goal within ~15 min)
  base = 2.15 + (minute >= 70 ? 0.18 : 0);
  return Number(clamp(base + tempoAdj, 1.85, 2.85).toFixed(2));
}

function parseHalfTimeGoals(htScore?: string): number | null {
  if (!htScore || !htScore.includes(':')) return null;
  const parts = htScore.split(':').map((p) => Number.parseInt(p.trim(), 10));
  if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return null;
  }
  return parts[0] + parts[1];
}

function isPastFirstHalf(match: MatchAnalysis): boolean {
  if (match.status === 'finished') return true;
  const period = (match.livePeriod || '').toLowerCase();
  if (
    period.includes('перерыв') ||
    period === 'ht' ||
    period.includes('2-й') ||
    period.includes('2 тайм') ||
    period.includes('заверш')
  ) {
    return true;
  }
  return (match.liveMinute ?? 0) >= 46;
}

function resolveRoi(status: 'hit' | 'miss', odd: number): number {
  return status === 'hit' ? Number((odd - 1).toFixed(2)) : -1;
}

/**
 * Syncs newly triggered real-stats live signals into the persistent journal
 * AND automatically settles pending signals with estimated ROI units.
 */
export function syncSignalsWithMatches(matches: MatchAnalysis[]): SignalRecord[] {
  const existing = getTrackedSignals();
  const byId = new Map<string, SignalRecord>();
  const matchMap = new Map<string, MatchAnalysis>();
  for (const m of matches) matchMap.set(m.id, m);

  let changed = false;
  const now = Date.now();

  const updated = existing.map((rec) => {
    byId.set(`${rec.matchId}::${rec.signalType}`, rec);
    if (rec.status !== 'pending') return rec;

    const match = matchMap.get(rec.matchId);
    if (!match) {
      if (now - rec.triggeredAt > EXPIRE_AFTER_MS) {
        changed = true;
        return {
          ...rec,
          status: 'expired' as const,
          resolvedAt: now,
          resolutionNote: 'Матч пропал из фида'
        };
      }
      return rec;
    }

    const totalAtSignal = rec.scoreHomeAtSignal + rec.scoreAwayAtSignal;
    const scoreH = match.homeScore ?? rec.scoreHomeAtSignal;
    const scoreA = match.awayScore ?? rec.scoreAwayAtSignal;
    const totalNow = scoreH + scoreA;
    const minNow = match.status === 'finished' ? 90 : (match.liveMinute ?? rec.minuteAtSignal);
    const entryOdd = rec.estimatedOdd ?? estimateEntryOdd(rec.signalType, rec.minuteAtSignal, rec.over25Odd);

    if (rec.signalType === 'live_brewing') {
      const elapsed = minNow - rec.minuteAtSignal;
      if (totalNow > totalAtSignal && elapsed <= BREWING_WINDOW_MINUTES) {
        changed = true;
        return {
          ...rec,
          status: 'hit' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('hit', entryOdd),
          resolvedAt: now,
          resolvedMinute: minNow,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote: `Гол на +${Math.max(1, elapsed)}' (${scoreH}:${scoreA})`
        };
      }
      if (elapsed >= BREWING_WINDOW_MINUTES || match.status === 'finished') {
        changed = true;
        return {
          ...rec,
          status: 'miss' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('miss', entryOdd),
          resolvedAt: now,
          resolvedMinute: minNow,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote:
            match.status === 'finished'
              ? `Завершён без гола (${scoreH}:${scoreA})`
              : `Без гола за ${BREWING_WINDOW_MINUTES} мин`
        };
      }
    } else if (rec.signalType === 'first_half_0_0') {
      const htGoals = parseHalfTimeGoals(match.halfTimeScore);
      const pastHT = isPastFirstHalf(match);

      if (htGoals !== null && htGoals > 0) {
        changed = true;
        return {
          ...rec,
          status: 'hit' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('hit', entryOdd),
          resolvedAt: now,
          resolvedMinute: Math.min(45, minNow),
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote: `Гол в 1Т (HT ${match.halfTimeScore})`
        };
      }
      if (!pastHT && totalNow > 0) {
        changed = true;
        return {
          ...rec,
          status: 'hit' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('hit', entryOdd),
          resolvedAt: now,
          resolvedMinute: minNow,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote: `Гол в 1Т на ${minNow}' (${scoreH}:${scoreA})`
        };
      }
      if (pastHT) {
        if (htGoals === 0 || totalNow === 0) {
          changed = true;
          return {
            ...rec,
            status: 'miss' as const,
            estimatedOdd: entryOdd,
            roiResult: resolveRoi('miss', entryOdd),
            resolvedAt: now,
            resolvedMinute: 45,
            resolvedScoreHome: scoreH,
            resolvedScoreAway: scoreA,
            resolutionNote: `1Т завершён 0:0`
          };
        }
        if (match.status === 'finished') {
          changed = true;
          return {
            ...rec,
            status: 'expired' as const,
            resolvedAt: now,
            resolvedMinute: 90,
            resolvedScoreHome: scoreH,
            resolvedScoreAway: scoreA,
            resolutionNote: 'Нет точного счёта HT'
          };
        }
      }
    } else if (rec.signalType === 'second_half_over05') {
      if (totalNow > totalAtSignal) {
        changed = true;
        return {
          ...rec,
          status: 'hit' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('hit', entryOdd),
          resolvedAt: now,
          resolvedMinute: minNow,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote: `Гол на ${minNow}' (${scoreH}:${scoreA})`
        };
      }
      if (match.status === 'finished') {
        changed = true;
        return {
          ...rec,
          status: 'miss' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('miss', entryOdd),
          resolvedAt: now,
          resolvedMinute: 90,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote: `Без гола до FT (${scoreH}:${scoreA})`
        };
      }
    } else if (rec.signalType === 'team_itb') {
      const targetHome = rec.targetSide === 'home';
      const scored = targetHome ? scoreH > rec.scoreHomeAtSignal : scoreA > rec.scoreAwayAtSignal;
      if (scored) {
        changed = true;
        return {
          ...rec,
          status: 'hit' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('hit', entryOdd),
          resolvedAt: now,
          resolvedMinute: minNow,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote: `Гол ${rec.targetTeam || 'команды'} на ${minNow}' (${scoreH}:${scoreA})`
        };
      }
      if (match.status === 'finished') {
        changed = true;
        return {
          ...rec,
          status: 'miss' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('miss', entryOdd),
          resolvedAt: now,
          resolvedMinute: 90,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote: `${rec.targetTeam || 'Команда'} не забила до FT`
        };
      }
    } else if (rec.signalType === 'dry_under') {
      const elapsed = minNow - rec.minuteAtSignal;
      if (totalNow > totalAtSignal && elapsed <= DRY_UNDER_WINDOW_MINUTES) {
        changed = true;
        return {
          ...rec,
          status: 'miss' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('miss', entryOdd),
          resolvedAt: now,
          resolvedMinute: minNow,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote: `Пропущен гол на ${minNow}' (${scoreH}:${scoreA})`
        };
      }
      if (elapsed >= DRY_UNDER_WINDOW_MINUTES || match.status === 'finished') {
        changed = true;
        return {
          ...rec,
          status: 'hit' as const,
          estimatedOdd: entryOdd,
          roiResult: resolveRoi('hit', entryOdd),
          resolvedAt: now,
          resolvedMinute: minNow,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote:
            match.status === 'finished'
              ? `Сухо до FT (${scoreH}:${scoreA})`
              : `0 голов за ${DRY_UNDER_WINDOW_MINUTES} мин`
        };
      }
    }

    return rec;
  });

  // Register newly triggered REAL-STATS live signals only (hard gate!)
  const newRecords: SignalRecord[] = [];
  for (const m of matches) {
    if (m.status !== 'live') continue;
    const sig = evaluateLiveGoalSignal(m);
    if (!sig.hasRealStats) continue;

    const addIfMissing = (
      signalType: TrackedSignalType,
      prob: number,
      extra?: { targetSide?: 'home' | 'away'; targetTeam?: string }
    ) => {
      const key = `${m.id}::${signalType}`;
      if (byId.has(key)) return;
      const estimatedOdd = estimateEntryOdd(signalType, sig.liveMinute, m.odds?.totalOver25);
      const rec: SignalRecord = {
        id: `${m.id}_${signalType}_${now}`,
        matchId: m.id,
        tournament: m.tournament,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        signalType,
        targetSide: extra?.targetSide,
        targetTeam: extra?.targetTeam,
        triggeredAt: now,
        minuteAtSignal: sig.liveMinute,
        scoreHomeAtSignal: m.homeScore ?? 0,
        scoreAwayAtSignal: m.awayScore ?? 0,
        probabilityAtSignal: prob,
        brewingScore: sig.brewingScore,
        confluenceCount: sig.confluenceCount,
        hasRealStats: sig.hasRealStats,
        strictModePassed: sig.strictModePassed,
        over25Odd: m.odds?.totalOver25,
        estimatedOdd,
        status: 'pending'
      };
      byId.set(key, rec);
      newRecords.push(rec);
      changed = true;
    };

    if (sig.isGoalBrewing && !sig.blockedByStopFactor) {
      addIfMissing('live_brewing', sig.next15MinGoalProb);
    }
    if (sig.isFirstHalf00GoalLikely) {
      addIfMissing('first_half_0_0', sig.firstHalf00RemainingProb);
    }
    if (sig.isSecondHalfOver05) {
      addIfMissing('second_half_over05', sig.secondHalfOver05Prob);
    }
    if (sig.isTeamItb && sig.teamItbSide) {
      addIfMissing('team_itb', sig.teamItbProb, {
        targetSide: sig.teamItbSide,
        targetTeam: sig.teamItbTeam
      });
    }
    if (sig.isDryUnder) {
      addIfMissing('dry_under', sig.dryUnderProb);
    }
  }

  const merged = [...newRecords, ...updated].slice(0, MAX_RECORDS);
  if (changed) {
    saveTrackedSignals(merged);
  }
  return merged;
}

function buildBucket(label: string, records: SignalRecord[]): SignalBucketStat {
  const settled = records.filter((r) => r.status === 'hit' || r.status === 'miss');
  const hits = settled.filter((r) => r.status === 'hit').length;
  const misses = settled.filter((r) => r.status === 'miss').length;
  const total = hits + misses;

  let oddSum = 0;
  let profit = 0;
  for (const r of settled) {
    const odd = r.estimatedOdd ?? estimateEntryOdd(r.signalType, r.minuteAtSignal, r.over25Odd);
    oddSum += odd;
    profit += r.roiResult !== undefined ? r.roiResult : resolveRoi(r.status as 'hit' | 'miss', odd);
  }

  const avgOdd = total > 0 ? Number((oddSum / total).toFixed(2)) : 0;
  const profitUnits = Number(profit.toFixed(2));
  const roiPercent = total > 0 ? Number(((profit / total) * 100).toFixed(1)) : 0;

  return {
    label,
    total,
    hits,
    misses,
    hitRate: total > 0 ? Math.round((hits / total) * 100) : 0,
    avgOdd,
    roiPercent,
    profitUnits
  };
}

export function computeSignalBacktestStats(records: SignalRecord[]): SignalBacktestStats {
  const pending = records.filter((r) => r.status === 'pending').length;
  const expired = records.filter((r) => r.status === 'expired').length;
  const overall = buildBucket('Все', records);

  const liveBrewing = buildBucket(
    'Гол 15′',
    records.filter((r) => r.signalType === 'live_brewing')
  );
  const firstHalf00 = buildBucket(
    '1Т 0:0 (20′+)',
    records.filter((r) => r.signalType === 'first_half_0_0')
  );
  const secondHalfOver05 = buildBucket(
    'ТБ +0.5 (55–78′)',
    records.filter((r) => r.signalType === 'second_half_over05')
  );
  const teamItb = buildBucket(
    'ИТБ команды',
    records.filter((r) => r.signalType === 'team_itb')
  );
  const dryUnder = buildBucket(
    'ТМ / Сухой',
    records.filter((r) => r.signalType === 'dry_under')
  );
  const strictOnly = buildBucket(
    'Строгий режим (3/4+)',
    records.filter((r) => r.strictModePassed)
  );
  const realStatsOnly = buildBucket(
    'Реальные статы',
    records.filter((r) => r.hasRealStats)
  );
  const estimatedOnly = buildBucket(
    'Оценка (архив)',
    records.filter((r) => !r.hasRealStats)
  );

  // Breakdown by tournament (all with resolved count, sorted by volume)
  const tourMap = new Map<string, SignalRecord[]>();
  for (const r of records) {
    if (r.status !== 'hit' && r.status !== 'miss') continue;
    const arr = tourMap.get(r.tournament) || [];
    arr.push(r);
    tourMap.set(r.tournament, arr);
  }
  const allLeagueBuckets = Array.from(tourMap.entries())
    .map(([tour, list]) => buildBucket(tour, list))
    .sort((a, b) => b.total - a.total || (b.roiPercent ?? 0) - (a.roiPercent ?? 0));

  const autoBlacklist = allLeagueBuckets
    .filter((b) => b.total >= 5 && (b.hitRate < 42 || (b.roiPercent ?? 0) < -15))
    .map((b) => b.label);
  const autoWhitelist = allLeagueBuckets
    .filter((b) => b.total >= 5 && (b.hitRate >= 62 || (b.roiPercent ?? 0) >= 10))
    .map((b) => b.label);

  // Keep persisted auto lists synced for live signal filtering & Telegram
  updateAutoLeagueLists(autoBlacklist, autoWhitelist);
  const leagueLists = getLeagueLists();

  const byTournament = allLeagueBuckets.slice(0, 8);

  const ranges: Array<{ label: string; min: number; max: number }> = [
    { label: "20–38'", min: 20, max: 38 },
    { label: "39–54'", min: 39, max: 54 },
    { label: "55–78'", min: 55, max: 78 },
    { label: "79–90'", min: 79, max: 95 }
  ];
  const byMinuteRange = ranges.map((rg) =>
    buildBucket(
      rg.label,
      records.filter((r) => r.minuteAtSignal >= rg.min && r.minuteAtSignal <= rg.max)
    )
  );

  // ROI-aware calibration advice
  let calibrationAdvice =
    'Включён жёсткий отбор: в журнал пишутся только сигналы на реальных LIVE-статах (1Т 0:0 строго с 20′). После 5+ закрытых событий появится расчёт ROI и совет по лигам.';
  if (overall.total >= 5) {
    const roiStr = `${(overall.roiPercent ?? 0) >= 0 ? '+' : ''}${overall.roiPercent ?? 0}%`;
    if (autoBlacklist.length > 0) {
      calibrationAdvice = `Авто-фильтр исключил убыточные лиги (${autoBlacklist.slice(0, 2).join(', ')}). Текущий ROI: ${roiStr} при ср. кэфе ${overall.avgOdd}.`;
    } else if (strictOnly.total >= 3 && (strictOnly.roiPercent ?? -999) > (overall.roiPercent ?? -999) + 4) {
      calibrationAdvice = `Строгий режим (3/4+) даёт ROI ${strictOnly.roiPercent}% (${strictOnly.hitRate}%) против ${roiStr} в среднем — держите фокус на нём.`;
    } else if ((overall.roiPercent ?? 0) >= 5) {
      calibrationAdvice = `Плюсовая дистанция: ROI ${roiStr} (${overall.hits}/${overall.total}, ср. кэф ${overall.avgOdd}). Профит: +${overall.profitUnits} ед.`;
    } else if ((overall.roiPercent ?? 0) < -5) {
      calibrationAdvice = `Просадка ROI ${roiStr} (${overall.hitRate}%, ср. кэф ${overall.avgOdd}). Сфокусируйтесь на 1Т 0:0 (20′+), ТБ +0.5 (55–78′) и исключите слабые лиги.`;
    } else {
      calibrationAdvice = `Около нуля: ROI ${roiStr} (${overall.hits}/${overall.total}, ср. кэф ${overall.avgOdd}). Отключайте проседающие лиги в списке ниже.`;
    }
  }

  return {
    totalRecorded: records.length,
    pending,
    resolved: overall.total,
    hits: overall.hits,
    misses: overall.misses,
    expired,
    hitRate: overall.hitRate,
    avgOdd: overall.avgOdd ?? 0,
    roiPercent: overall.roiPercent ?? 0,
    profitUnits: overall.profitUnits ?? 0,
    liveBrewing,
    firstHalf00,
    secondHalfOver05,
    teamItb,
    dryUnder,
    strictOnly,
    realStatsOnly,
    estimatedOnly,
    byTournament,
    byMinuteRange,
    blacklistedLeagues: Array.from(new Set([...leagueLists.manualBlacklist, ...autoBlacklist])),
    whitelistedLeagues: Array.from(new Set([...leagueLists.manualWhitelist, ...autoWhitelist])),
    calibrationAdvice
  };
}

export function getSignalTypeLabel(type: TrackedSignalType): string {
  switch (type) {
    case 'live_brewing':
      return "Гол 15'";
    case 'first_half_0_0':
      return "1Т 0:0 (20'+)";
    case 'second_half_over05':
      return "ТБ +0.5 (55–78')";
    case 'team_itb':
      return 'ИТБ команды';
    case 'dry_under':
      return 'ТМ / Сухой';
  }
}

export function exportSignalLogToCSV(records: SignalRecord[]): string {
  const header = [
    'Время',
    'Стратегия',
    'Турнир',
    'Матч',
    'Цель',
    'Минута',
    'Счёт',
    'Шанс %',
    'Оцен. кэф',
    'ROI (ед.)',
    'Конфлюенция',
    'Строгий',
    'Реальные статы',
    'ТБ 2.5',
    'Итог',
    'Комментарий'
  ];
  const rows = records.map((r) => [
    new Date(r.triggeredAt).toLocaleString('ru-RU'),
    getSignalTypeLabel(r.signalType),
    `"${r.tournament.replace(/"/g, '""')}"`,
    `"${r.homeTeam} — ${r.awayTeam}"`,
    r.targetTeam ? `"${r.targetTeam.replace(/"/g, '""')}"` : '',
    `${r.minuteAtSignal}'`,
    `${r.scoreHomeAtSignal}:${r.scoreAwayAtSignal}`,
    r.probabilityAtSignal,
    r.estimatedOdd ?? '',
    r.roiResult !== undefined ? r.roiResult : '',
    `${r.confluenceCount}/4`,
    r.strictModePassed ? 'Да' : 'Нет',
    r.hasRealStats ? 'Да' : 'Нет',
    r.over25Odd ?? '',
    r.status === 'hit' ? 'ЗАШЁЛ' : r.status === 'miss' ? 'МИМО' : r.status === 'expired' ? 'ИСТЁК' : 'В ИГРЕ',
    `"${(r.resolutionNote || '').replace(/"/g, '""')}"`
  ]);
  return [header.join(';'), ...rows.map((row) => row.join(';'))].join('\n');
}

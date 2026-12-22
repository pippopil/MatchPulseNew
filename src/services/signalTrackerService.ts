import {
  MatchAnalysis,
  SignalRecord,
  SignalBacktestStats,
  SignalBucketStat,
  TrackedSignalType
} from '../types/football';
import { evaluateLiveGoalSignal } from './liveGoalSignalService';

const STORAGE_KEY = 'matchpulse_signal_tracker_v1';
const MAX_RECORDS = 400;
const EXPIRE_AFTER_MS = 4 * 60 * 60 * 1000;
const BREWING_WINDOW_MINUTES = 16;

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

/**
 * Syncs newly triggered live signals into the persistent journal AND automatically
 * resolves pending signals based on subsequent scores/minutes.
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

    if (rec.signalType === 'live_brewing') {
      const elapsed = minNow - rec.minuteAtSignal;
      if (totalNow > totalAtSignal && elapsed <= BREWING_WINDOW_MINUTES) {
        changed = true;
        return {
          ...rec,
          status: 'hit' as const,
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
          resolvedAt: now,
          resolvedMinute: minNow,
          resolvedScoreHome: scoreH,
          resolvedScoreAway: scoreA,
          resolutionNote:
            match.status === 'finished'
              ? `Матч завершён без гола (${scoreH}:${scoreA})`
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
            resolvedAt: now,
            resolvedMinute: 45,
            resolvedScoreHome: scoreH,
            resolvedScoreAway: scoreA,
            resolutionNote: `1Т завершён 0:0`
          };
        }
        // Passed HT and total > 0 without explicit HT string — mark expired rather than guessing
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
    }

    return rec;
  });

  // Register newly triggered live signals (deduplicated per match + type)
  const newRecords: SignalRecord[] = [];
  for (const m of matches) {
    if (m.status !== 'live') continue;
    const sig = evaluateLiveGoalSignal(m);

    const addIfMissing = (signalType: TrackedSignalType, prob: number) => {
      const key = `${m.id}::${signalType}`;
      if (byId.has(key)) return;
      const rec: SignalRecord = {
        id: `${m.id}_${signalType}_${now}`,
        matchId: m.id,
        tournament: m.tournament,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        signalType,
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
  }

  const merged = [...newRecords, ...updated].slice(0, MAX_RECORDS);
  if (changed) {
    saveTrackedSignals(merged);
  }
  return merged;
}

function buildBucket(label: string, records: SignalRecord[]): SignalBucketStat {
  const hits = records.filter((r) => r.status === 'hit').length;
  const misses = records.filter((r) => r.status === 'miss').length;
  const resolved = hits + misses;
  return {
    label,
    total: resolved,
    hits,
    misses,
    hitRate: resolved > 0 ? Math.round((hits / resolved) * 100) : 0
  };
}

export function computeSignalBacktestStats(records: SignalRecord[]): SignalBacktestStats {
  const pending = records.filter((r) => r.status === 'pending').length;
  const hits = records.filter((r) => r.status === 'hit').length;
  const misses = records.filter((r) => r.status === 'miss').length;
  const expired = records.filter((r) => r.status === 'expired').length;
  const resolved = hits + misses;
  const hitRate = resolved > 0 ? Math.round((hits / resolved) * 100) : 0;

  const liveBrewing = buildBucket(
    'Назревает гол (15′)',
    records.filter((r) => r.signalType === 'live_brewing')
  );
  const firstHalf00 = buildBucket(
    '1-й тайм 0:0',
    records.filter((r) => r.signalType === 'first_half_0_0')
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
    'Оценка (без стат)',
    records.filter((r) => !r.hasRealStats)
  );

  // Breakdown by tournament (top 5 by resolved count)
  const tourMap = new Map<string, SignalRecord[]>();
  for (const r of records) {
    if (r.status !== 'hit' && r.status !== 'miss') continue;
    const arr = tourMap.get(r.tournament) || [];
    arr.push(r);
    tourMap.set(r.tournament, arr);
  }
  const byTournament = Array.from(tourMap.entries())
    .map(([tour, list]) => buildBucket(tour, list))
    .sort((a, b) => b.total - a.total || b.hitRate - a.hitRate)
    .slice(0, 5);

  // Breakdown by minute range
  const ranges: Array<{ label: string; min: number; max: number }> = [
    { label: "1–30'", min: 1, max: 30 },
    { label: "31–45'", min: 31, max: 45 },
    { label: "46–70'", min: 46, max: 70 },
    { label: "71–90'", min: 71, max: 95 }
  ];
  const byMinuteRange = ranges.map((rg) =>
    buildBucket(
      rg.label,
      records.filter((r) => r.minuteAtSignal >= rg.min && r.minuteAtSignal <= rg.max)
    )
  );

  // Automatic calibration advice
  let calibrationAdvice =
    'Идёт сбор статистики: оставьте мониторинг включённым, после 5+ закрытых сигналов появится рекомендация по калибровке порогов.';
  if (resolved >= 5) {
    if (strictOnly.total >= 3 && strictOnly.hitRate >= hitRate + 6) {
      calibrationAdvice = `Строгий режим (3/4+) даёт ${strictOnly.hitRate}% против ${hitRate}% в среднем — рекомендуем включить его в радаре и Telegram.`;
    } else if (realStatsOnly.total >= 3 && estimatedOnly.total >= 2 && realStatsOnly.hitRate > estimatedOnly.hitRate) {
      calibrationAdvice = `Сигналы на реальной статистике проходят лучше (${realStatsOnly.hitRate}% vs ${estimatedOnly.hitRate}%) — лучше фильтровать только LIVE-стат.`;
    } else if (hitRate < 50) {
      calibrationAdvice = `Текущий проход ${hitRate}% ниже целевого. Используйте строгий фильтр 3/4+, отключайте матчи с застоем и исключайте слабые лиги.`;
    } else if (hitRate >= 65) {
      calibrationAdvice = `Отличный темп: общий проход ${hitRate}% (${hits}/${resolved}). Текущие пороги конфлюенции работают эффективно.`;
    } else {
      calibrationAdvice = `Рабочий проход ${hitRate}% (${hits}/${resolved}). Сравнивайте вкладки лиг и диапазоны минут, чтобы отсечь проседающие сегменты.`;
    }
  }

  return {
    totalRecorded: records.length,
    pending,
    resolved,
    hits,
    misses,
    expired,
    hitRate,
    liveBrewing,
    firstHalf00,
    strictOnly,
    realStatsOnly,
    estimatedOnly,
    byTournament,
    byMinuteRange,
    calibrationAdvice
  };
}

export function exportSignalLogToCSV(records: SignalRecord[]): string {
  const header = [
    'Время',
    'Тип',
    'Турнир',
    'Матч',
    'Минута',
    'Счёт',
    'Шанс %',
    'Конфлюенция',
    'Строгий',
    'Реальные статы',
    'ТБ 2.5',
    'Итог',
    'Комментарий'
  ];
  const rows = records.map((r) => [
    new Date(r.triggeredAt).toLocaleString('ru-RU'),
    r.signalType === 'live_brewing' ? 'Назревает гол' : '1Т 0:0',
    `"${r.tournament.replace(/"/g, '""')}"`,
    `"${r.homeTeam} — ${r.awayTeam}"`,
    `${r.minuteAtSignal}'`,
    `${r.scoreHomeAtSignal}:${r.scoreAwayAtSignal}`,
    r.probabilityAtSignal,
    `${r.confluenceCount}/4`,
    r.strictModePassed ? 'Да' : 'Нет',
    r.hasRealStats ? 'Да' : 'Нет',
    r.over25Odd ?? '',
    r.status === 'hit' ? 'ЗАШЁЛ' : r.status === 'miss' ? 'МИМО' : r.status === 'expired' ? 'ИСТЁК' : 'В ИГРЕ',
    `"${(r.resolutionNote || '').replace(/"/g, '""')}"`
  ]);
  return [header.join(';'), ...rows.map((row) => row.join(';'))].join('\n');
}

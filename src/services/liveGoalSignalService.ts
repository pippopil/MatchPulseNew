import { MatchAnalysis } from '../types/football';
import { buildLiveXGAnalysis } from './liveXgService';
import { analyzeFirstHalfGoalProbability } from './firstHalfAnalysisService';
import {
  recordLiveStatsSnapshot,
  getRollingWindowDelta,
  RollingWindowDelta
} from './rollingStatsTracker';

export type LiveBrewingSeverity = 'none' | 'high' | 'critical';

export interface ConfluenceFactor {
  id: string;
  label: string;
  met: boolean;
  detail: string;
}

export interface LiveGoalSignal {
  matchId: string;
  isLive: boolean;
  liveMinute: number;
  // Signal 1: Goal brewing right now based on live stats
  isGoalBrewing: boolean;
  brewingSeverity: LiveBrewingSeverity;
  brewingScore: number; // 0..100 composite live pressure/xG/tempo score
  next15MinGoalProb: number; // % probability of a goal in the upcoming ~15 min
  attackingTeam: string;
  brewingReason: string;
  // Signal 2: 1st Half active & 0:0 & high 1st-half goal probability
  isFirstHalfActive00: boolean; // True whenever 1st half is live and score is 0:0
  isFirstHalf00GoalLikely: boolean; // Highlight trigger
  firstHalf00RemainingProb: number; // % chance of goal before HT
  firstHalfBaseProb: number; // Pre-match 1st half goal %
  remainingMinutesHT: number;
  firstHalf00Reason: string;
  // Live telemetry snapshot
  liveTotalXg: number;
  liveActualGoals: number;
  xgDeficit: number; // max(0, liveTotalXg - liveActualGoals)
  shotsTotal: number;
  shotsOnTarget: number;
  bigChancesMissed: number;
  peakPressureIndex: number;
  activeIntervalLabel: string;
  isActiveIntervalPeak: boolean;
  // Accuracy & data-quality layer
  hasRealStats: boolean;
  dataQuality: 'real' | 'partial' | 'estimated';
  rollingWindow: RollingWindowDelta;
  stopFactors: string[];
  blockedByStopFactor: boolean;
  confluenceFactors: ConfluenceFactor[];
  confluenceCount: number; // 0..4
  strictModePassed: boolean;
  // Combined helpers
  hasAnySignal: boolean;
  priorityScore: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getIntervalIdForMinute(
  minute: number
): '1-15' | '16-30' | '31-45' | '46-60' | '61-75' | '76-90' {
  if (minute <= 15) return '1-15';
  if (minute <= 30) return '16-30';
  if (minute <= 45) return '31-45';
  if (minute <= 60) return '46-60';
  if (minute <= 75) return '61-75';
  return '76-90';
}

function isFirstHalfInProgress(match: MatchAnalysis, liveMinute: number): boolean {
  if (match.status !== 'live') return false;
  const period = (match.livePeriod || '').toLowerCase();
  if (
    period.includes('перерыв') ||
    period.includes('ht') ||
    period.includes('2-й') ||
    period.includes('2 тайм') ||
    period.includes('заверш')
  ) {
    return false;
  }
  return liveMinute >= 1 && liveMinute <= 45;
}

const EMPTY_ROLLING: RollingWindowDelta = {
  hasHistory: false,
  windowMinutes: 0,
  deltaShots: 0,
  deltaShotsOnTarget: 0,
  deltaCorners: 0,
  deltaDangerousAttacks: 0,
  deltaXg: 0,
  isStalled: false,
  isAccelerating: false,
  summary: ''
};

export function evaluateLiveGoalSignal(match: MatchAnalysis): LiveGoalSignal {
  const isLive = match.status === 'live';
  const liveMinute = isLive ? clamp(match.liveMinute ?? 1, 1, 95) : 0;

  if (!isLive) {
    return {
      matchId: match.id,
      isLive: false,
      liveMinute: 0,
      isGoalBrewing: false,
      brewingSeverity: 'none',
      brewingScore: 0,
      next15MinGoalProb: 0,
      attackingTeam: '',
      brewingReason: '',
      isFirstHalfActive00: false,
      isFirstHalf00GoalLikely: false,
      firstHalf00RemainingProb: 0,
      firstHalfBaseProb: match.metrics?.firstHalfGoalProb ?? 0,
      remainingMinutesHT: 0,
      firstHalf00Reason: '',
      liveTotalXg: 0,
      liveActualGoals: (match.homeScore ?? 0) + (match.awayScore ?? 0),
      xgDeficit: 0,
      shotsTotal: 0,
      shotsOnTarget: 0,
      bigChancesMissed: 0,
      peakPressureIndex: 0,
      activeIntervalLabel: '',
      isActiveIntervalPeak: false,
      hasRealStats: false,
      dataQuality: 'estimated',
      rollingWindow: EMPTY_ROLLING,
      stopFactors: [],
      blockedByStopFactor: false,
      confluenceFactors: [],
      confluenceCount: 0,
      strictModePassed: false,
      hasAnySignal: false,
      priorityScore: 0
    };
  }

  const liveXg = buildLiveXGAnalysis(match);
  const firstHalf = analyzeFirstHalfGoalProbability(match);

  const homeScore = match.homeScore ?? 0;
  const awayScore = match.awayScore ?? 0;
  const totalGoals = homeScore + awayScore;
  const scoreDiff = Math.abs(homeScore - awayScore);

  const ls = match.liveStats;
  const hasRealStats = Boolean(ls?.isReal);
  const dataQuality: 'real' | 'partial' | 'estimated' = liveXg.dataQuality || (hasRealStats ? 'partial' : 'estimated');

  const liveTotalXg = liveXg.totalExpectedGoals;
  const xgDeficit = Number(Math.max(0, liveTotalXg - totalGoals).toFixed(2));
  const shotsTotal = liveXg.home.shotsTotal + liveXg.away.shotsTotal;
  const shotsOnTarget = liveXg.home.shotsOnTarget + liveXg.away.shotsOnTarget;
  const bigChancesMissed = liveXg.home.bigChancesMissed + liveXg.away.bigChancesMissed;
  const cornersTotal = (ls?.homeCorners ?? 0) + (ls?.awayCorners ?? 0);
  const dangerousTotal =
    (ls?.homeDangerousAttacks ?? match.pressureData?.homeDangerousAttacks ?? 0) +
    (ls?.awayDangerousAttacks ?? match.pressureData?.awayDangerousAttacks ?? 0);

  // Record snapshot & compute rolling 10–15 min momentum delta
  const snapInput = {
    shots: shotsTotal,
    shotsOnTarget,
    corners: cornersTotal,
    dangerousAttacks: dangerousTotal,
    xg: liveTotalXg,
    isReal: hasRealStats
  };
  recordLiveStatsSnapshot(match, snapInput);
  const rollingWindow = getRollingWindowDelta(match.id, liveMinute, snapInput);

  // Red cards from liveStats or liveEvents
  const homeRed = Math.max(
    ls?.homeRedCards ?? 0,
    (match.liveEvents || []).filter((e) => e.type === 'red_card' && e.team === 'home').length
  );
  const awayRed = Math.max(
    ls?.awayRedCards ?? 0,
    (match.liveEvents || []).filter((e) => e.type === 'red_card' && e.team === 'away').length
  );

  // Live pressure from pressureData if available, otherwise derived from live shots/xG pace
  const shotsPer15 = (shotsTotal / Math.max(8, liveMinute)) * 15;
  const xgPer30 = (liveTotalXg / Math.max(10, liveMinute)) * 30;
  const derivedHomePressure = clamp(
    Math.round(
      40 +
        (liveXg.home.expectedGoals / Math.max(12, liveMinute)) * 520 +
        liveXg.home.shotsOnTarget * 4.5 +
        liveXg.home.bigChancesMissed * 6.5
    ),
    26,
    94
  );
  const derivedAwayPressure = clamp(
    Math.round(
      38 +
        (liveXg.away.expectedGoals / Math.max(12, liveMinute)) * 520 +
        liveXg.away.shotsOnTarget * 4.5 +
        liveXg.away.bigChancesMissed * 6.5
    ),
    24,
    92
  );

  const homePressure = match.pressureData?.homePressureIndex ?? derivedHomePressure;
  const awayPressure = match.pressureData?.awayPressureIndex ?? derivedAwayPressure;
  const peakPressureIndex = Math.max(homePressure, awayPressure);

  const attackingSide: 'home' | 'away' | 'both' =
    homePressure >= awayPressure + 8 || liveXg.home.performanceDelta <= liveXg.away.performanceDelta - 0.3
      ? 'home'
      : awayPressure >= homePressure + 8 || liveXg.away.performanceDelta <= liveXg.home.performanceDelta - 0.3
      ? 'away'
      : 'both';

  const attackingTeam =
    attackingSide === 'home'
      ? match.homeTeam
      : attackingSide === 'away'
      ? match.awayTeam
      : 'Обе команды';

  // Hard Stop Factors to eliminate low-quality/false alarms
  const periodLower = (match.livePeriod || '').toLowerCase();
  const isHalftimeBreak = periodLower.includes('перерыв') || periodLower === 'ht';
  const stopFactors: string[] = [];

  if (isHalftimeBreak) {
    stopFactors.push('Перерыв (игра остановлена)');
  }
  if (liveMinute >= 91) {
    stopFactors.push(`Добавленное время (${liveMinute}')`);
  }
  if (homeRed > 0 && attackingSide === 'home') {
    stopFactors.push(`Красная карточка у атакующей команды (${match.homeTeam})`);
  } else if (awayRed > 0 && attackingSide === 'away') {
    stopFactors.push(`Красная карточка у атакующей команды (${match.awayTeam})`);
  } else if (homeRed + awayRed >= 2) {
    stopFactors.push('Два и более удаления — темп сломан');
  }
  if (scoreDiff >= 3) {
    stopFactors.push(`Разгромный счёт (разница ${scoreDiff} м.) — спад мотивации`);
  }
  if (rollingWindow.isStalled) {
    stopFactors.push(`Застой атаки: 0 ударов за последние ${rollingWindow.windowMinutes}′`);
  }
  if (hasRealStats && liveMinute >= 28 && shotsTotal === 0 && totalGoals === 0) {
    stopFactors.push('Вязкая игра: 0 ударов к 28-й минуте');
  }

  const blockedByStopFactor =
    isHalftimeBreak ||
    liveMinute >= 92 ||
    rollingWindow.isStalled ||
    scoreDiff >= 3 ||
    (homeRed > 0 && attackingSide === 'home') ||
    (awayRed > 0 && attackingSide === 'away');

  // Active 15-minute goal interval alignment
  const activeIntervalId = getIntervalIdForMinute(liveMinute);
  const activeInterval = (match.intervals15?.intervals || []).find((i) => i.id === activeIntervalId);
  const activeIntervalLabel = activeInterval?.label || `${activeIntervalId}'`;
  const isActiveIntervalPeak = Boolean(activeInterval?.isPeakDanger);
  const intervalGoalDensity = activeInterval
    ? activeInterval.homeScoredPercent + activeInterval.awayScoredPercent
    : 28;

  // Compute composite live goal-brewing score (0..100)
  const pressureComponent = clamp((peakPressureIndex - 38) * 0.68, 0, 32);
  const xgDeficitComponent = clamp(xgDeficit * 21 + bigChancesMissed * 5.0, 0, 26);
  const tempoComponent = clamp(shotsPer15 * 3.6 + xgPer30 * 10, 0, 20);
  const rollingBonus = rollingWindow.hasHistory
    ? rollingWindow.isAccelerating
      ? 12
      : rollingWindow.isStalled
      ? -18
      : rollingWindow.deltaShotsOnTarget >= 1 || rollingWindow.deltaCorners >= 2
      ? 5
      : -4
    : 0;
  const oddsDropBonus =
    match.oddsMovement?.direction === 'dropping' && (match.oddsMovement.over25DropPercent ?? 0) >= 4
      ? 7
      : 0;

  const contextComponent =
    (isActiveIntervalPeak ? 7 : intervalGoalDensity >= 34 ? 3 : 0) +
    (scoreDiff <= 1 ? 6 : 0) +
    ((match.metrics?.predTotalOver25 ?? 60) >= 70 ? 5 : 0) +
    oddsDropBonus;

  const penalty =
    (isHalftimeBreak ? 28 : liveMinute >= 91 ? 18 : 0) +
    (homeRed + awayRed > 0 && blockedByStopFactor ? 14 : 0) +
    (scoreDiff >= 3 ? 16 : 0) +
    (!hasRealStats ? 4 : 0);

  const brewingScore = clamp(
    Math.round(pressureComponent + xgDeficitComponent + tempoComponent + contextComponent + rollingBonus - penalty),
    8,
    98
  );

  // Confluence Matrix (4 independent confirmations)
  const isFavTrailing =
    match.odds !== undefined &&
    ((match.odds.homeWin <= 1.65 && homeScore < awayScore) ||
      (match.odds.awayWin <= 1.75 && awayScore < homeScore));

  const factorMomentumMet = rollingWindow.hasHistory
    ? rollingWindow.isAccelerating || (rollingWindow.deltaShots >= 2 && rollingWindow.deltaShotsOnTarget >= 1)
    : peakPressureIndex >= 66 && (shotsOnTarget >= 3 || xgDeficit >= 0.45);

  const factorMotivationMet = scoreDiff <= 1 || isFavTrailing;

  const factorLineMet =
    (match.odds?.totalOver25 !== undefined && match.odds.totalOver25 <= 1.72) ||
    (match.metrics?.predTotalOver25 ?? 0) >= 68 ||
    match.oddsMovement?.direction === 'dropping';

  const factorCleanMet = !blockedByStopFactor && stopFactors.length === 0;

  const confluenceFactors: ConfluenceFactor[] = [
    {
      id: 'momentum',
      label: rollingWindow.hasHistory ? 'Ускорение за 10–15 мин' : 'Высокий текущий темп',
      met: factorMomentumMet,
      detail: rollingWindow.hasHistory
        ? rollingWindow.summary
        : `Давление ${peakPressureIndex}, в створ ${shotsOnTarget}`
    },
    {
      id: 'motivation',
      label: 'Мотивация по счёту',
      met: factorMotivationMet,
      detail: isFavTrailing
        ? 'Фаворит уступает в счёте'
        : scoreDiff === 0
        ? 'Ничейный счёт'
        : scoreDiff === 1
        ? 'Минимальная разница (1 гол)'
        : `Разница ${scoreDiff} м.`
    },
    {
      id: 'line',
      label: 'Верховой профиль / линия',
      met: factorLineMet,
      detail: match.oddsMovement?.direction === 'dropping'
        ? `ТБ 2.5 прогружен (−${match.oddsMovement.over25DropPercent}%)`
        : match.odds?.totalOver25
        ? `ТБ 2.5: ${match.odds.totalOver25.toFixed(2)} · вер. ${match.metrics?.predTotalOver25 ?? 0}%`
        : `Вероятность ТБ 2.5: ${match.metrics?.predTotalOver25 ?? 0}%`
    },
    {
      id: 'clean',
      label: 'Нет стоп-факторов',
      met: factorCleanMet,
      detail: factorCleanMet ? 'Без удалений и застоя' : stopFactors[0] || 'Есть риск-фактор'
    }
  ];

  const confluenceCount = confluenceFactors.filter((f) => f.met).length;

  const next15MinGoalProb = clamp(
    Math.round(18 + brewingScore * 0.56 + (confluenceCount >= 3 ? 6 : 0) - (blockedByStopFactor ? 16 : 0)),
    12,
    86
  );

  const isGoalBrewing = !isHalftimeBreak && !rollingWindow.isStalled && brewingScore >= 64;
  const brewingSeverity: LiveBrewingSeverity = !isGoalBrewing
    ? 'none'
    : brewingScore >= 76 && confluenceCount >= 3 && !blockedByStopFactor
    ? 'critical'
    : 'high';

  const strictModePassed =
    !blockedByStopFactor &&
    confluenceCount >= 3 &&
    (isGoalBrewing || false);

  // Build concise live reason for brewing goal
  const reasonParts: string[] = [];
  if (hasRealStats) {
    reasonParts.push('LIVE-СТАТ');
  } else {
    reasonParts.push('ОЦЕНКА');
  }
  if (xgDeficit >= 0.45) {
    reasonParts.push(`xG ${liveTotalXg.toFixed(2)} / ${totalGoals} гол.`);
  } else {
    reasonParts.push(`xG ${liveTotalXg.toFixed(2)}`);
  }
  reasonParts.push(`ств. ${shotsOnTarget}`);
  if (rollingWindow.hasHistory) {
    reasonParts.push(rollingWindow.summary);
  } else if (bigChancesMissed > 0) {
    reasonParts.push(`упущ. ${bigChancesMissed}`);
  } else {
    reasonParts.push(`давл. ${peakPressureIndex}`);
  }
  if (isActiveIntervalPeak) {
    reasonParts.push(`пик ${activeIntervalLabel}`);
  }
  const brewingReason = reasonParts.join(' · ');

  // Signal 2: 1st Half active & 0:0 & goal expected before halftime
  const isFirstHalfActive00 = isFirstHalfInProgress(match, liveMinute) && totalGoals === 0;
  const remainingMinutesHT = isFirstHalfActive00 ? Math.max(1, 45 - liveMinute) : 0;

  let firstHalf00RemainingProb = 0;
  let isFirstHalf00GoalLikely = false;
  let firstHalf00Reason = '';

  if (isFirstHalfActive00) {
    const baseRemaining =
      firstHalf.remainingGoalProbLive ??
      Math.round(firstHalf.goal05Prob * (remainingMinutesHT / 45));

    const liveAttackBoost =
      (liveTotalXg >= 0.45 ? 10 : liveTotalXg >= 0.25 ? 5 : 0) +
      (shotsOnTarget >= 3 ? 6 : shotsOnTarget >= 2 ? 3 : 0) +
      (peakPressureIndex >= 68 ? 5 : 0) +
      (rollingWindow.isAccelerating ? 5 : 0) -
      (rollingWindow.isStalled ? 12 : 0) -
      (hasRealStats && liveMinute >= 25 && shotsTotal === 0 ? 14 : 0);

    const calibratedProb = Math.round(
      baseRemaining * 0.65 +
        firstHalf.goal05Prob * 0.35 * clamp((remainingMinutesHT + 8) / 45, 0.32, 1.0) +
        liveAttackBoost
    );
    firstHalf00RemainingProb = clamp(calibratedProb, 10, 88);

    const hasFirstHalfStop =
      rollingWindow.isStalled ||
      homeRed + awayRed >= 2 ||
      (hasRealStats && liveMinute >= 28 && shotsTotal === 0);

    isFirstHalf00GoalLikely =
      !hasFirstHalfStop &&
      remainingMinutesHT >= 5 &&
      (firstHalf00RemainingProb >= 54 || (firstHalf.goal05Prob >= 70 && liveTotalXg >= 0.30));

    firstHalf00Reason = `1Т 0:0 (${liveMinute}') · ост. ${remainingMinutesHT} мин · xG ${liveTotalXg.toFixed(2)} · шанс ${firstHalf00RemainingProb}%`;
  }

  const finalStrictPassed =
    !blockedByStopFactor &&
    confluenceCount >= 3 &&
    (isGoalBrewing || (isFirstHalf00GoalLikely && firstHalf00RemainingProb >= 56));

  const hasAnySignal = isGoalBrewing || isFirstHalf00GoalLikely;

  let priorityScore = 0;
  if (isGoalBrewing && isFirstHalf00GoalLikely) {
    priorityScore = 200 + brewingScore + Math.round(firstHalf00RemainingProb * 0.4);
  } else if (isGoalBrewing) {
    priorityScore = (brewingSeverity === 'critical' ? 140 : 100) + brewingScore;
  } else if (isFirstHalf00GoalLikely) {
    priorityScore = 90 + firstHalf00RemainingProb;
  }
  if (finalStrictPassed) priorityScore += 35;
  if (hasRealStats) priorityScore += 20;
  if (blockedByStopFactor) priorityScore = Math.max(10, priorityScore - 60);

  return {
    matchId: match.id,
    isLive: true,
    liveMinute,
    isGoalBrewing,
    brewingSeverity,
    brewingScore,
    next15MinGoalProb,
    attackingTeam,
    brewingReason,
    isFirstHalfActive00,
    isFirstHalf00GoalLikely,
    firstHalf00RemainingProb,
    firstHalfBaseProb: firstHalf.goal05Prob,
    remainingMinutesHT,
    firstHalf00Reason,
    liveTotalXg,
    liveActualGoals: totalGoals,
    xgDeficit,
    shotsTotal,
    shotsOnTarget,
    bigChancesMissed,
    peakPressureIndex,
    activeIntervalLabel,
    isActiveIntervalPeak,
    hasRealStats,
    dataQuality,
    rollingWindow,
    stopFactors,
    blockedByStopFactor,
    confluenceFactors,
    confluenceCount,
    strictModePassed: finalStrictPassed,
    hasAnySignal,
    priorityScore
  };
}

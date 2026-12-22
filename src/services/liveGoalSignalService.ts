import { MatchAnalysis } from '../types/football';
import { buildLiveXGAnalysis } from './liveXgService';
import { analyzeFirstHalfGoalProbability } from './firstHalfAnalysisService';

export type LiveBrewingSeverity = 'none' | 'high' | 'critical';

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

  const liveTotalXg = liveXg.totalExpectedGoals;
  const xgDeficit = Number(Math.max(0, liveTotalXg - totalGoals).toFixed(2));
  const shotsTotal = liveXg.home.shotsTotal + liveXg.away.shotsTotal;
  const shotsOnTarget = liveXg.home.shotsOnTarget + liveXg.away.shotsOnTarget;
  const bigChancesMissed = liveXg.home.bigChancesMissed + liveXg.away.bigChancesMissed;

  // Live pressure from pressureData if available, otherwise derived from live shots/xG pace
  const shotsPer15 = (shotsTotal / Math.max(8, liveMinute)) * 15;
  const xgPer30 = (liveTotalXg / Math.max(10, liveMinute)) * 30;
  const derivedHomePressure = clamp(
    Math.round(
      42 +
        (liveXg.home.expectedGoals / Math.max(12, liveMinute)) * 520 +
        liveXg.home.shotsOnTarget * 4.5 +
        liveXg.home.bigChancesMissed * 7
    ),
    28,
    94
  );
  const derivedAwayPressure = clamp(
    Math.round(
      40 +
        (liveXg.away.expectedGoals / Math.max(12, liveMinute)) * 520 +
        liveXg.away.shotsOnTarget * 4.5 +
        liveXg.away.bigChancesMissed * 7
    ),
    26,
    92
  );

  const homePressure = match.pressureData?.homePressureIndex ?? derivedHomePressure;
  const awayPressure = match.pressureData?.awayPressureIndex ?? derivedAwayPressure;
  const peakPressureIndex = Math.max(homePressure, awayPressure);

  const attackingTeam =
    homePressure >= awayPressure + 8 || liveXg.home.performanceDelta <= liveXg.away.performanceDelta - 0.3
      ? match.homeTeam
      : awayPressure >= homePressure + 8 || liveXg.away.performanceDelta <= liveXg.home.performanceDelta - 0.3
      ? match.awayTeam
      : 'Обе команды';

  // Active 15-minute goal interval alignment
  const activeIntervalId = getIntervalIdForMinute(liveMinute);
  const activeInterval = (match.intervals15?.intervals || []).find((i) => i.id === activeIntervalId);
  const activeIntervalLabel = activeInterval?.label || `${activeIntervalId}'`;
  const isActiveIntervalPeak = Boolean(activeInterval?.isPeakDanger);
  const intervalGoalDensity = activeInterval
    ? activeInterval.homeScoredPercent + activeInterval.awayScoredPercent
    : 28;

  // Compute composite live goal-brewing score (0..100)
  const pressureComponent = clamp((peakPressureIndex - 38) * 0.72, 0, 34);
  const xgDeficitComponent = clamp(xgDeficit * 22 + bigChancesMissed * 5.5, 0, 28);
  const tempoComponent = clamp(shotsPer15 * 3.8 + xgPer30 * 11, 0, 22);
  const contextComponent =
    (isActiveIntervalPeak ? 8 : intervalGoalDensity >= 34 ? 4 : 0) +
    (scoreDiff <= 1 ? 6 : 0) +
    (liveMinute >= 70 && liveMinute <= 89 ? 7 : liveMinute >= 30 && liveMinute <= 44 ? 4 : 0) +
    ((match.metrics?.predTotalOver25 ?? 60) >= 72 ? 5 : 0);

  // If match is at halftime break or past 90+3, dampen active brewing slightly
  const periodLower = (match.livePeriod || '').toLowerCase();
  const isHalftimeBreak = periodLower.includes('перерыв') || periodLower === 'ht';
  const breakPenalty = isHalftimeBreak ? 28 : liveMinute >= 91 ? 18 : 0;

  const brewingScore = clamp(
    Math.round(pressureComponent + xgDeficitComponent + tempoComponent + contextComponent - breakPenalty),
    10,
    98
  );

  const next15MinGoalProb = clamp(Math.round(22 + brewingScore * 0.62), 18, 86);
  const isGoalBrewing = !isHalftimeBreak && brewingScore >= 64;
  const brewingSeverity: LiveBrewingSeverity = !isGoalBrewing
    ? 'none'
    : brewingScore >= 78
    ? 'critical'
    : 'high';

  // Build concise live reason for brewing goal
  const reasonParts: string[] = [];
  if (xgDeficit >= 0.45) {
    reasonParts.push(`xG ${liveTotalXg.toFixed(2)} при ${totalGoals} гол.`);
  } else {
    reasonParts.push(`xG ${liveTotalXg.toFixed(2)}`);
  }
  reasonParts.push(`уд. в створ ${shotsOnTarget}`);
  if (bigChancesMissed > 0) {
    reasonParts.push(`упущ. мом. ${bigChancesMissed}`);
  } else {
    reasonParts.push(`давление ${peakPressureIndex}`);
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
    const baseRemaining = firstHalf.remainingGoalProbLive ?? Math.round(firstHalf.goal05Prob * (remainingMinutesHT / 45));
    // Boost based on actual live 1st-half attacking pressure and xG
    const liveAttackBoost =
      (liveTotalXg >= 0.45 ? 10 : liveTotalXg >= 0.25 ? 5 : 0) +
      (shotsOnTarget >= 3 ? 6 : shotsOnTarget >= 2 ? 3 : 0) +
      (peakPressureIndex >= 68 ? 5 : 0);

    // Weight pre-match 1st half probability slightly when still early/mid 1st half
    const calibratedProb = Math.round(
      baseRemaining * 0.65 + firstHalf.goal05Prob * 0.35 * clamp((remainingMinutesHT + 8) / 45, 0.32, 1.0) + liveAttackBoost
    );
    firstHalf00RemainingProb = clamp(calibratedProb, 12, 88);

    isFirstHalf00GoalLikely =
      remainingMinutesHT >= 4 &&
      (firstHalf00RemainingProb >= 52 || (firstHalf.goal05Prob >= 68 && liveTotalXg >= 0.28));

    firstHalf00Reason = `1Т 0:0 (${liveMinute}') · ост. ${remainingMinutesHT} мин · xG ${liveTotalXg.toFixed(2)} · шанс ${firstHalf00RemainingProb}%`;
  }

  const hasAnySignal = isGoalBrewing || isFirstHalf00GoalLikely;

  let priorityScore = 0;
  if (isGoalBrewing && isFirstHalf00GoalLikely) {
    priorityScore = 200 + brewingScore + Math.round(firstHalf00RemainingProb * 0.4);
  } else if (isGoalBrewing) {
    priorityScore = (brewingSeverity === 'critical' ? 140 : 100) + brewingScore;
  } else if (isFirstHalf00GoalLikely) {
    priorityScore = 90 + firstHalf00RemainingProb;
  }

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
    hasAnySignal,
    priorityScore
  };
}

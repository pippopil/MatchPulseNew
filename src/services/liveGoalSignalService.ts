import { MatchAnalysis } from '../types/football';
import { buildLiveXGAnalysis } from './liveXgService';
import { analyzeFirstHalfGoalProbability } from './firstHalfAnalysisService';
import {
  recordLiveStatsSnapshot,
  getRollingWindowDelta,
  RollingWindowDelta
} from './rollingStatsTracker';
import { isLeagueBlacklisted, isLeagueWhitelisted } from './leagueBlacklistService';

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
  // Signal 1: Goal brewing right now based on live stats (window 18'–81')
  isGoalBrewing: boolean;
  brewingSeverity: LiveBrewingSeverity;
  brewingScore: number; // 0..100 composite live pressure/xG/tempo score
  next15MinGoalProb: number; // Calibrated % probability of a goal in the upcoming ~15 min (max 62%)
  attackingTeam: string;
  attackingSide: 'home' | 'away' | 'both';
  attackingDominanceShare: number; // 0..100% share of real attacking pressure
  brewingReason: string;
  // Signal 2: 1st Half active & 0:0 & high 1st-half goal probability (strictly activated at 20'+)
  isFirstHalfActive00: boolean;
  isFirstHalfWaitingFor20: boolean; // True when 0:0 in 1..19' — waiting for higher odds after 20'
  isFirstHalf00GoalLikely: boolean;
  firstHalf00RemainingProb: number; // Calibrated % chance of goal before HT (max 74%)
  firstHalfBaseProb: number; // Pre-match 1st half goal %
  remainingMinutesHT: number;
  firstHalf00Reason: string;
  // Strategy 3: 2nd Half Over +0.5 until FT (55'–78', close score, real pace)
  isSecondHalfOver05: boolean;
  secondHalfOver05Prob: number;
  secondHalfOver05Reason: string;
  // Strategy 4: Team Individual Total Over (ИТБ) for dominant attacking side
  isTeamItb: boolean;
  teamItbSide?: 'home' | 'away';
  teamItbTeam: string;
  teamItbShare: number;
  teamItbProb: number;
  teamItbReason: string;
  // Strategy 5: Reverse strategy — Dry / Under match (ТМ)
  isDryUnder: boolean;
  dryUnderProb: number;
  dryUnderReason: string;
  // Live telemetry snapshot
  liveTotalXg: number;
  liveActualGoals: number;
  xgDeficit: number; // Raw max(0, liveTotalXg - liveActualGoals)
  effectiveXgDeficit: number; // Decayed by recent 10–15 min momentum
  shotsTotal: number;
  shotsOnTarget: number;
  cornersTotal: number;
  bigChancesMissed: number;
  peakPressureIndex: number;
  activeIntervalLabel: string;
  isActiveIntervalPeak: boolean;
  // Accuracy & data-quality layer
  hasRealStats: boolean;
  dataQuality: 'real' | 'partial' | 'estimated';
  isBlacklistedLeague: boolean;
  isWhitelistedLeague: boolean;
  rollingWindow: RollingWindowDelta;
  stopFactors: string[];
  blockedByStopFactor: boolean;
  confluenceFactors: ConfluenceFactor[];
  confluenceCount: number; // 0..4
  strictModePassed: boolean;
  // Combined helpers
  hasAnyGoalSignal: boolean;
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
  recentXgRatePer15: 0,
  recentSotRatePer15: 0,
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
      attackingSide: 'both',
      attackingDominanceShare: 50,
      brewingReason: '',
      isFirstHalfActive00: false,
      isFirstHalfWaitingFor20: false,
      isFirstHalf00GoalLikely: false,
      firstHalf00RemainingProb: 0,
      firstHalfBaseProb: match.metrics?.firstHalfGoalProb ?? 0,
      remainingMinutesHT: 0,
      firstHalf00Reason: '',
      isSecondHalfOver05: false,
      secondHalfOver05Prob: 0,
      secondHalfOver05Reason: '',
      isTeamItb: false,
      teamItbTeam: '',
      teamItbShare: 50,
      teamItbProb: 0,
      teamItbReason: '',
      isDryUnder: false,
      dryUnderProb: 0,
      dryUnderReason: '',
      liveTotalXg: 0,
      liveActualGoals: (match.homeScore ?? 0) + (match.awayScore ?? 0),
      xgDeficit: 0,
      effectiveXgDeficit: 0,
      shotsTotal: 0,
      shotsOnTarget: 0,
      cornersTotal: 0,
      bigChancesMissed: 0,
      peakPressureIndex: 0,
      activeIntervalLabel: '',
      isActiveIntervalPeak: false,
      hasRealStats: false,
      dataQuality: 'estimated',
      isBlacklistedLeague: false,
      isWhitelistedLeague: false,
      rollingWindow: EMPTY_ROLLING,
      stopFactors: [],
      blockedByStopFactor: false,
      confluenceFactors: [],
      confluenceCount: 0,
      strictModePassed: false,
      hasAnyGoalSignal: false,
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
  const dataQuality: 'real' | 'partial' | 'estimated' =
    liveXg.dataQuality || (hasRealStats ? 'partial' : 'estimated');
  const isBlacklistedLeague = isLeagueBlacklisted(match.tournament);
  const isWhitelistedLeague = isLeagueWhitelisted(match.tournament);

  const liveTotalXg = liveXg.totalExpectedGoals;
  const xgDeficit = Number(Math.max(0, liveTotalXg - totalGoals).toFixed(2));
  const shotsTotal = liveXg.home.shotsTotal + liveXg.away.shotsTotal;
  const shotsOnTarget = liveXg.home.shotsOnTarget + liveXg.away.shotsOnTarget;
  const bigChancesMissed = hasRealStats
    ? 0
    : liveXg.home.bigChancesMissed + liveXg.away.bigChancesMissed;
  const homeCorners = ls?.homeCorners ?? 0;
  const awayCorners = ls?.awayCorners ?? 0;
  const cornersTotal = homeCorners + awayCorners;
  const homeDanger = ls?.homeDangerousAttacks ?? match.pressureData?.homeDangerousAttacks ?? 0;
  const awayDanger = ls?.awayDangerousAttacks ?? match.pressureData?.awayDangerousAttacks ?? 0;
  const dangerousTotal = homeDanger + awayDanger;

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

  // Decay old cumulative xG deficit when recent activity cooled off
  const xgDecayFactor = rollingWindow.hasHistory
    ? rollingWindow.isStalled
      ? 0.25
      : rollingWindow.isAccelerating
      ? 1.0
      : rollingWindow.deltaShotsOnTarget >= 1 || rollingWindow.deltaXg >= 0.14
      ? 0.85
      : 0.45
    : 0.78;
  const effectiveXgDeficit = Number((xgDeficit * xgDecayFactor).toFixed(2));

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
      36 +
        (liveXg.home.expectedGoals / Math.max(12, liveMinute)) * 460 +
        liveXg.home.shotsOnTarget * 4.5 +
        homeCorners * 1.4
    ),
    24,
    94
  );
  const derivedAwayPressure = clamp(
    Math.round(
      35 +
        (liveXg.away.expectedGoals / Math.max(12, liveMinute)) * 460 +
        liveXg.away.shotsOnTarget * 4.5 +
        awayCorners * 1.4
    ),
    22,
    92
  );

  const homePressure = match.pressureData?.homePressureIndex ?? derivedHomePressure;
  const awayPressure = match.pressureData?.awayPressureIndex ?? derivedAwayPressure;
  const peakPressureIndex = Math.max(homePressure, awayPressure);

  // Weighted attacking dominance share (SoT + corners + xG + dangerous attacks)
  const homeWeight =
    liveXg.home.shotsOnTarget * 3.0 +
    homeCorners * 1.3 +
    liveXg.home.expectedGoals * 8.0 +
    (dangerousTotal > 0 ? (homeDanger / dangerousTotal) * 6 : 0);
  const awayWeight =
    liveXg.away.shotsOnTarget * 3.0 +
    awayCorners * 1.3 +
    liveXg.away.expectedGoals * 8.0 +
    (dangerousTotal > 0 ? (awayDanger / dangerousTotal) * 6 : 0);
  const totalWeight = homeWeight + awayWeight;
  const homeShare = totalWeight > 0.2 ? Math.round((homeWeight / totalWeight) * 100) : 50;
  const awayShare = 100 - homeShare;

  const attackingSide: 'home' | 'away' | 'both' =
    homeShare >= 59 || homePressure >= awayPressure + 9
      ? 'home'
      : awayShare >= 59 || awayPressure >= homePressure + 9
      ? 'away'
      : 'both';
  const attackingDominanceShare =
    attackingSide === 'home' ? homeShare : attackingSide === 'away' ? awayShare : 50;

  const attackingTeam =
    attackingSide === 'home'
      ? match.homeTeam
      : attackingSide === 'away'
      ? match.awayTeam
      : 'Обе команды';

  // Hard Stop Factors to eliminate low-quality / false alarms
  const periodLower = (match.livePeriod || '').toLowerCase();
  const isHalftimeBreak = periodLower.includes('перерыв') || periodLower === 'ht';
  const isColdStart = liveMinute < 18;
  const isLateDryingOut = liveMinute >= 82;
  const stopFactors: string[] = [];

  if (!hasRealStats) {
    stopFactors.push('Нет реальных LIVE-статов (только оценка)');
  }
  if (isBlacklistedLeague) {
    stopFactors.push('Лига в чёрном списке по статистике прохода');
  }
  if (isHalftimeBreak) {
    stopFactors.push('Перерыв (игра остановлена)');
  }
  if (liveMinute >= 91) {
    stopFactors.push(`Добавленное время (${liveMinute}')`);
  } else if (isLateDryingOut && scoreDiff >= 1 && !rollingWindow.isAccelerating) {
    stopFactors.push(`Концовка ${liveMinute}' — риск сушки матча`);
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
    stopFactors.push(`Застой атаки за ${rollingWindow.windowMinutes}′ (нет острых ударов)`);
  }
  if (hasRealStats && liveMinute >= 28 && shotsTotal === 0 && totalGoals === 0) {
    stopFactors.push('Вязкая игра: 0 ударов к 28-й минуте');
  }

  const blockedByStopFactor =
    isHalftimeBreak ||
    liveMinute >= 92 ||
    isBlacklistedLeague ||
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
  const pressureComponent = clamp((peakPressureIndex - 38) * 0.64, 0, 30);
  const xgDeficitComponent = clamp(effectiveXgDeficit * 24 + bigChancesMissed * 3.0, 0, 26);
  const tempoComponent = clamp(shotsPer15 * 3.3 + xgPer30 * 11, 0, 20);
  const rollingBonus = rollingWindow.hasHistory
    ? rollingWindow.isAccelerating
      ? 14
      : rollingWindow.isStalled
      ? -22
      : rollingWindow.deltaShotsOnTarget >= 1 || rollingWindow.deltaCorners >= 2
      ? 6
      : -6
    : 0;
  const oddsDropBonus =
    match.oddsMovement?.direction === 'dropping' && (match.oddsMovement.over25DropPercent ?? 0) >= 4
      ? 7
      : 0;

  const contextComponent =
    (isActiveIntervalPeak ? 6 : intervalGoalDensity >= 34 ? 3 : 0) +
    (scoreDiff <= 1 ? 6 : 0) +
    ((match.metrics?.predTotalOver25 ?? 60) >= 70 ? 5 : 0) +
    (isWhitelistedLeague ? 4 : 0) +
    oddsDropBonus;

  const penalty =
    (isHalftimeBreak ? 28 : liveMinute >= 91 ? 20 : isLateDryingOut && scoreDiff >= 1 ? 8 : 0) +
    (homeRed + awayRed > 0 && blockedByStopFactor ? 16 : 0) +
    (scoreDiff >= 3 ? 16 : 0) +
    (isBlacklistedLeague ? 18 : 0) +
    (isColdStart ? 10 : 0) +
    (!hasRealStats ? 16 : 0);

  const brewingScore = clamp(
    Math.round(pressureComponent + xgDeficitComponent + tempoComponent + contextComponent + rollingBonus - penalty),
    6,
    96
  );

  // Confluence Matrix (4 independent confirmations)
  const isFavTrailing =
    match.odds !== undefined &&
    ((match.odds.homeWin <= 1.65 && homeScore < awayScore) ||
      (match.odds.awayWin <= 1.75 && awayScore < homeScore));

  // Strict momentum: prefer real rolling window acceleration over static cumulative score
  const factorMomentumMet = rollingWindow.hasHistory
    ? rollingWindow.isAccelerating || (rollingWindow.deltaShots >= 3 && rollingWindow.deltaShotsOnTarget >= 1)
    : hasRealStats && liveMinute >= 20 && peakPressureIndex >= 68 && shotsOnTarget >= 3 && effectiveXgDeficit >= 0.4;

  const factorMotivationMet = scoreDiff <= 1 || isFavTrailing;

  const factorLineMet =
    (match.odds?.totalOver25 !== undefined && match.odds.totalOver25 <= 1.75) ||
    (match.metrics?.predTotalOver25 ?? 0) >= 68 ||
    match.oddsMovement?.direction === 'dropping';

  const factorCleanMet = hasRealStats && !blockedByStopFactor && stopFactors.length === 0;

  const confluenceFactors: ConfluenceFactor[] = [
    {
      id: 'momentum',
      label: rollingWindow.hasHistory ? 'Ускорение за 10–15 мин' : 'Подтверждённый live-темп',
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
      detail:
        match.oddsMovement?.direction === 'dropping'
          ? `ТБ 2.5 прогружен (−${match.oddsMovement.over25DropPercent}%)`
          : match.odds?.totalOver25
          ? `ТБ 2.5: ${match.odds.totalOver25.toFixed(2)} · вер. ${match.metrics?.predTotalOver25 ?? 0}%`
          : `Вероятность ТБ 2.5: ${match.metrics?.predTotalOver25 ?? 0}%`
    },
    {
      id: 'clean',
      label: 'LIVE-стат и нет стоп-факторов',
      met: factorCleanMet,
      detail: factorCleanMet ? 'Реальные статы, без застоя' : stopFactors[0] || 'Есть риск-фактор'
    }
  ];

  const confluenceCount = confluenceFactors.filter((f) => f.met).length;

  // Calibrated realistic probability for a goal within the next 15 minutes (12%..62%)
  const next15MinGoalProb = clamp(
    Math.round(
      14 +
        brewingScore * 0.42 +
        (confluenceCount >= 3 ? 5 : 0) +
        (rollingWindow.isAccelerating ? 4 : 0) -
        (blockedByStopFactor ? 14 : 0)
    ),
    12,
    62
  );

  // Brewing goal triggers in active play window (18'–81', or 82'+ only when chasing with accelerating pressure)
  const inBrewingWindow =
    !isHalftimeBreak &&
    liveMinute >= 18 &&
    (liveMinute <= 81 || (liveMinute <= 88 && scoreDiff <= 1 && rollingWindow.isAccelerating));

  const isGoalBrewing =
    inBrewingWindow &&
    !rollingWindow.isStalled &&
    !isBlacklistedLeague &&
    brewingScore >= (hasRealStats ? 62 : 70);

  const brewingSeverity: LiveBrewingSeverity = !isGoalBrewing
    ? 'none'
    : hasRealStats && brewingScore >= 74 && confluenceCount >= 3 && !blockedByStopFactor
    ? 'critical'
    : 'high';

  // Concise summary line
  const reasonParts: string[] = [];
  reasonParts.push(hasRealStats ? 'LIVE-СТАТ' : 'ОЦЕНКА');
  if (effectiveXgDeficit >= 0.35) {
    reasonParts.push(`xG ${liveTotalXg.toFixed(2)} / ${totalGoals} г.`);
  } else {
    reasonParts.push(`xG ${liveTotalXg.toFixed(2)}`);
  }
  reasonParts.push(`ств. ${shotsOnTarget}`);
  if (cornersTotal > 0) reasonParts.push(`угл. ${cornersTotal}`);
  if (rollingWindow.hasHistory) {
    reasonParts.push(rollingWindow.summary);
  } else {
    reasonParts.push(`давл. ${peakPressureIndex}`);
  }
  if (isActiveIntervalPeak) {
    reasonParts.push(`пик ${activeIntervalLabel}`);
  }
  const brewingReason = reasonParts.join(' · ');

  // STRATEGY 2: 1st Half 0:0 — STRICTLY ACTIVATED AT 20'+ FOR HIGHER ODDS
  const isFirstHalfActive00 = isFirstHalfInProgress(match, liveMinute) && totalGoals === 0;
  const remainingMinutesHT = isFirstHalfActive00 ? Math.max(1, 45 - liveMinute) : 0;
  const isFirstHalfWaitingFor20 = isFirstHalfActive00 && liveMinute < 20;

  let firstHalf00RemainingProb = 0;
  let isFirstHalf00GoalLikely = false;
  let firstHalf00Reason = '';

  if (isFirstHalfActive00) {
    if (liveMinute < 20) {
      firstHalf00Reason = `1Т 0:0 (${liveMinute}') · ждём 20'+ для более высокого кэфа`;
    } else {
      const baseRemaining =
        firstHalf.remainingGoalProbLive ??
        Math.round(firstHalf.goal05Prob * (remainingMinutesHT / 45));

      const liveAttackBoost =
        (effectiveXgDeficit >= 0.4 ? 10 : liveTotalXg >= 0.25 ? 5 : 0) +
        (shotsOnTarget >= 3 ? 8 : shotsOnTarget >= 2 ? 4 : 0) +
        (cornersTotal >= 4 ? 4 : cornersTotal >= 3 ? 2 : 0) +
        (rollingWindow.isAccelerating ? 6 : 0) -
        (rollingWindow.isStalled ? 14 : 0) -
        (hasRealStats && shotsTotal <= 1 ? 14 : 0);

      // Realistic calibrated probability for a goal before HT (max 74%)
      const calibratedProb = Math.round(
        baseRemaining * 0.62 +
          firstHalf.goal05Prob * 0.34 * clamp((remainingMinutesHT + 6) / 40, 0.28, 0.95) +
          liveAttackBoost
      );
      firstHalf00RemainingProb = clamp(calibratedProb, 12, 74);

      const hasFirstHalfStop =
        isBlacklistedLeague ||
        rollingWindow.isStalled ||
        homeRed + awayRed >= 2 ||
        (hasRealStats && shotsTotal <= 1);

      const hasActive1HTempo = hasRealStats
        ? (shotsTotal >= 4 && (shotsOnTarget >= 2 || cornersTotal >= 3)) ||
          liveTotalXg >= 0.35 ||
          rollingWindow.isAccelerating
        : firstHalf.goal05Prob >= 72 && liveTotalXg >= 0.32;

      isFirstHalf00GoalLikely =
        liveMinute >= 20 &&
        liveMinute <= 38 &&
        !hasFirstHalfStop &&
        remainingMinutesHT >= 5 &&
        hasActive1HTempo &&
        firstHalf00RemainingProb >= 50;

      firstHalf00Reason = `1Т 0:0 (${liveMinute}') · ост. ${remainingMinutesHT}м · уд. ${shotsTotal} (ств. ${shotsOnTarget}) · xG ${liveTotalXg.toFixed(2)}`;
    }
  }

  // STRATEGY 3: 2nd Half Over +0.5 until FT (55'–78', close game, real momentum)
  const inSecondHalfWindow =
    !isHalftimeBreak && liveMinute >= 55 && liveMinute <= 78 && scoreDiff <= 1;
  const secondHalfPaceOk =
    (effectiveXgDeficit >= 0.42 &&
      (rollingWindow.hasHistory ? rollingWindow.deltaShotsOnTarget >= 1 || rollingWindow.deltaCorners >= 2 : shotsOnTarget >= 4)) ||
    (rollingWindow.isAccelerating && shotsOnTarget >= 3);

  const isSecondHalfOver05 =
    inSecondHalfWindow &&
    hasRealStats &&
    !blockedByStopFactor &&
    secondHalfPaceOk;

  const secondHalfOver05Prob = isSecondHalfOver05
    ? clamp(
        Math.round(
          46 +
            effectiveXgDeficit * 16 +
            (rollingWindow.isAccelerating ? 9 : 4) +
            (isFavTrailing ? 6 : 0) +
            (match.oddsMovement?.direction === 'dropping' ? 4 : 0)
        ),
        48,
        78
      )
    : 0;

  const secondHalfOver05Reason = isSecondHalfOver05
    ? `ТБ +0.5 (${homeScore + awayScore}.5) · ${liveMinute}' · xG-деф. ${effectiveXgDeficit.toFixed(2)} · ств. ${shotsOnTarget}`
    : '';

  // STRATEGY 4: Individual Team Total Over (ИТБ) for dominant attacking side
  const domSot = attackingSide === 'home' ? liveXg.home.shotsOnTarget : attackingSide === 'away' ? liveXg.away.shotsOnTarget : 0;
  const domRed = attackingSide === 'home' ? homeRed : attackingSide === 'away' ? awayRed : 0;
  const minDomSot = liveMinute < 46 ? 2 : 4;
  const isTeamItb =
    attackingSide !== 'both' &&
    hasRealStats &&
    !isBlacklistedLeague &&
    !isHalftimeBreak &&
    !rollingWindow.isStalled &&
    domRed === 0 &&
    scoreDiff <= 2 &&
    liveMinute >= 20 &&
    liveMinute <= 80 &&
    attackingDominanceShare >= 65 &&
    domSot >= minDomSot;

  const teamItbTeam = attackingSide === 'home' ? match.homeTeam : attackingSide === 'away' ? match.awayTeam : '';
  const teamItbProb = isTeamItb
    ? clamp(
        Math.round(
          38 +
            (attackingDominanceShare - 60) * 0.9 +
            domSot * 2.5 +
            (rollingWindow.isAccelerating ? 7 : 0) +
            (isFavTrailing ? 6 : 0)
        ),
        42,
        74
      )
    : 0;
  const teamItbReason = isTeamItb
    ? `ИТБ ${teamItbTeam} · доминир. ${attackingDominanceShare}% · ств. ${domSot}`
    : '';

  // STRATEGY 5: Reverse strategy — Dry / Under (ТМ) on stalled real-stats games
  const maxSotForDry = liveMinute < 46 ? 1 : 2;
  const maxCornersForDry = liveMinute < 46 ? 3 : 5;
  const isDryUnder =
    hasRealStats &&
    !isHalftimeBreak &&
    liveMinute >= 25 &&
    liveMinute <= 75 &&
    totalGoals <= 1 &&
    shotsOnTarget <= maxSotForDry &&
    cornersTotal <= maxCornersForDry &&
    effectiveXgDeficit < 0.3 &&
    homeRed + awayRed === 0 &&
    (rollingWindow.isStalled || shotsPer15 <= 1.3);

  const dryUnderProb = isDryUnder
    ? clamp(
        Math.round(
          54 +
            (maxSotForDry - shotsOnTarget) * 6 +
            (rollingWindow.isStalled ? 8 : 2) +
            (liveMinute >= 55 ? 5 : 0)
        ),
        52,
        79
      )
    : 0;
  const dryUnderReason = isDryUnder
    ? `ТМ / сухая игра · ${liveMinute}' · ств. ${shotsOnTarget} · угл. ${cornersTotal} · xG ${liveTotalXg.toFixed(2)}`
    : '';

  // STRICT MODE: hard gate on REAL stats + no stop factors + 3/4+ confluence
  const finalStrictPassed =
    hasRealStats &&
    !blockedByStopFactor &&
    confluenceCount >= 3 &&
    (isGoalBrewing || isFirstHalf00GoalLikely || isSecondHalfOver05 || isTeamItb);

  const hasAnyGoalSignal =
    isGoalBrewing || isFirstHalf00GoalLikely || isSecondHalfOver05 || isTeamItb;
  const hasAnySignal = hasAnyGoalSignal || isDryUnder;

  let priorityScore = 0;
  if (isFirstHalf00GoalLikely) priorityScore += 120 + firstHalf00RemainingProb;
  if (isSecondHalfOver05) priorityScore += 115 + secondHalfOver05Prob;
  if (isTeamItb) priorityScore += 105 + teamItbProb;
  if (isGoalBrewing) priorityScore += (brewingSeverity === 'critical' ? 120 : 90) + brewingScore;
  if (isDryUnder && !hasAnyGoalSignal) priorityScore += 75 + dryUnderProb;
  if (finalStrictPassed) priorityScore += 45;
  if (hasRealStats) priorityScore += 25;
  if (isWhitelistedLeague) priorityScore += 15;
  if (isBlacklistedLeague) priorityScore = Math.max(5, priorityScore - 80);
  if (blockedByStopFactor) priorityScore = Math.max(5, priorityScore - 50);

  return {
    matchId: match.id,
    isLive: true,
    liveMinute,
    isGoalBrewing,
    brewingSeverity,
    brewingScore,
    next15MinGoalProb,
    attackingTeam,
    attackingSide,
    attackingDominanceShare,
    brewingReason,
    isFirstHalfActive00,
    isFirstHalfWaitingFor20,
    isFirstHalf00GoalLikely,
    firstHalf00RemainingProb,
    firstHalfBaseProb: firstHalf.goal05Prob,
    remainingMinutesHT,
    firstHalf00Reason,
    isSecondHalfOver05,
    secondHalfOver05Prob,
    secondHalfOver05Reason,
    isTeamItb,
    teamItbSide: attackingSide !== 'both' ? attackingSide : undefined,
    teamItbTeam,
    teamItbShare: attackingDominanceShare,
    teamItbProb,
    teamItbReason,
    isDryUnder,
    dryUnderProb,
    dryUnderReason,
    liveTotalXg,
    liveActualGoals: totalGoals,
    xgDeficit,
    effectiveXgDeficit,
    shotsTotal,
    shotsOnTarget,
    cornersTotal,
    bigChancesMissed,
    peakPressureIndex,
    activeIntervalLabel,
    isActiveIntervalPeak,
    hasRealStats,
    dataQuality,
    isBlacklistedLeague,
    isWhitelistedLeague,
    rollingWindow,
    stopFactors,
    blockedByStopFactor,
    confluenceFactors,
    confluenceCount,
    strictModePassed: finalStrictPassed,
    hasAnyGoalSignal,
    hasAnySignal,
    priorityScore
  };
}

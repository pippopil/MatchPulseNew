import { MatchAnalysis } from '../types/football';

export type ShotOutcome = 'goal' | 'saved' | 'missed' | 'blocked';

export interface LiveXGShotEvent {
  id: string;
  minute: number;
  team: 'home' | 'away';
  player: string;
  xgValue: number;
  isGoal: boolean;
  isBigChance: boolean;
  outcome: ShotOutcome;
  cumulativeHomeXG: number;
  cumulativeAwayXG: number;
  cumulativeHomeGoals: number;
  cumulativeAwayGoals: number;
}

export interface TeamLiveXGStats {
  teamName: string;
  actualGoals: number;
  expectedGoals: number;
  performanceDelta: number; // actualGoals - expectedGoals
  bigChancesCreated: number;
  bigChancesConverted: number;
  bigChancesMissed: number;
  shotsTotal: number;
  shotsOnTarget: number;
  conversionEfficiencyPct: number;
  finishingStatus: 'overperforming' | 'aligned' | 'underperforming';
  finishingLabel: string;
}

export interface LiveXGAnalysis {
  minute: number;
  isLive: boolean;
  isFinished: boolean;
  isUpcoming: boolean;
  home: TeamLiveXGStats;
  away: TeamLiveXGStats;
  shots: LiveXGShotEvent[];
  totalExpectedGoals: number;
  totalActualGoals: number;
  overdueGoalSignal: string;
  dataQuality?: 'real' | 'partial' | 'estimated';
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function prng(seed: number, step: number): number {
  const x = Math.sin(seed * 0.0019 + step * 15.731) * 43758.5453;
  return x - Math.floor(x);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const FALLBACK_HOME_PLAYERS = ['Нападающий #9', 'Вингер #7', 'Атакующий ПЗ #10', 'Форвард #11', 'Полузащитник #8'];
const FALLBACK_AWAY_PLAYERS = ['Форвард #9', 'Вингер #11', 'Плеймейкер #10', 'Крайний #7', 'Центр. ПЗ #6'];

function pickPlayerName(match: MatchAnalysis, team: 'home' | 'away', idx: number): string {
  const starters = team === 'home' ? match.lineups?.home.starters : match.lineups?.away.starters;
  if (starters && starters.length > 0) {
    const attackers = starters.filter((p) => p.position === 'FW' || p.position === 'MF');
    const pool = attackers.length > 0 ? attackers : starters;
    return pool[idx % pool.length].name;
  }
  const fallback = team === 'home' ? FALLBACK_HOME_PLAYERS : FALLBACK_AWAY_PLAYERS;
  return fallback[idx % fallback.length];
}

function classifyFinishing(delta: number): {
  status: 'overperforming' | 'aligned' | 'underperforming';
  label: string;
} {
  if (delta >= 0.35) {
    return { status: 'overperforming', label: 'Высокая реализация' };
  }
  if (delta <= -0.35) {
    return { status: 'underperforming', label: 'Недобор голов' };
  }
  return { status: 'aligned', label: 'В пределах xG' };
}

/**
 * Рассчитывает динамику ожидаемых голов (Live xG), явных голевых моментов (Big Chances)
 * и разницу между созданными моментами и фактической реализацией для текущего матча.
 */
export function buildLiveXGAnalysis(match: MatchAnalysis): LiveXGAnalysis {
  const seed = hashSeed(`live-xg-${match.id}-${match.homeTeam}-${match.awayTeam}`);
  const isLive = match.status === 'live';
  const isFinished = match.status === 'finished';
  const isUpcoming = match.status === 'upcoming';
  const currentMinute = isLive ? Math.max(1, Math.min(95, match.liveMinute ?? 45)) : isFinished ? 90 : 0;

  const actualHomeGoals = isUpcoming ? 0 : (match.homeScore ?? 0);
  const actualAwayGoals = isUpcoming ? 0 : (match.awayScore ?? 0);

  if (isUpcoming) {
    const emptyTeam = (name: string): TeamLiveXGStats => ({
      teamName: name,
      actualGoals: 0,
      expectedGoals: 0,
      performanceDelta: 0,
      bigChancesCreated: 0,
      bigChancesConverted: 0,
      bigChancesMissed: 0,
      shotsTotal: 0,
      shotsOnTarget: 0,
      conversionEfficiencyPct: 0,
      finishingStatus: 'aligned',
      finishingLabel: 'Ожидание старта',
    });

    return {
      minute: 0,
      isLive: false,
      isFinished: false,
      isUpcoming: true,
      home: emptyTeam(match.homeTeam),
      away: emptyTeam(match.awayTeam),
      shots: [],
      totalExpectedGoals: 0,
      totalActualGoals: 0,
      overdueGoalSignal: 'Live-трекер xG и реализации моментов активируется сразу после стартового свистка.',
    };
  }

  const rawShots: Array<{
    minute: number;
    team: 'home' | 'away';
    player: string;
    xgValue: number;
    isGoal: boolean;
    outcome: ShotOutcome;
  }> = [];

  // 1. Включаем реальные голы/пенальти из liveEvents
  const explicitGoals = (match.liveEvents ?? []).filter(
    (e) => (e.type === 'goal' || e.type === 'penalty') && e.minute <= currentMinute
  );

  let homeGoalsPlaced = 0;
  let awayGoalsPlaced = 0;

  explicitGoals.forEach((ev, idx) => {
    const isPen = ev.type === 'penalty';
    const xgValue = isPen ? 0.76 : Number((0.22 + prng(seed, 10 + idx) * 0.34).toFixed(2));
    if (ev.team === 'home') homeGoalsPlaced += 1;
    else awayGoalsPlaced += 1;

    rawShots.push({
      minute: clamp(ev.minute, 1, currentMinute),
      team: ev.team,
      player: ev.player,
      xgValue,
      isGoal: true,
      outcome: 'goal',
    });
  });

  // Если реальный счет больше числа событий в liveEvents, добавляем недостающие голы
  for (let i = homeGoalsPlaced; i < actualHomeGoals; i++) {
    const min = Math.max(2, Math.round(clamp(prng(seed, 50 + i) * (currentMinute - 2) + 2, 1, currentMinute)));
    rawShots.push({
      minute: min,
      team: 'home',
      player: pickPlayerName(match, 'home', i),
      xgValue: Number((0.24 + prng(seed, 70 + i) * 0.32).toFixed(2)),
      isGoal: true,
      outcome: 'goal',
    });
  }

  for (let i = awayGoalsPlaced; i < actualAwayGoals; i++) {
    const min = Math.max(2, Math.round(clamp(prng(seed, 90 + i) * (currentMinute - 2) + 2, 1, currentMinute)));
    rawShots.push({
      minute: min,
      team: 'away',
      player: pickPlayerName(match, 'away', i),
      xgValue: Number((0.22 + prng(seed, 110 + i) * 0.34).toFixed(2)),
      isGoal: true,
      outcome: 'goal',
    });
  }

  // 2. Генерируем нереализованные удары и опасные моменты пропорционально минуте и атакующей силе команд
  const minuteFactor = clamp(currentMinute / 90, 0.14, 1.0);
  const homeAttackRate = match.homeTeamStats?.avgGoalsScored ?? 1.6;
  const awayAttackRate = match.awayTeamStats?.avgGoalsScored ?? 1.3;
  const homePressureBoost = ((match.pressureData?.homePressureIndex ?? 55) - 50) / 100;
  const awayPressureBoost = ((match.pressureData?.awayPressureIndex ?? 50) - 50) / 100;

  const homeMissedCount = Math.max(
    2,
    Math.round((5 + homeAttackRate * 3.2 + homePressureBoost * 4) * minuteFactor)
  );
  const awayMissedCount = Math.max(
    2,
    Math.round((4.5 + awayAttackRate * 3.0 + awayPressureBoost * 4) * minuteFactor)
  );

  const nonGoalOutcomes: ShotOutcome[] = ['saved', 'missed', 'blocked'];

  for (let i = 0; i < homeMissedCount; i++) {
    const min = Math.max(1, Math.round(clamp(prng(seed, 200 + i * 3) * currentMinute, 1, currentMinute)));
    const isBig = prng(seed, 201 + i * 3) > 0.74;
    const xgValue = isBig
      ? Number((0.31 + prng(seed, 202 + i * 3) * 0.28).toFixed(2))
      : Number((0.05 + prng(seed, 202 + i * 3) * 0.19).toFixed(2));
    const outcome = isBig
      ? prng(seed, 203 + i * 3) > 0.42
        ? 'saved'
        : 'missed'
      : nonGoalOutcomes[Math.floor(prng(seed, 203 + i * 3) * nonGoalOutcomes.length)];

    rawShots.push({
      minute: min,
      team: 'home',
      player: pickPlayerName(match, 'home', i + 2),
      xgValue,
      isGoal: false,
      outcome,
    });
  }

  for (let i = 0; i < awayMissedCount; i++) {
    const min = Math.max(1, Math.round(clamp(prng(seed, 400 + i * 3) * currentMinute, 1, currentMinute)));
    const isBig = prng(seed, 401 + i * 3) > 0.76;
    const xgValue = isBig
      ? Number((0.30 + prng(seed, 402 + i * 3) * 0.26).toFixed(2))
      : Number((0.04 + prng(seed, 402 + i * 3) * 0.18).toFixed(2));
    const outcome = isBig
      ? prng(seed, 403 + i * 3) > 0.45
        ? 'saved'
        : 'missed'
      : nonGoalOutcomes[Math.floor(prng(seed, 403 + i * 3) * nonGoalOutcomes.length)];

    rawShots.push({
      minute: min,
      team: 'away',
      player: pickPlayerName(match, 'away', i + 2),
      xgValue,
      isGoal: false,
      outcome,
    });
  }

  // Сортируем хронологически и считаем накопленный xG и голы
  rawShots.sort((a, b) => a.minute - b.minute || (a.isGoal === b.isGoal ? 0 : a.isGoal ? 1 : -1));

  let cumHomeXG = 0;
  let cumAwayXG = 0;
  let cumHomeGoals = 0;
  let cumAwayGoals = 0;

  const shots: LiveXGShotEvent[] = rawShots.map((s, idx) => {
    if (s.team === 'home') {
      cumHomeXG = Number((cumHomeXG + s.xgValue).toFixed(2));
      if (s.isGoal) cumHomeGoals += 1;
    } else {
      cumAwayXG = Number((cumAwayXG + s.xgValue).toFixed(2));
      if (s.isGoal) cumAwayGoals += 1;
    }

    return {
      id: `${match.id}_xgshot_${idx}_${s.minute}`,
      minute: s.minute,
      team: s.team,
      player: s.player,
      xgValue: s.xgValue,
      isGoal: s.isGoal,
      isBigChance: s.xgValue >= 0.30,
      outcome: s.outcome,
      cumulativeHomeXG: cumHomeXG,
      cumulativeAwayXG: cumAwayXG,
      cumulativeHomeGoals: cumHomeGoals,
      cumulativeAwayGoals: cumAwayGoals,
    };
  });

  const buildTeamStats = (team: 'home' | 'away'): TeamLiveXGStats => {
    const teamShots = shots.filter((s) => s.team === team);
    const actualGoals = team === 'home' ? actualHomeGoals : actualAwayGoals;
    const expectedGoals = Number(
      teamShots.reduce((sum, s) => sum + s.xgValue, 0).toFixed(2)
    );
    const performanceDelta = Number((actualGoals - expectedGoals).toFixed(2));
    const bigChances = teamShots.filter((s) => s.isBigChance);
    const bigChancesCreated = bigChances.length;
    const bigChancesConverted = bigChances.filter((s) => s.isGoal).length;
    const bigChancesMissed = Math.max(0, bigChancesCreated - bigChancesConverted);
    const shotsTotal = teamShots.length;
    const shotsOnTarget = teamShots.filter((s) => s.outcome === 'goal' || s.outcome === 'saved').length;
    const conversionEfficiencyPct =
      expectedGoals > 0.05 ? Math.round((actualGoals / expectedGoals) * 100) : 0;

    const finishing = classifyFinishing(performanceDelta);

    return {
      teamName: team === 'home' ? match.homeTeam : match.awayTeam,
      actualGoals,
      expectedGoals,
      performanceDelta,
      bigChancesCreated,
      bigChancesConverted,
      bigChancesMissed,
      shotsTotal,
      shotsOnTarget,
      conversionEfficiencyPct,
      finishingStatus: finishing.status,
      finishingLabel: finishing.label,
    };
  };

  const home = buildTeamStats('home');
  const away = buildTeamStats('away');

  // If real live statistics from the feed exist, override synthetic counts with actual values
  const ls = match.liveStats;
  let dataQuality: 'real' | 'partial' | 'estimated' = 'estimated';

  if (ls?.isReal) {
    const hasRealXg = ls.homeXg !== undefined && ls.awayXg !== undefined;
    const hasRealShots = ls.homeShots !== undefined && ls.awayShots !== undefined;
    const hasRealSot = ls.homeShotsOnTarget !== undefined && ls.awayShotsOnTarget !== undefined;

    if (hasRealShots) {
      home.shotsTotal = Math.max(actualHomeGoals, Math.round(ls.homeShots!));
      away.shotsTotal = Math.max(actualAwayGoals, Math.round(ls.awayShots!));
    }
    if (hasRealSot) {
      home.shotsOnTarget = Math.max(actualHomeGoals, Math.round(ls.homeShotsOnTarget!));
      away.shotsOnTarget = Math.max(actualAwayGoals, Math.round(ls.awayShotsOnTarget!));
    }
    if (hasRealXg) {
      home.expectedGoals = Number(Math.max(0, ls.homeXg!).toFixed(2));
      away.expectedGoals = Number(Math.max(0, ls.awayXg!).toFixed(2));
      dataQuality = 'real';
    } else if (hasRealShots || hasRealSot) {
      // Honest shot-based xG estimate derived from real shots/SoT (realistic ~0.12 per SoT, 0.04 off-target)
      const hSot = home.shotsOnTarget;
      const aSot = away.shotsOnTarget;
      const hOff = Math.max(0, home.shotsTotal - hSot);
      const aOff = Math.max(0, away.shotsTotal - aSot);
      home.expectedGoals = Number((hSot * 0.12 + hOff * 0.04).toFixed(2));
      away.expectedGoals = Number((aSot * 0.12 + aOff * 0.04).toFixed(2));
      dataQuality = 'partial';
    }

    // Never leak PRNG-synthesized big chances when evaluating real feed statistics
    home.bigChancesCreated = 0;
    home.bigChancesConverted = 0;
    home.bigChancesMissed = 0;
    away.bigChancesCreated = 0;
    away.bigChancesConverted = 0;
    away.bigChancesMissed = 0;

    home.performanceDelta = Number((home.actualGoals - home.expectedGoals).toFixed(2));
    away.performanceDelta = Number((away.actualGoals - away.expectedGoals).toFixed(2));
    home.conversionEfficiencyPct =
      home.expectedGoals > 0.05 ? Math.round((home.actualGoals / home.expectedGoals) * 100) : 0;
    away.conversionEfficiencyPct =
      away.expectedGoals > 0.05 ? Math.round((away.actualGoals / away.expectedGoals) * 100) : 0;
    const hf = classifyFinishing(home.performanceDelta);
    const af = classifyFinishing(away.performanceDelta);
    home.finishingStatus = hf.status;
    home.finishingLabel = hf.label;
    away.finishingStatus = af.status;
    away.finishingLabel = af.label;
  }

  // Формируем предметный live-вывод по расхождению xG и реализации
  let overdueGoalSignal = '';
  const mostUnderperforming =
    home.performanceDelta <= away.performanceDelta ? home : away;

  if (mostUnderperforming.performanceDelta <= -0.45) {
    overdueGoalSignal = `${mostUnderperforming.teamName} создает опасность выше счета (разница ${mostUnderperforming.performanceDelta.toFixed(
      2
    )} к xG, упущено явных моментов: ${mostUnderperforming.bigChancesMissed}) — высокий потенциал реализации в ближайшем отрезке.`;
  } else if (home.performanceDelta >= 0.45 || away.performanceDelta >= 0.45) {
    const hot = home.performanceDelta >= away.performanceDelta ? home : away;
    overdueGoalSignal = `${hot.teamName} демонстрирует аномально высокую реализацию (+${hot.performanceDelta.toFixed(
      2
    )} сверх xG), выжимая максимум из ограниченного объема моментов.`;
  } else {
    overdueGoalSignal = `Счет ${actualHomeGoals}:${actualAwayGoals} соответствует качеству созданных моментов (xG ${home.expectedGoals.toFixed(
      2
    )} : ${away.expectedGoals.toFixed(2)}), существенного перекоса реализации не наблюдается.`;
  }

  return {
    minute: currentMinute,
    isLive,
    isFinished,
    isUpcoming: false,
    home,
    away,
    shots,
    totalExpectedGoals: Number((home.expectedGoals + away.expectedGoals).toFixed(2)),
    totalActualGoals: actualHomeGoals + actualAwayGoals,
    overdueGoalSignal,
    dataQuality,
  };
}

import { MatchAnalysis, TeamFormStats } from '../types/football';

export interface FormMatchPoint {
  index: number; // 1..N (chronological: 1 = oldest, N = most recent)
  result: 'W' | 'D' | 'L';
  resultRu: 'В' | 'Н' | 'П';
  points: number; // 3, 1, 0
  cumulativePoints: number; // 0..15
  opponent: string;
  score: string;
  date: string;
  isHome: boolean;
  goalDiff: number;
}

export interface TeamFormIndexProfile {
  teamName: string;
  hasData: boolean;
  hasDetailedMatches: boolean;
  formIndex: number; // 0..100 weighted index
  totalPoints: number; // 0..15
  maxPoints: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor5: number;
  goalsAgainst5: number;
  trend: 'rising' | 'steady' | 'falling';
  trendLabel: string;
  matches: FormMatchPoint[]; // chronological oldest -> newest
}

export interface MatchFormIndexAnalysis {
  hasData: boolean;
  home: TeamFormIndexProfile;
  away: TeamFormIndexProfile;
  indexDiff: number; // home.formIndex - away.formIndex
  leaderSide: 'home' | 'away' | 'even';
  leaderLabel: string;
}

const RECENCY_WEIGHTS = [0.75, 0.85, 1.0, 1.15, 1.25] as const;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function buildTeamFormProfile(
  teamName: string,
  stats: TeamFormStats | undefined
): TeamFormIndexProfile {
  // stats.matches is stored newest-first; take last 5 then reverse to oldest -> newest
  const rawMatches = (stats?.matches || []).slice(0, 5);
  const rawForm = (stats?.form || []).slice(-5); // already oldest -> newest

  if (rawMatches.length === 0 && rawForm.length === 0) {
    return {
      teamName,
      hasData: false,
      hasDetailedMatches: false,
      formIndex: 0,
      totalPoints: 0,
      maxPoints: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor5: 0,
      goalsAgainst5: 0,
      trend: 'steady',
      trendLabel: 'Нет данных',
      matches: []
    };
  }

  const chronologicalSource: Array<{
    result: 'W' | 'D' | 'L';
    opponent: string;
    score: string;
    date: string;
    isHome: boolean;
    goalsFor: number;
    goalsAgainst: number;
  }> =
    rawMatches.length > 0
      ? [...rawMatches].reverse().map((m) => ({
          result: m.result,
          opponent: m.opponent,
          score: m.score,
          date: m.date,
          isHome: m.isHome,
          goalsFor: m.goalsScored,
          goalsAgainst: m.goalsConceded
        }))
      : rawForm.map((res, idx) => ({
          result: res,
          opponent: '—',
          score: '—',
          date: `М${idx + 1}`,
          isHome: true,
          goalsFor: 0,
          goalsAgainst: 0
        }));

  const count = chronologicalSource.length;
  const weightsOffset = Math.max(0, RECENCY_WEIGHTS.length - count);

  let cumPts = 0;
  let weightedPts = 0;
  let weightSum = 0;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor5 = 0;
  let goalsAgainst5 = 0;

  const matches: FormMatchPoint[] = chronologicalSource.map((item, idx) => {
    const pts = item.result === 'W' ? 3 : item.result === 'D' ? 1 : 0;
    const w = RECENCY_WEIGHTS[Math.min(RECENCY_WEIGHTS.length - 1, idx + weightsOffset)] || 1;
    cumPts += pts;
    weightedPts += pts * w;
    weightSum += w;
    if (item.result === 'W') wins += 1;
    else if (item.result === 'D') draws += 1;
    else losses += 1;

    goalsFor5 += item.goalsFor;
    goalsAgainst5 += item.goalsAgainst;

    return {
      index: idx + 1,
      result: item.result,
      resultRu: item.result === 'W' ? 'В' : item.result === 'D' ? 'Н' : 'П',
      points: pts,
      cumulativePoints: cumPts,
      opponent: item.opponent,
      score: item.score,
      date: item.date,
      isHome: item.isHome,
      goalDiff: item.goalsFor - item.goalsAgainst
    };
  });

  const maxWeighted = Math.max(0.1, 3 * weightSum);
  const baseIndex = (weightedPts / maxWeighted) * 100;
  const gdBonus = rawMatches.length > 0 ? clamp((goalsFor5 - goalsAgainst5) * 1.4, -7, 7) : 0;
  const formIndex = clamp(Math.round(baseIndex + gdBonus), 0, 100);

  let trend: 'rising' | 'steady' | 'falling' = 'steady';
  let trendLabel = 'Стабильная форма';
  if (matches.length >= 4) {
    const splitIdx = Math.floor(matches.length / 2);
    const early = matches.slice(0, splitIdx);
    const late = matches.slice(splitIdx);
    const earlyAvg = early.reduce((s, m) => s + m.points, 0) / early.length;
    const lateAvg = late.reduce((s, m) => s + m.points, 0) / late.length;
    if (lateAvg - earlyAvg >= 0.65) {
      trend = 'rising';
      trendLabel = 'На подъёме';
    } else if (earlyAvg - lateAvg >= 0.65) {
      trend = 'falling';
      trendLabel = 'Спад формы';
    }
  }

  return {
    teamName,
    hasData: true,
    hasDetailedMatches: rawMatches.length > 0,
    formIndex,
    totalPoints: cumPts,
    maxPoints: count * 3,
    wins,
    draws,
    losses,
    goalsFor5,
    goalsAgainst5,
    trend,
    trendLabel,
    matches
  };
}

export function analyzeMatchFormIndex(match: MatchAnalysis): MatchFormIndexAnalysis {
  const home = buildTeamFormProfile(match.homeTeam, match.homeTeamStats);
  const away = buildTeamFormProfile(match.awayTeam, match.awayTeamStats);
  const hasData = home.hasData || away.hasData;
  const indexDiff = home.formIndex - away.formIndex;

  let leaderSide: 'home' | 'away' | 'even' = 'even';
  let leaderLabel = hasData ? 'Сопоставимая форма обеих команд' : 'Нет данных о последних матчах';

  if (home.hasData && away.hasData) {
    if (indexDiff >= 8) {
      leaderSide = 'home';
      leaderLabel = `Преимущество формы: ${match.homeTeam} (+${indexDiff})`;
    } else if (indexDiff <= -8) {
      leaderSide = 'away';
      leaderLabel = `Преимущество формы: ${match.awayTeam} (+${Math.abs(indexDiff)})`;
    }
  } else if (home.hasData && !away.hasData) {
    leaderLabel = `Форма загружена только для ${match.homeTeam}`;
  } else if (!home.hasData && away.hasData) {
    leaderLabel = `Форма загружена только для ${match.awayTeam}`;
  }

  return {
    hasData,
    home,
    away,
    indexDiff,
    leaderSide,
    leaderLabel
  };
}

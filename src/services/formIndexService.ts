import { MatchAnalysis, TeamFormStats } from '../types/football';

export interface FormMatchPoint {
  index: number; // 1..5 (chronological: 1 = oldest of last 5, 5 = most recent)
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
  formIndex: number; // 0..100 weighted index
  totalPoints: number; // 0..15
  wins: number;
  draws: number;
  losses: number;
  goalsFor5: number;
  goalsAgainst5: number;
  trend: 'rising' | 'steady' | 'falling';
  trendLabel: string;
  matches: FormMatchPoint[]; // chronological oldest -> newest (length 5)
}

export interface MatchFormIndexAnalysis {
  home: TeamFormIndexProfile;
  away: TeamFormIndexProfile;
  indexDiff: number; // home.formIndex - away.formIndex
  leaderSide: 'home' | 'away' | 'even';
  leaderLabel: string;
}

const RECENCY_WEIGHTS = [0.75, 0.85, 1.0, 1.15, 1.25] as const; // sum = 5.0

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function buildTeamFormProfile(
  teamName: string,
  stats: TeamFormStats | undefined
): TeamFormIndexProfile {
  const rawMatches = (stats?.matches || []).slice(0, 5);
  const fallbackForm: ('W' | 'D' | 'L')[] = (
    stats?.form && stats.form.length > 0 ? stats.form : (['W', 'D', 'W', 'L', 'W'] as const)
  ).slice(0, 5);

  // Build 5 entries in most-recent-first order, then reverse so index 1..5 is chronological (oldest -> newest)
  const recentFirst: Array<{
    result: 'W' | 'D' | 'L';
    opponent: string;
    score: string;
    date: string;
    isHome: boolean;
    goalsFor: number;
    goalsAgainst: number;
  }> = [];

  for (let i = 0; i < 5; i++) {
    const m = rawMatches[i];
    if (m) {
      recentFirst.push({
        result: m.result,
        opponent: m.opponent,
        score: m.score,
        date: m.date,
        isHome: m.isHome,
        goalsFor: m.goalsScored,
        goalsAgainst: m.goalsConceded
      });
    } else {
      const res = fallbackForm[i] || (i % 3 === 0 ? 'W' : i % 3 === 1 ? 'D' : 'L');
      const gf = res === 'W' ? 2 : res === 'D' ? 1 : 0;
      const ga = res === 'L' ? 2 : res === 'D' ? 1 : 1;
      recentFirst.push({
        result: res,
        opponent: `Матч -${i + 1}`,
        score: `${gf}:${ga}`,
        date: `Тур -${i + 1}`,
        isHome: i % 2 === 0,
        goalsFor: gf,
        goalsAgainst: ga
      });
    }
  }

  const chronological = [...recentFirst].reverse();

  let cumPts = 0;
  let weightedPts = 0;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor5 = 0;
  let goalsAgainst5 = 0;

  const matches: FormMatchPoint[] = chronological.map((item, idx) => {
    const pts = item.result === 'W' ? 3 : item.result === 'D' ? 1 : 0;
    cumPts += pts;
    weightedPts += pts * RECENCY_WEIGHTS[idx];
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

  // Max weighted points = 3 * 5.0 = 15.0
  const baseIndex = (weightedPts / 15) * 100;
  const gdBonus = clamp((goalsFor5 - goalsAgainst5) * 1.4, -7, 7);
  const formIndex = clamp(Math.round(baseIndex + gdBonus), 5, 100);

  // Compare last 2 matches momentum vs first 3 matches
  const earlyAvg = (matches[0].points + matches[1].points + matches[2].points) / 3;
  const lateAvg = (matches[3].points + matches[4].points) / 2;

  let trend: 'rising' | 'steady' | 'falling' = 'steady';
  let trendLabel = 'Стабильная форма';
  if (lateAvg - earlyAvg >= 0.65) {
    trend = 'rising';
    trendLabel = 'На подъёме';
  } else if (earlyAvg - lateAvg >= 0.65) {
    trend = 'falling';
    trendLabel = 'Спад формы';
  }

  return {
    teamName,
    formIndex,
    totalPoints: cumPts,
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
  const indexDiff = home.formIndex - away.formIndex;

  let leaderSide: 'home' | 'away' | 'even' = 'even';
  let leaderLabel = 'Сопоставимая форма обеих команд';

  if (indexDiff >= 8) {
    leaderSide = 'home';
    leaderLabel = `Преимущество формы: ${match.homeTeam} (+${indexDiff})`;
  } else if (indexDiff <= -8) {
    leaderSide = 'away';
    leaderLabel = `Преимущество формы: ${match.awayTeam} (+${Math.abs(indexDiff)})`;
  }

  return {
    home,
    away,
    indexDiff,
    leaderSide,
    leaderLabel
  };
}

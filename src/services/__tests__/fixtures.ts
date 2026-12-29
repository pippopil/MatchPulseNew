import type { MatchAnalysis, TeamFormStats } from '../../types/football';

function buildTeamStats(name: string, form: ('W' | 'D' | 'L')[], scored: number, conceded: number): TeamFormStats {
  const n = Math.max(1, form.length);
  return {
    teamName: name,
    form,
    matchesPlayed: n,
    wins: form.filter((r) => r === 'W').length,
    draws: form.filter((r) => r === 'D').length,
    losses: form.filter((r) => r === 'L').length,
    goalsScoredTotal: Math.round(scored * n),
    goalsConcededTotal: Math.round(conceded * n),
    avgGoalsScored: scored,
    avgGoalsConceded: conceded,
    cleanSheets: 1,
    failedToScore: 1,
    homeStats: { matches: Math.ceil(n / 2), scored: Math.round(scored * 3), conceded: Math.round(conceded * 2), avgScored: scored, avgConceded: conceded },
    awayStats: { matches: Math.floor(n / 2), scored: Math.round(scored * 2), conceded: Math.round(conceded * 3), avgScored: scored, avgConceded: conceded },
    matches: [],
    isReal: true
  };
}

export function createTestMatch(overrides: Partial<MatchAnalysis> = {}): MatchAnalysis {
  const homeTeam = overrides.homeTeam ?? 'Home FC';
  const awayTeam = overrides.awayTeam ?? 'Away FC';
  return {
    id: 'test-match-1',
    source: 'Источник 1',
    sourceType: 'flashscore',
    tournament: 'Premier League',
    country: 'England',
    homeTeam,
    awayTeam,
    startTime: new Date().toISOString(),
    displayTime: 'Сегодня, 20:00',
    status: 'upcoming',
    homeScore: undefined,
    awayScore: undefined,
    odds: {
      homeWin: 2.1,
      draw: 3.3,
      awayWin: 3.5,
      totalOver25: 1.85,
      totalUnder25: 1.98
    },
    intervals15: {
      intervals: [
        { id: '1-15', label: "1-15'", half: 1, homeGoalsScored: 2, homeGoalsConceded: 1, homeScoredPercent: 12, homeConcededPercent: 10, awayGoalsScored: 1, awayGoalsConceded: 2, awayScoredPercent: 10, awayConcededPercent: 12, totalH2HGoals: 1 },
        { id: '16-30', label: "16-30'", half: 1, homeGoalsScored: 4, homeGoalsConceded: 2, homeScoredPercent: 24, homeConcededPercent: 16, awayGoalsScored: 3, awayGoalsConceded: 4, awayScoredPercent: 20, awayConcededPercent: 22, totalH2HGoals: 3, isPeakDanger: true },
        { id: '31-45', label: "31-45+'", half: 1, homeGoalsScored: 3, homeGoalsConceded: 2, homeScoredPercent: 18, homeConcededPercent: 16, awayGoalsScored: 2, awayGoalsConceded: 3, awayScoredPercent: 15, awayConcededPercent: 18, totalH2HGoals: 2 },
        { id: '46-60', label: "46-60'", half: 2, homeGoalsScored: 2, homeGoalsConceded: 2, homeScoredPercent: 15, homeConcededPercent: 16, awayGoalsScored: 2, awayGoalsConceded: 2, awayScoredPercent: 16, awayConcededPercent: 16, totalH2HGoals: 2 },
        { id: '61-75', label: "61-75'", half: 2, homeGoalsScored: 2, homeGoalsConceded: 3, homeScoredPercent: 15, homeConcededPercent: 22, awayGoalsScored: 3, awayGoalsConceded: 2, awayScoredPercent: 19, awayConcededPercent: 17, totalH2HGoals: 3 },
        { id: '76-90', label: "76-90+'", half: 2, homeGoalsScored: 2, homeGoalsConceded: 2, homeScoredPercent: 16, homeConcededPercent: 20, awayGoalsScored: 3, awayGoalsConceded: 2, awayScoredPercent: 20, awayConcededPercent: 15, totalH2HGoals: 3 }
      ],
      firstHalfHomePercent: 48,
      firstHalfAwayPercent: 44,
      secondHalfHomePercent: 52,
      secondHalfAwayPercent: 56,
      lateGoalRiskPercent: 58
    },
    h2h: {
      totalMatches: 6,
      homeWins: 2,
      draws: 2,
      awayWins: 2,
      homeGoalsScored: 7,
      awayGoalsScored: 7,
      avgTotalGoals: 2.33,
      bttsPercent: 50,
      over25Percent: 50,
      matches: [],
      isReal: true
    },
    homeTeamStats: buildTeamStats(homeTeam, ['W', 'D', 'W', 'D', 'L'], 1.4, 1.1),
    awayTeamStats: buildTeamStats(awayTeam, ['D', 'W', 'L', 'D', 'W'], 1.3, 1.2),
    metrics: {
      predTotalOver25: 56,
      predTotalOver15: 78,
      predBTTS: 54,
      firstHalfGoalProb: 74,
      secondHalfGoalProb: 76,
      highestScoringInterval: "16-30'",
      dangerLevel: 'medium',
      forecastNote: 'Test fixture',
      earlyGoalAnalysis: {
        isFastGoalCandidate: true,
        strength: 'high',
        score: 76,
        earlyGoalProb15: 28,
        earlyGoalProb30: 56,
        secondHalfStartProb: 44,
        archetype: 'early_open_exchange',
        archetypeLabel: 'Быстрый старт',
        peakIntervalId: '16-30',
        peakIntervalLabel: "16-30'",
        isPeakEarly: true,
        factors: [],
        summary: 'High tempo fixture',
        methodologyNote: 'Test fixture',
        confidence: 'high'
      }
    },
    ...overrides
  };
}

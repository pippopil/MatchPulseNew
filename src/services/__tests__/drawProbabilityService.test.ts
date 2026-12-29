import { describe, expect, it } from 'vitest';
import { analyzeDrawProbability } from '../drawProbabilityService';
import { createTestMatch } from './fixtures';

describe('drawProbabilityService', () => {
  it('returns bounded probabilities and complementary noDrawProb', () => {
    const match = createTestMatch();
    const res = analyzeDrawProbability(match);

    expect(res.drawProb).toBeGreaterThanOrEqual(13);
    expect(res.drawProb).toBeLessThanOrEqual(52);
    expect(res.noDrawProb).toBe(100 - res.displayDrawProb);
    expect(res.h2hLast10).toHaveLength(10);
    expect(res.fairOddDraw).toBeGreaterThan(1.0);
    expect(res.bookmakerImpliedProb).toBeGreaterThan(0);
    expect(res.valueEdgePercent).toBe(res.displayDrawProb - res.bookmakerImpliedProb!);
  });

  it('assigns higher draw probability to low-scoring evenly matched teams than high-scoring mismatches', () => {
    const lowParity = createTestMatch({
      id: 'low-parity',
      odds: { homeWin: 2.75, draw: 2.9, awayWin: 2.8, totalOver25: 2.45, totalUnder25: 1.55 },
      h2h: {
        totalMatches: 10,
        homeWins: 2,
        draws: 6,
        awayWins: 2,
        homeGoalsScored: 8,
        awayGoalsScored: 8,
        avgTotalGoals: 1.6,
        bttsPercent: 30,
        over25Percent: 10,
        matches: [],
        isReal: true
      },
      homeTeamStats: {
        ...createTestMatch().homeTeamStats,
        form: ['D', 'D', 'W', 'D', 'L'],
        avgGoalsScored: 0.9,
        avgGoalsConceded: 0.8,
        draws: 3,
        matchesPlayed: 5,
        homeStats: { matches: 3, scored: 2, conceded: 2, avgScored: 0.7, avgConceded: 0.7 }
      },
      awayTeamStats: {
        ...createTestMatch().awayTeamStats,
        form: ['D', 'L', 'D', 'D', 'W'],
        avgGoalsScored: 0.8,
        avgGoalsConceded: 0.9,
        draws: 3,
        matchesPlayed: 5,
        awayStats: { matches: 3, scored: 2, conceded: 2, avgScored: 0.7, avgConceded: 0.7 }
      }
    });

    const highMismatch = createTestMatch({
      id: 'high-mismatch',
      odds: { homeWin: 1.25, draw: 6.2, awayWin: 11.0, totalOver25: 1.4, totalUnder25: 2.9 },
      h2h: {
        totalMatches: 10,
        homeWins: 8,
        draws: 1,
        awayWins: 1,
        homeGoalsScored: 28,
        awayGoalsScored: 7,
        avgTotalGoals: 3.5,
        bttsPercent: 60,
        over25Percent: 80,
        matches: [],
        isReal: true
      },
      homeTeamStats: {
        ...createTestMatch().homeTeamStats,
        form: ['W', 'W', 'W', 'W', 'W'],
        avgGoalsScored: 2.9,
        avgGoalsConceded: 0.7,
        draws: 0,
        matchesPlayed: 5,
        homeStats: { matches: 3, scored: 9, conceded: 2, avgScored: 3.0, avgConceded: 0.7 }
      },
      awayTeamStats: {
        ...createTestMatch().awayTeamStats,
        form: ['L', 'L', 'L', 'W', 'L'],
        avgGoalsScored: 0.8,
        avgGoalsConceded: 2.4,
        draws: 0,
        matchesPlayed: 5,
        awayStats: { matches: 3, scored: 2, conceded: 8, avgScored: 0.7, avgConceded: 2.7 }
      }
    });

    const resLow = analyzeDrawProbability(lowParity);
    const resHigh = analyzeDrawProbability(highMismatch);
    expect(resLow.drawProb).toBeGreaterThan(resHigh.drawProb);
    expect(resLow.parityIndex).toBeGreaterThan(resHigh.parityIndex);
  });

  it('adjusts liveDrawProb upward late at 0:0 and downward when trailing by 2 goals', () => {
    const levelLate = analyzeDrawProbability(
      createTestMatch({ status: 'live', liveMinute: 82, homeScore: 0, awayScore: 0 })
    );
    const trailingTwo = analyzeDrawProbability(
      createTestMatch({ status: 'live', liveMinute: 82, homeScore: 2, awayScore: 0 })
    );

    expect(levelLate.isLive).toBe(true);
    expect(levelLate.liveDrawProb).not.toBeNull();
    expect(trailingTwo.liveDrawProb).not.toBeNull();
    expect(levelLate.liveDrawProb!).toBeGreaterThan(trailingTwo.liveDrawProb!);
  });
});

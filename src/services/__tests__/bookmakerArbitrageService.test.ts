import { describe, expect, it } from 'vitest';
import { buildBookmakerComparison } from '../bookmakerArbitrageService';
import { createTestMatch } from './fixtures';

describe('bookmakerArbitrageService', () => {
  it('returns null when match has no odds or bookmaker quotes', () => {
    const match = createTestMatch({ odds: undefined, bookmakerOdds: [] });
    expect(buildBookmakerComparison(match)).toBeNull();
  });

  it('detects a real Total 2.5 arbitrage with stake ratios summing to 1', () => {
    const match = createTestMatch({
      bookmakerOdds: [
        { bookmaker: 'Bookie A', homeWin: 2.0, draw: 3.2, awayWin: 3.2, totalOver25: 2.15, totalUnder25: 1.75, updatedMinutesAgo: 1 },
        { bookmaker: 'Bookie B', homeWin: 1.95, draw: 3.15, awayWin: 3.1, totalOver25: 1.8, totalUnder25: 2.1, updatedMinutesAgo: 1 }
      ]
    });

    const cmp = buildBookmakerComparison(match);
    expect(cmp).not.toBeNull();
    expect(cmp!.bestOdds.totalOver25).toEqual({ bookmaker: 'Bookie A', odd: 2.15 });
    expect(cmp!.bestOdds.totalUnder25).toEqual({ bookmaker: 'Bookie B', odd: 2.1 });
    expect(cmp!.arbTotal25.isArbitrage).toBe(true);
    expect(cmp!.hasAnyArbitrage).toBe(true);
    expect(cmp!.arbTotal25.roiPercent).toBeGreaterThan(0);

    const ratioSum = cmp!.arbTotal25.legs.reduce((sum, leg) => sum + leg.stakeRatio, 0);
    expect(ratioSum).toBeCloseTo(1, 6);
  });

  it('reports no arbitrage when best odds still have positive overround', () => {
    const match = createTestMatch({
      bookmakerOdds: [
        { bookmaker: 'Sharp', homeWin: 2.0, draw: 3.3, awayWin: 3.6, totalOver25: 1.88, totalUnder25: 1.95, updatedMinutesAgo: 1 },
        { bookmaker: 'Soft', homeWin: 1.95, draw: 3.25, awayWin: 3.5, totalOver25: 1.85, totalUnder25: 1.92, updatedMinutesAgo: 2 }
      ]
    });

    const cmp = buildBookmakerComparison(match)!;
    expect(cmp.arb1X2.isArbitrage).toBe(false);
    expect(cmp.arbTotal25.isArbitrage).toBe(false);
    expect(cmp.hasAnyArbitrage).toBe(false);
    expect(cmp.bestArbitrageRoi).toBeLessThan(0);
  });

  it('generates deterministic comparison quotes from base odds when bookmakerOdds is absent', () => {
    const match = createTestMatch({ bookmakerOdds: undefined });
    const a = buildBookmakerComparison(match);
    const b = buildBookmakerComparison(match);
    expect(a).toEqual(b);
    expect(a?.quotes.some((q) => q.bookmaker === 'Fonbet')).toBe(true);
  });
});

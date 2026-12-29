import { describe, expect, it } from 'vitest';
import { calculateMarketMargin, getMatchDefaultOdds } from '../marginCalculatorService';
import { createTestMatch } from './fixtures';

describe('marginCalculatorService', () => {
  it('computes 2-way margin, RTP, hold, and fair odds summing to 100%', () => {
    const res = calculateMarketMargin(
      [
        { id: 'over', label: 'ТБ 2.5', odd: 1.9, modelProbPercent: 55 },
        { id: 'under', label: 'ТМ 2.5', odd: 1.9, modelProbPercent: 45 }
      ],
      1000
    );

    expect(res.isValid).toBe(true);
    expect(res.overroundPercent).toBeCloseTo(105.26, 2);
    expect(res.marginPercent).toBeCloseTo(5.26, 2);
    expect(res.payoutRtpPercent).toBeCloseTo(95.0, 2);
    expect(res.trueHoldPercent).toBeCloseTo(5.0, 2);
    expect(res.hiddenFeeAmount).toBe(50);
    expect(res.tier).toBe('good');

    const fairSum = res.outcomes.reduce((acc, o) => acc + o.fairProbPercent, 0);
    expect(fairSum).toBeCloseTo(100, 1);
    expect(res.bestEvOutcome?.id).toBe('over');
    expect(res.bestEvOutcome?.evPercent).toBeCloseTo(4.5, 1);
  });

  it('detects negative margin (arbitrage) when inverse sum < 1', () => {
    const res = calculateMarketMargin(
      [
        { id: 'a', label: 'П1', odd: 2.1 },
        { id: 'b', label: 'П2', odd: 2.1 }
      ],
      1000
    );

    expect(res.isValid).toBe(true);
    expect(res.tier).toBe('arbitrage');
    expect(res.marginPercent).toBeLessThan(0);
    expect(res.overroundPercent).toBeLessThan(100);
    expect(res.payoutRtpPercent).toBeGreaterThan(100);
  });

  it('computes 3-way high-margin market tier accurately', () => {
    const res = calculateMarketMargin([
      { id: '1', label: 'П1', odd: 2.0 },
      { id: 'x', label: 'Х', odd: 3.1 },
      { id: '2', label: 'П2', odd: 3.2 }
    ]);

    expect(res.isValid).toBe(true);
    expect(res.marginPercent).toBeGreaterThan(8);
    expect(res.tier).toBe('high');
  });

  it('rejects fewer than 2 outcomes or odds <= 1.0', () => {
    const tooFew = calculateMarketMargin([{ id: '1', label: 'П1', odd: 2.0 }]);
    expect(tooFew.isValid).toBe(false);

    const badOdd = calculateMarketMargin([
      { id: '1', label: 'П1', odd: 1.0 },
      { id: '2', label: 'П2', odd: 2.5 }
    ]);
    expect(badOdd.isValid).toBe(false);
    expect(badOdd.errorMessage).toContain('П1');
  });

  it('builds default odds from match data', () => {
    const match = createTestMatch();
    const defaults = getMatchDefaultOdds(match);
    expect(defaults.threeWay.homeWin).toBe(2.1);
    expect(defaults.twoWay.over25).toBe(1.85);
    expect(defaults.modelOver25.over + defaults.modelOver25.under).toBe(100);
  });
});

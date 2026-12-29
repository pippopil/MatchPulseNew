import { describe, expect, it } from 'vitest';
import { evaluateLiveGoalSignal } from '../liveGoalSignalService';
import { createTestMatch } from './fixtures';

describe('liveGoalSignalService', () => {
  it('returns inactive signal object for non-live matches', () => {
    const res = evaluateLiveGoalSignal(createTestMatch({ status: 'upcoming' }));
    expect(res.isLive).toBe(false);
    expect(res.hasAnySignal).toBe(false);
    expect(res.priorityScore).toBe(0);
  });

  it('holds 1st-half 0:0 signal in waiting mode before minute 20', () => {
    const match = createTestMatch({
      id: 'wait-20-test',
      status: 'live',
      liveMinute: 14,
      livePeriod: '1-й тайм',
      homeScore: 0,
      awayScore: 0,
      liveStats: {
        isReal: true,
        source: 'Flashscore Live',
        updatedAt: Date.now(),
        homeXg: 0.45,
        awayXg: 0.25,
        homeShots: 4,
        awayShots: 2,
        homeShotsOnTarget: 2,
        awayShotsOnTarget: 1,
        homeCorners: 2,
        awayCorners: 1
      }
    });

    const res = evaluateLiveGoalSignal(match);
    expect(res.isFirstHalfActive00).toBe(true);
    expect(res.isFirstHalfWaitingFor20).toBe(true);
    expect(res.isFirstHalf00GoalLikely).toBe(false);
  });

  it('activates 1st-half 0:0 signal at 20+ minutes when stats & base probability qualify', () => {
    const match = createTestMatch({
      id: 'active-24-test',
      status: 'live',
      liveMinute: 24,
      livePeriod: '1-й тайм',
      homeScore: 0,
      awayScore: 0,
      liveStats: {
        isReal: true,
        source: 'Flashscore Live',
        updatedAt: Date.now(),
        homeXg: 0.85,
        awayXg: 0.45,
        homeShots: 7,
        awayShots: 3,
        homeShotsOnTarget: 4,
        awayShotsOnTarget: 2,
        homeCorners: 4,
        awayCorners: 1,
        homeDangerousAttacks: 24,
        awayDangerousAttacks: 14
      }
    });

    const res = evaluateLiveGoalSignal(match);
    expect(res.isFirstHalfActive00).toBe(true);
    expect(res.isFirstHalfWaitingFor20).toBe(false);
    expect(res.isFirstHalf00GoalLikely).toBe(true);
    expect(res.firstHalf00RemainingProb).toBeLessThanOrEqual(74);
    expect(res.remainingMinutesHT).toBe(21);
  });

  it('does not treat halftime or 2nd half as active 1st-half 0:0', () => {
    const ht = evaluateLiveGoalSignal(
      createTestMatch({ status: 'live', liveMinute: 45, livePeriod: 'Перерыв', homeScore: 0, awayScore: 0 })
    );
    expect(ht.isFirstHalfActive00).toBe(false);
    expect(ht.isFirstHalf00GoalLikely).toBe(false);
  });
});

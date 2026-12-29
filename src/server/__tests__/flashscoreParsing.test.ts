import { describe, expect, it, vi } from 'vitest';
import {
  parseFlashscoreEventsText,
  parseFsIndexFeed,
  reconcileScoreAndHalfTime
} from '../realMatchEnricher';
import {
  BoundedTtlCache,
  matchDetailsRequestSchema,
  runResilientFetch,
  telegramSendRequestSchema
} from '../fetchResilience';
import { createTestMatch } from '../../services/__tests__/fixtures';

describe('Flashscore score & half-time parsing regressions', () => {
  it('parses IG as HOME and IH as AWAY in df_sui_1_ (prevents Galatasaray 0:2 / PAOK 0:1 flip)', () => {
    const galatasaraySui =
      'AC÷1st Half¬IG÷2¬IH÷0¬' +
      '~III÷ev1¬IA÷1¬IB÷12\'¬IE÷3¬IK÷Goal¬IF÷Lus B.¬' +
      '~III÷ev2¬IA÷1¬IB÷26\'¬IE÷3¬IK÷Goal¬IF÷Ugochukwu L.¬';

    const galaParsed = parseFlashscoreEventsText(galatasaraySui);
    expect(galaParsed.halfTimeScore).toBe('2:0');
    expect(galaParsed.currentScore).toEqual({ home: 2, away: 0 });
    expect(galaParsed.events).toHaveLength(2);

    const paokSui = 'AC÷1st Half¬IG÷1¬IH÷0¬~III÷ev1¬IA÷1¬IB÷11\'¬IK÷Goal¬IF÷Zivkovic A.¬';
    const paokParsed = parseFlashscoreEventsText(paokSui);
    expect(paokParsed.halfTimeScore).toBe('1:0');
    expect(paokParsed.currentScore).toEqual({ home: 1, away: 0 });
  });

  it('sums 1st half, 2nd half, and extra time while excluding penalty shootout', () => {
    const cupSui =
      'AC÷1st Half¬IG÷1¬IH÷0¬' +
      '~AC÷2nd Half¬IG÷0¬IH÷1¬' +
      '~AC÷Extra Time¬IG÷1¬IH÷1¬' +
      '~AC÷Penalties¬IG÷5¬IH÷4¬';

    const parsed = parseFlashscoreEventsText(cupSui);
    expect(parsed.halfTimeScore).toBe('1:0');
    expect(parsed.currentScore).toEqual({ home: 2, away: 2 });
  });

  it('derives 1st-half score from AG-BC:AH-BD (since BC/BD is 2nd half and AS is winner code)', () => {
    const rawFeed =
      '~AA÷bXful7WH¬AD÷1798023600¬AB÷3¬AC÷3¬AE÷Galatasaray W¬AF÷Giresun W¬AG÷6¬AH÷0¬AS÷1¬AT÷6¬AU÷0¬BC÷6¬BD÷0¬' +
      '~AA÷Sl87c5z1¬AD÷1798045200¬AB÷2¬AC÷38¬AE÷PAOK¬AF÷AEL Larissa¬AG÷1¬AH÷0¬AT÷1¬AU÷0¬' +
      '~AA÷etMatch1¬AD÷1798045200¬AB÷3¬AC÷10¬AE÷Team A¬AF÷Team B¬AG÷2¬AH÷1¬BC÷1¬BD÷0¬';

    const entries = parseFsIndexFeed(rawFeed);
    expect(entries).toHaveLength(3);
    expect(entries[0].halfTimeScore).toBe('0:0');
    expect(entries[1].halfTimeScore).toBe('1:0');
    // Finished AET (AC=10) must NOT compute AG-BC because ET goals can skew the difference
    expect(entries[2].halfTimeScore).toBeUndefined();
  });

  it('reconciles stale total score upward from df_sui_1_ and drops impossible HT scores', () => {
    const staleMatch = createTestMatch({
      status: 'live',
      homeScore: 1,
      awayScore: 0,
      halfTimeScore: '2:0'
    });
    reconcileScoreAndHalfTime(staleMatch, { home: 2, away: 0 }, null);
    expect(staleMatch.homeScore).toBe(2);
    expect(staleMatch.awayScore).toBe(0);
    expect(staleMatch.halfTimeScore).toBe('2:0');

    const impossibleMatch = createTestMatch({
      status: 'live',
      homeScore: 1,
      awayScore: 0,
      halfTimeScore: '0:2'
    });
    reconcileScoreAndHalfTime(impossibleMatch, undefined, null);
    expect(impossibleMatch.halfTimeScore).toBeUndefined();
  });
});

describe('fetchResilience helpers', () => {
  it('evicts expired and oldest entries in BoundedTtlCache', () => {
    const cache = new BoundedTtlCache<string>(1000, 2);
    cache.set('a', '1', 100);
    cache.set('b', '2', 200);
    cache.set('c', '3', 300);

    expect(cache.size).toBe(2);
    expect(cache.get('a', 350)).toBeUndefined();
    expect(cache.get('b', 350)?.data).toBe('2');
    expect(cache.get('c', 1500)).toBeUndefined();
  });

  it('deduplicates concurrent requests for the same URL', async () => {
    const fetcher = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 25));
      return 'ok-payload';
    });

    const [r1, r2, r3] = await Promise.all([
      runResilientFetch('https://example.com/feed', fetcher, { minSpacingMs: 0 }),
      runResilientFetch('https://example.com/feed', fetcher, { minSpacingMs: 0 }),
      runResilientFetch('https://example.com/feed', fetcher, { minSpacingMs: 0 })
    ]);

    expect(r1).toBe('ok-payload');
    expect(r2).toBe('ok-payload');
    expect(r3).toBe('ok-payload');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('validates API request schemas with Zod', () => {
    expect(
      matchDetailsRequestSchema.safeParse({ id: 'fs-1', homeTeam: 'A', awayTeam: 'B' }).success
    ).toBe(true);
    expect(matchDetailsRequestSchema.safeParse({ id: '', homeTeam: 'A' }).success).toBe(false);

    expect(
      telegramSendRequestSchema.safeParse({ token: '123456:ABCDEFGH', chatId: 12345, text: 'hi' }).success
    ).toBe(true);
    expect(
      telegramSendRequestSchema.safeParse({ token: 'short', chatId: '', text: '' }).success
    ).toBe(false);
  });
});

import { MatchAnalysis } from '../types/football';

export interface FirstHalfSegmentStat {
  id: '1-15' | '16-30' | '31-45';
  label: string;
  phaseName: string;
  goalProbability: number; // % probability of a goal inside this 15-min slice
  homeScoredPercent: number;
  homeConcededPercent: number;
  awayScoredPercent: number;
  awayConcededPercent: number;
  homeGoalsScored: number;
  awayGoalsScored: number;
  totalH2HGoals: number;
  isPeak: boolean;
}

export interface FirstHalfFactor {
  id: string;
  label: string;
  score: number; // 0..100
  detail: string;
}

export interface FirstHalfGoalAnalysis {
  goal05Prob: number; // ТБ 0.5 1Т (%)
  goal15Prob: number; // ТБ 1.5 1Т (%)
  btts1stHalfProb: number; // ОЗ в 1Т (%)
  expectedGoalsHT: number; // xG 1-го тайма
  homeExpectedHT: number;
  awayExpectedHT: number;
  fairOddOver05HT: number;
  fairOddOver15HT: number;
  homeFirstHalfShare: number; // % голов хозяев в 1Т
  awayFirstHalfShare: number; // % голов гостей в 1Т
  h2hFirstHalfHitCount: number;
  h2hTotalMatches: number;
  h2hFirstHalfHitRate: number; // %
  segments: FirstHalfSegmentStat[];
  peakSegment: FirstHalfSegmentStat;
  factors: FirstHalfFactor[];
  level: 'high' | 'medium' | 'low';
  levelLabel: string;
  liveState: 'prematch' | 'live_scored' | 'live_0_0' | 'after_first_half';
  liveFirstHalfGoals: number;
  remainingMinutesHT: number;
  remainingGoalProbLive: number | null;
  verdict: string;
  sampleSize: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function parseHalfTimeGoals(htScore?: string): number | null {
  if (!htScore) return null;
  const parts = htScore.split(/[:\-]/).map((s) => parseInt(s.trim(), 10));
  if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return parts[0] + parts[1];
  }
  return null;
}

export function analyzeFirstHalfGoalProbability(match: MatchAnalysis): FirstHalfGoalAnalysis {
  const { intervals15, homeTeamStats, awayTeamStats, h2h, metrics } = match;

  const homeMatchesCount = homeTeamStats?.matchesPlayed || 10;
  const awayMatchesCount = awayTeamStats?.matchesPlayed || 10;
  const h2hTotalMatches = h2h?.totalMatches || Math.max(1, h2h?.matches?.length || 5);
  const sampleSize = homeMatchesCount + awayMatchesCount + h2hTotalMatches;

  const homeFirstHalfShare = clamp(intervals15?.firstHalfHomePercent ?? 45, 20, 75);
  const awayFirstHalfShare = clamp(intervals15?.firstHalfAwayPercent ?? 43, 20, 75);

  // Compute expected goals in 1st half from team home/away averages & 1st half goal share
  const homeAttackFull = homeTeamStats?.homeStats?.avgScored ?? homeTeamStats?.avgGoalsScored ?? 1.45;
  const awayDefenseFull = awayTeamStats?.awayStats?.avgConceded ?? awayTeamStats?.avgGoalsConceded ?? 1.25;
  const awayAttackFull = awayTeamStats?.awayStats?.avgScored ?? awayTeamStats?.avgGoalsScored ?? 1.15;
  const homeDefenseFull = homeTeamStats?.homeStats?.avgConceded ?? homeTeamStats?.avgGoalsConceded ?? 1.05;

  const homeFullExp = (homeAttackFull * 0.58 + awayDefenseFull * 0.42);
  const awayFullExp = (awayAttackFull * 0.58 + homeDefenseFull * 0.42);

  // Share of team's matches scoring/conceding in 1st half
  const rawHomeHT = homeFullExp * (homeFirstHalfShare / 100);
  const rawAwayHT = awayFullExp * (awayFirstHalfShare / 100);

  // Calibrate with H2H average total & metric baseline
  const h2hAvgHT = (h2h?.avgTotalGoals ?? 2.6) * 0.44;
  const blendedTotalHT = clamp((rawHomeHT + rawAwayHT) * 0.72 + h2hAvgHT * 0.28, 0.48, 2.35);

  const shareRatio = rawHomeHT + rawAwayHT > 0 ? rawHomeHT / (rawHomeHT + rawAwayHT) : 0.54;
  const homeExpectedHT = Number((blendedTotalHT * shareRatio).toFixed(2));
  const awayExpectedHT = Number((blendedTotalHT * (1 - shareRatio)).toFixed(2));
  const expectedGoalsHT = Number((homeExpectedHT + awayExpectedHT).toFixed(2));

  // First-half 15-min intervals (1-15, 16-30, 31-45)
  const firstHalfIntervals = (intervals15?.intervals ?? []).filter((i) => i.half === 1);
  const phaseMeta: Record<'1-15' | '16-30' | '31-45', { label: string; phaseName: string }> = {
    '1-15': { label: "1–15'", phaseName: 'Стартовый натиск' },
    '16-30': { label: "16–30'", phaseName: 'Позиционная фаза' },
    '31-45': { label: "31–45+'", phaseName: 'Концовка 1-го тайма' },
  };

  const segmentIds: Array<'1-15' | '16-30' | '31-45'> = ['1-15', '16-30', '31-45'];
  const rawSegments = segmentIds.map((id, idx) => {
    const src = firstHalfIntervals.find((item) => item.id === id) || firstHalfIntervals[idx];
    const homeScoredPercent = src?.homeScoredPercent ?? (14 + idx * 3);
    const homeConcededPercent = src?.homeConcededPercent ?? (13 + idx * 2);
    const awayScoredPercent = src?.awayScoredPercent ?? (12 + idx * 3);
    const awayConcededPercent = src?.awayConcededPercent ?? (15 + idx * 2);
    const homeGoalsScored = src?.homeGoalsScored ?? 3;
    const awayGoalsScored = src?.awayGoalsScored ?? 2;
    const totalH2HGoals = src?.totalH2HGoals ?? (1 + idx);

    // Slice probability derived from combined attacking + defensive openness in this 15-min window
    const sliceIntensity =
      homeScoredPercent * 0.36 +
      awayScoredPercent * 0.32 +
      homeConcededPercent * 0.16 +
      awayConcededPercent * 0.16;
    const h2hBonus = Math.min(10, totalH2HGoals * 2.2);
    const goalProbability = clamp(Math.round(sliceIntensity * 1.65 + h2hBonus + (src?.isPeakDanger ? 6 : 0)), 14, 68);

    return {
      id,
      label: phaseMeta[id].label,
      phaseName: phaseMeta[id].phaseName,
      goalProbability,
      homeScoredPercent,
      homeConcededPercent,
      awayScoredPercent,
      awayConcededPercent,
      homeGoalsScored,
      awayGoalsScored,
      totalH2HGoals,
      isPeak: false,
    };
  });

  // Mark peak first-half segment
  let peakIdx = 0;
  for (let i = 1; i < rawSegments.length; i++) {
    if (rawSegments[i].goalProbability > rawSegments[peakIdx].goalProbability) {
      peakIdx = i;
    }
  }
  rawSegments[peakIdx].isPeak = true;
  const peakSegment = rawSegments[peakIdx];

  // H2H first-half hit rate
  const h2hMatchesList = h2h?.matches ?? [];
  let h2hFirstHalfHitCount = 0;
  if (h2hMatchesList.length > 0) {
    for (const m of h2hMatchesList) {
      const htGoals = parseHalfTimeGoals(m.halfTimeScore);
      if (htGoals !== null) {
        if (htGoals > 0) h2hFirstHalfHitCount += 1;
      } else if (m.totalGoals >= 2) {
        h2hFirstHalfHitCount += 1;
      }
    }
  } else {
    const h2hGoals1stHalf = rawSegments.reduce((sum, s) => sum + s.totalH2HGoals, 0);
    h2hFirstHalfHitCount = clamp(Math.round(h2hGoals1stHalf * 0.72), 1, h2hTotalMatches);
  }
  const effectiveH2HCount = h2hMatchesList.length > 0 ? h2hMatchesList.length : h2hTotalMatches;
  const h2hFirstHalfHitRate = clamp(Math.round((h2hFirstHalfHitCount / Math.max(1, effectiveH2HCount)) * 100), 20, 100);

  // Poisson-based probabilities blended with existing metrics.firstHalfGoalProb & H2H rate
  const poisson05 = (1 - Math.exp(-expectedGoalsHT)) * 100;
  const metricBaseline = metrics?.firstHalfGoalProb ?? poisson05;
  const goal05Prob = clamp(
    Math.round(poisson05 * 0.5 + metricBaseline * 0.35 + h2hFirstHalfHitRate * 0.15),
    35,
    92
  );

  const poisson15 = (1 - (1 + expectedGoalsHT) * Math.exp(-expectedGoalsHT)) * 100;
  const goal15Prob = clamp(Math.round(poisson15 * 0.85 + (goal05Prob - 40) * 0.18), 14, 68);

  const homeScoreHTProb = 1 - Math.exp(-homeExpectedHT);
  const awayScoreHTProb = 1 - Math.exp(-awayExpectedHT);
  const btts1stHalfProb = clamp(Math.round(homeScoreHTProb * awayScoreHTProb * 100), 8, 48);

  const fairOddOver05HT = Number(Math.max(1.08, 100 / goal05Prob).toFixed(2));
  const fairOddOver15HT = Number(Math.max(1.35, 100 / goal15Prob).toFixed(2));

  // Determine live first-half state
  const liveMinute = match.liveMinute ?? 0;
  const parsedHT = parseHalfTimeGoals(match.halfTimeScore);
  const currentTotalGoals = (match.homeScore ?? 0) + (match.awayScore ?? 0);

  let liveState: FirstHalfGoalAnalysis['liveState'] = 'prematch';
  let liveFirstHalfGoals = 0;
  let remainingMinutesHT = 45;
  let remainingGoalProbLive: number | null = null;

  if (match.status === 'live') {
    if (liveMinute <= 45 && match.livePeriod !== 'Перерыв' && match.livePeriod !== '2-й тайм') {
      liveFirstHalfGoals = currentTotalGoals;
      remainingMinutesHT = Math.max(1, 45 - liveMinute);
      if (liveFirstHalfGoals > 0) {
        liveState = 'live_scored';
        const remLambda = expectedGoalsHT * (remainingMinutesHT / 45) * 1.05;
        remainingGoalProbLive = clamp(Math.round((1 - Math.exp(-remLambda)) * 100), 8, 82);
      } else {
        liveState = 'live_0_0';
        const pressureBoost =
          match.pressureData &&
          Math.max(match.pressureData.homePressureIndex, match.pressureData.awayPressureIndex) >= 65
            ? 1.18
            : 1.0;
        const remLambda = expectedGoalsHT * (remainingMinutesHT / 45) * pressureBoost;
        remainingGoalProbLive = clamp(Math.round((1 - Math.exp(-remLambda)) * 100), 8, 85);
      }
    } else {
      liveState = 'after_first_half';
      liveFirstHalfGoals = parsedHT !== null ? parsedHT : currentTotalGoals;
      remainingMinutesHT = 0;
    }
  } else if (match.status === 'finished') {
    liveState = 'after_first_half';
    liveFirstHalfGoals = parsedHT !== null ? parsedHT : Math.min(currentTotalGoals, Math.round(currentTotalGoals * 0.5));
    remainingMinutesHT = 0;
  }

  // Factor breakdown (0..100)
  const homeAttackScore = clamp(Math.round(homeExpectedHT * 92 + homeFirstHalfShare * 0.45), 25, 96);
  const awayAttackScore = clamp(Math.round(awayExpectedHT * 92 + awayFirstHalfShare * 0.45), 22, 95);
  const defenseOpennessRaw = rawSegments.reduce((s, seg) => s + seg.homeConcededPercent + seg.awayConcededPercent, 0);
  const defenseVulnerabilityScore = clamp(Math.round(defenseOpennessRaw * 0.92 + (homeDefenseFull + awayDefenseFull) * 10), 25, 95);

  const factors: FirstHalfFactor[] = [
    {
      id: 'home_attack',
      label: `Атака 1Т: ${match.homeTeam}`,
      score: homeAttackScore,
      detail: `xG 1Т: ${homeExpectedHT.toFixed(2)} · ${homeFirstHalfShare}% всех голов в 1Т`,
    },
    {
      id: 'away_attack',
      label: `Атака 1Т: ${match.awayTeam}`,
      score: awayAttackScore,
      detail: `xG 1Т: ${awayExpectedHT.toFixed(2)} · ${awayFirstHalfShare}% всех голов в 1Т`,
    },
    {
      id: 'defense_openness',
      label: 'Уязвимость обороны в 1Т',
      score: defenseVulnerabilityScore,
      detail: `Пропускаемость на отрезке 1–45': ${Math.round(defenseOpennessRaw / 2)}%`,
    },
    {
      id: 'h2h_first_half',
      label: 'История H2H в 1-м тайме',
      score: h2hFirstHalfHitRate,
      detail: `Гол до перерыва в ${h2hFirstHalfHitCount} из ${effectiveH2HCount} очных встреч`,
    },
  ];

  // Overall assessment level
  const level: FirstHalfGoalAnalysis['level'] =
    goal05Prob >= 74 ? 'high' : goal05Prob >= 58 ? 'medium' : 'low';
  const levelLabel =
    level === 'high'
      ? 'Высокая вероятность'
      : level === 'medium'
      ? 'Умеренная вероятность'
      : 'Низкая вероятность';

  let verdict: string;
  if (liveState === 'live_scored') {
    verdict = `Гол в 1-м тайме уже состоялся (счет ${match.homeScore ?? 0}:${match.awayScore ?? 0}, ${liveMinute}'). Вероятность ещё одного мяча до перерыва (за оставшиеся ${remainingMinutesHT} мин) составляет ${remainingGoalProbLive}%.`;
  } else if (liveState === 'live_0_0') {
    verdict = `На ${liveMinute}-й минуте счет 0:0. При текущем темпе вероятность гола до перерыва (осталось ${remainingMinutesHT} мин) оценивается в ${remainingGoalProbLive}%, пиковый отрезок — ${peakSegment.label}.`;
  } else if (liveState === 'after_first_half') {
    verdict = `Первый тайм завершен (${liveFirstHalfGoals > 0 ? `забито голов до перерыва: ${liveFirstHalfGoals}` : 'без голов до перерыва'}). Предматчевая модель оценивала гол в 1Т в ${goal05Prob}% при xG ${expectedGoalsHT.toFixed(2)}.`;
  } else if (level === 'high') {
    verdict = `Сильный профиль для гола до перерыва (${goal05Prob}%, xG 1Т ${expectedGoalsHT.toFixed(2)}). Наиболее опасное окно — ${peakSegment.label} (${peakSegment.phaseName.toLowerCase()}, ${peakSegment.goalProbability}%), справедливый кэф на ТБ 0.5 1Т — ${fairOddOver05HT.toFixed(2)}.`;
  } else if (level === 'medium') {
    verdict = `Сбалансированная вероятность гола в 1-м тайме (${goal05Prob}%). Основная активность ожидается на отрезке ${peakSegment.label} (${peakSegment.goalProbability}%); в live целесообразно отслеживать динамику давления после 15–20-й минуты.`;
  } else {
    verdict = `Осторожный старт команд: ожидаемый xG 1-го тайма ${expectedGoalsHT.toFixed(2)}, вероятность гола до перерыва ${goal05Prob}%. Обе команды чаще раскрываются после перерыва.`;
  }

  return {
    goal05Prob,
    goal15Prob,
    btts1stHalfProb,
    expectedGoalsHT,
    homeExpectedHT,
    awayExpectedHT,
    fairOddOver05HT,
    fairOddOver15HT,
    homeFirstHalfShare,
    awayFirstHalfShare,
    h2hFirstHalfHitCount,
    h2hTotalMatches: effectiveH2HCount,
    h2hFirstHalfHitRate,
    segments: rawSegments,
    peakSegment,
    factors,
    level,
    levelLabel,
    liveState,
    liveFirstHalfGoals,
    remainingMinutesHT,
    remainingGoalProbLive,
    verdict,
    sampleSize,
  };
}
